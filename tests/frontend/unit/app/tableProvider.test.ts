// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import { setImmediate as turn } from 'node:timers/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { offer, TableProvider } from '../../../../src-electron/table-provider';

const stage = 'tables.quality.v1.stage';
const review = 'tables.quality.v1.review';
const digest = (bytes: Uint8Array) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

type Options = { owner?: string; accepted?: boolean; canceled?: boolean; loseReply?: boolean; type?: string };
const cleanup: TableProvider[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(cleanup.splice(0).map((service) => service.stop()));
});

async function open() {
  const files = new Map<string, Uint8Array>();
  const replies: { id: string; error: string; value?: any; png?: Uint8Array }[] = [];
  let wake: ((v: unknown) => void) | undefined;
  let request: { id: string; options: Options; bytes?: Uint8Array };
  const client = {
    integration: {
      async registerProvider() {
        return { targetRef: 'df' };
      },
      async unregisterProvider() {
        wake?.({ calls: [], canceledCallIds: [] });
      },
      async pollProvider() {
        return new Promise((resolve) => {
          wake = resolve;
        });
      },
      async completeProvider(reply: {
        callId: string;
        asset?: { relativePath: string; source?: unknown };
        resultJson: string;
        errorCode: string;
      }) {
        const { options, bytes } = request;
        const p = reply.asset?.relativePath;
        const accepted = options.accepted !== false;
        const png = p && reply.asset?.source ? files.get(p) : undefined;
        if (accepted && bytes && p) files.set(p, bytes);
        replies.push({
          id: reply.callId,
          error: reply.errorCode,
          value: reply.resultJson ? JSON.parse(reply.resultJson) : undefined,
          png,
        });
        if (options.loseReply) throw Error('acknowledgement lost');
        return { accepted };
      },
    },
    storage: {
      assets: {
        async list() {
          return { assets: [...files.keys()].map((relativePath) => ({ relativePath })), nextCursor: '' };
        },
        async read({ relativePath }: { relativePath: string }) {
          const bytes = files.get(relativePath)!;
          return {
            asset: { sha256: digest(bytes), sizeBytes: bytes.length },
            body: [bytes.slice(0, 3), bytes.slice(3)],
          };
        },
        async write({ relativePath, body }: { relativePath: string; body: Uint8Array }) {
          files.set(relativePath, body);
          return { sizeBytes: body.length, sha256: digest(body) };
        },
        async remove(path: string) {
          files.delete(path);
        },
      },
    },
  };
  const service = new TableProvider(client as unknown as ConstructorParameters<typeof TableProvider>[0]);
  cleanup.push(service);
  async function polling() {
    for (let i = 0; i < 2000; i++) {
      if (wake) return;
      await new Promise((r) => setTimeout(r, 1));
    }
    throw Error('No active provider');
  }
  async function invoke(input: string | string[], options: Options = {}) {
    await polling();
    const bytes = typeof input === 'string' ? Buffer.from(input) : undefined;
    const id = randomUUID();
    request = { id, options, bytes };
    const call = {
      targetRef: 'df',
      callId: id,
      consumerRef: options.owner ?? 'one',
      operation: bytes ? stage : review,
      inputJson: JSON.stringify(bytes ? { inputType: 'table.csv.utf8.v1' } : { inputs: input }),
      offeredAsset: bytes
        ? { sha256: digest(bytes), mediaType: options.type ?? 'text/csv', sizeBytes: bytes.length }
        : undefined,
    };
    const resolve = wake!;
    wake = undefined;
    resolve({ calls: [call], canceledCallIds: options.canceled ? [id] : [] });
    await polling();
    const matching = replies.filter((r) => r.id === id);
    expect(matching.length).toBeLessThanOrEqual(1);
    expect(files.size).toBe(0);
    return matching[0];
  }
  service.start();
  await polling();
  return { service, invoke, files, replies };
}

it('keeps typed directions and returns counts and a PNG in caller order', async () => {
  expect(offer.operations.map((op) => [op.name, op.assetTransfer, op.effect])).toEqual([
    [stage, 'to-provider', 'write'],
    [review, 'to-consumer', 'write'],
  ]);
  const { invoke, service } = await open();
  const a = (await invoke('key,title\n7,private\n7')).value.inputRef;
  const b = (await invoke('key,title\n7,ok')).value.inputRef;
  const out = await invoke([b, a]);
  expect(out.value.findings).toMatchObject([
    { inputRef: b, missing: 0, duplicates: 0 },
    { inputRef: a, missing: 1, duplicates: 1, ragged: 1, examples: [2] },
  ]);
  expect(out.value.method).toBe('csv.first-column.v1');
  expect(JSON.stringify(out.value)).not.toContain('private');
  expect(out.png?.slice(0, 8)).toEqual(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
  expect(service.status().preview).toBe(Buffer.from(out.png!).toString('base64'));
});
it('binds references to one consumer and provider lifetime, even for identical files', async () => {
  const { invoke, service } = await open();
  const a = (await invoke('key\n1')).value.inputRef;
  const b = (await invoke('key\n1', { owner: 'two' })).value.inputRef;
  expect(a).not.toBe(b);
  for (const refs of [[a, b], [b], [a, a], [], [randomUUID()], [a, a, b]])
    expect((await invoke(refs)).error).toBe('TABLE_CHECK_FAILED');
  expect((await invoke([a])).error).toBe('');
  await service.stop();
  expect(service.status()).toMatchObject({ state: 'off', preview: '' });
  service.start();
  await turn();
  expect((await invoke([a])).error).toBe('TABLE_CHECK_FAILED');
});
it('expires counts and the preview, rejects a foreign handle and never reuses a stale PNG', async () => {
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  const { invoke, service } = await open();
  const entry = (await invoke('a\none')).value;
  expect(Date.parse(entry.expiresAt)).toBe(now + 900000);
  expect((await invoke([entry.inputRef])).png).toBeTruthy();
  clock.mockReturnValue(now + 900000);
  expect((await invoke([entry.inputRef])).png).toBeUndefined();
  expect(service.status().preview).toBe('');
});
it('cancellation, a lost or denied receipt and invalid input cannot publish a review', async () => {
  const { invoke, service } = await open();
  expect(await invoke('a\n1', { canceled: true })).toBeUndefined();
  expect((await invoke('a\n1', { type: 'application/octet-stream' })).error).toBeTruthy();
  for (const source of [
    await invoke('a\n1', { accepted: false }),
    await invoke('a\n1', { loseReply: true }),
    await invoke('a,a\n1,2'),
  ]) {
    expect((await invoke([source.value.inputRef])).error).toBe('TABLE_CHECK_FAILED');
  }
  const valid = (await invoke('a\n1')).value;
  await invoke([valid.inputRef], { accepted: false });
  expect(service.status().completed).toBe(0);
});
