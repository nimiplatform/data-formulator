import { randomUUID } from 'node:crypto';
import type { NimiElectronAppBusinessServices } from '@nimiplatform/kit/shell/electron/main';
import { inspectCsv, maxTableBytes, qualityResult, type Counts } from './csv-quality.js';
import { renderQuality } from './quality-report.js';

type Services = Pick<NimiElectronAppBusinessServices, 'storage' | 'integration'>;
type Api = Services['integration'];
type Request = Awaited<ReturnType<Api['pollProvider']>>['calls'][number];
type Response = Parameters<Api['completeProvider']>[0];
const stage = 'tables.quality.v1.stage';
const review = 'tables.quality.v1.review';
const folder = 'quality-transfers/';
const lifetime = 15 * 60 * 1000;
const text = { type: 'string' };
const integer = { type: 'integer', minimum: 0 };
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const finding = object({
  inputRef: text,
  rows: integer,
  columns: integer,
  missing: integer,
  duplicates: integer,
  ragged: integer,
  examples: { type: 'array', maxItems: 6, items: integer },
});
const common = { effect: 'write', supportsCancel: false, retryPolicy: 'none' };
export const offer: Parameters<Api['registerProvider']>[0] = {
  integrationId: 'tables.quality.v1',
  displayName: 'Data Formulator · CSV 质检',
  skill:
    'Check one or compare two UTF-8 CSV tables with headers. Send each file once, then review the returned references in baseline and candidate order. First column is the key. Local, no model calls.',
  operations: [
    {
      ...common,
      name: stage,
      assetTransfer: 'to-provider',
      displayName: '接收 CSV / Receive CSV',
      description:
        'Up to 4 MiB per UTF-8 table. The local counts are available to the sending app for 15 minutes.',
      inputSchemaJson: JSON.stringify(object({ inputType: { type: 'string', const: 'table.csv.utf8.v1' } })),
      outputSchemaJson: JSON.stringify(object({ inputRef: text, expiresAt: text })),
    },
    {
      ...common,
      name: review,
      assetTransfer: 'to-consumer',
      displayName: '检查表格 / Review tables',
      description:
        'Return a PNG, counts of empty fields, repeated keys and uneven rows, and example record numbers.',
      inputSchemaJson: JSON.stringify(
        object({ inputs: { type: 'array', minItems: 1, maxItems: 2, uniqueItems: true, items: text } }),
      ),
      outputSchemaJson: JSON.stringify(
        object({ method: text, summary: text, findings: { type: 'array', maxItems: 2, items: finding } }),
      ),
    },
  ],
};

type Entry = { owner: string; expires: number; counts: Counts };
type State = 'off' | 'starting' | 'ready' | 'stopping' | 'failed';

export class TableProvider {
  private entries = new Map<string, Entry>();
  private state: State = 'off';
  private completed = 0;
  private preview = '';
  private previewUntil = 0;
  private loop?: Promise<void>;
  private stopSignal?: AbortController;
  private readonly services: Services;

  constructor(services: Services) {
    this.services = services;
  }

  status() {
    if (Date.now() >= this.previewUntil) this.preview = '';
    return { state: this.state, completed: this.completed, preview: this.preview };
  }

  start() {
    if (this.loop) return this.status();
    this.preview = '';
    this.completed = 0;
    const controller = new AbortController();
    this.stopSignal = controller;
    this.state = 'starting';
    this.loop = this.serve(controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) this.state = 'failed';
      })
      .finally(() => {
        this.entries.clear();
        this.loop = undefined;
        this.stopSignal = undefined;
        if (controller.signal.aborted) this.state = 'off';
      });
    return this.status();
  }

  async stop() {
    if (this.loop) {
      this.state = 'stopping';
      this.stopSignal?.abort();
      await this.loop;
    }
    this.preview = '';
    this.completed = 0;
    this.state = 'off';
    return this.status();
  }

  // No workspace database or model is involved. Clear transfers left by an
  // interrupted run before accepting files in the same application scope.
  private async clearTransfers(signal: AbortSignal) {
    const store = this.services.storage.assets;
    const remaining: string[] = [];
    let cursor = '';
    do {
      signal.throwIfAborted();
      const page = await store.list({ prefix: folder, ...(cursor && { cursor }) });
      for (const asset of page.assets) {
        if (asset.relativePath.startsWith(folder)) remaining.push(asset.relativePath);
      }
      cursor = page.nextCursor;
    } while (cursor);
    for (const path of remaining) {
      signal.throwIfAborted();
      await store.remove(path);
    }
  }

  private async serve(signal: AbortSignal) {
    await this.clearTransfers(signal);
    signal.throwIfAborted();
    const api = this.services.integration;
    const { targetRef } = await api.registerProvider(offer);
    let closing: Promise<unknown> | undefined;
    const end = () => {
      closing ??= api.unregisterProvider({ targetRef }).catch(() => undefined);
    };
    signal.addEventListener('abort', end, { once: true });
    const expiry = setInterval(() => {
      if (Date.now() >= this.previewUntil) this.preview = '';
      for (const [ref, entry] of this.entries) if (entry.expires <= Date.now()) this.entries.delete(ref);
    }, 30_000);
    try {
      signal.throwIfAborted();
      this.state = 'ready';
      while (!signal.aborted) {
        const { calls, canceledCallIds } = await api.pollProvider({ waitMs: 2500 });
        for (const call of calls) {
          signal.throwIfAborted();
          if (call.targetRef !== targetRef || canceledCallIds.includes(call.callId)) continue;
          await this.handle(call, signal);
        }
      }
    } finally {
      clearInterval(expiry);
      signal.removeEventListener('abort', end);
      end();
      await closing;
    }
  }

  private async handle(call: Request, signal: AbortSignal) {
    const { operation, callId, consumerRef: owner, offeredAsset: file } = call;
    const store = this.services.storage.assets;
    const api = this.services.integration;
    const relativePath = folder + randomUUID();
    let response: Response;
    let pending: { ref: string; expires: number } | undefined;
    let png: Uint8Array<ArrayBuffer> | undefined;
    try {
      const input = JSON.parse(call.inputJson);
      if (!owner) throw Error('Missing caller');
      if (
        operation === stage &&
        input.inputType === 'table.csv.utf8.v1' &&
        file?.mediaType === 'text/csv' &&
        file.sizeBytes > 0 &&
        file.sizeBytes <= maxTableBytes
      ) {
        pending = { ref: randomUUID(), expires: Date.now() + lifetime };
        response = {
          callId,
          errorCode: '',
          asset: { relativePath },
          resultJson: JSON.stringify({
            inputRef: pending.ref,
            expiresAt: new Date(pending.expires).toISOString(),
          }),
        };
      } else if (operation === review) {
        const inputs: unknown = input.inputs;
        if (
          !Array.isArray(inputs) ||
          inputs.length < 1 ||
          inputs.length > 2 ||
          new Set(inputs).size !== inputs.length
        )
          throw Error('Choose one or two distinct tables');
        const result = qualityResult(
          inputs.map((inputRef) => {
            const entry = typeof inputRef === 'string' && this.entries.get(inputRef);
            if (!entry || entry.owner !== owner || entry.expires <= Date.now())
              throw Error('Unavailable table');
            return { inputRef, counts: entry.counts };
          }),
        );
        png = await renderQuality(result.findings);
        signal.throwIfAborted();
        const mediaType = 'image/png';
        const { sha256, sizeBytes } = await store.write({
          relativePath,
          body: png,
          mediaType,
          overwrite: false,
        });
        response = {
          callId,
          errorCode: '',
          resultJson: JSON.stringify(result),
          asset: { relativePath, source: { mediaType, sha256, sizeBytes } },
        };
      } else throw Error('Unsupported request');
    } catch {
      response = { callId, errorCode: 'TABLE_CHECK_FAILED', resultJson: '' };
    }

    try {
      signal.throwIfAborted();
      const done = await api.completeProvider(response);
      if (!done.accepted || signal.aborted || response.errorCode) return;
      // Runtime makes an inbound asset available only after accepting the
      // receipt. The next poll cannot observe an unprocessed reference.
      if (pending && file) {
        const { asset, body } = await store.read({ relativePath });
        if (asset.sha256 !== file.sha256 || asset.sizeBytes !== file.sizeBytes) return;
        const bytes = new Uint8Array(file.sizeBytes);
        let offset = 0;
        for await (const chunk of body) {
          signal.throwIfAborted();
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        if (offset !== bytes.length) return;
        this.entries.set(pending.ref, { owner, expires: pending.expires, counts: inspectCsv(bytes) });
      } else if (png) {
        this.completed++;
        this.previewUntil = Date.now() + lifetime;
        this.preview = Buffer.from(png).toString('base64');
      }
    } catch {
      // Never acknowledge twice. Invalid CSV and unconfirmed delivery leave
      // no usable reference, so a review fails without disclosing any values.
    } finally {
      if (pending || png) {
        try {
          await store.remove(relativePath);
        } catch (error) {
          if (
            !signal.aborted &&
            !response.errorCode &&
            (await store.list({ prefix: relativePath })).assets.length
          ) {
            throw error;
          }
        }
      }
    }
  }
}
