// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import { attachWorkspace, dataFetch, detachWorkspace } from '../../../../src/nimi/transport';

const scope = () => ({ signal: new AbortController().signal }) as NimiAppScope;

afterEach(() => {
  detachWorkspace();
  vi.unstubAllGlobals();
});

it('never sends a new profile’s query to an old desktop worker that finishes starting late', async () => {
  const fetch = vi.fn(async () => new Response());
  vi.stubGlobal('fetch', fetch);
  const old = Promise.withResolvers<{ apiUrl: string }>();
  const first = attachWorkspace(scope(), false, { requestWorkspace: () => old.promise, cancelRequest: vi.fn() });
  detachWorkspace();
  await attachWorkspace(scope(), false, {
    requestWorkspace: async () => ({ apiUrl: 'http://current.test' }),
    cancelRequest: vi.fn(),
  });
  old.resolve({ apiUrl: 'http://previous.test' });
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  await dataFetch('/api/app-config');
  expect(fetch).toHaveBeenCalledWith('http://current.test/api/app-config', expect.any(Object));
});

it.each([true, false])('limits workspace headers and cancels the outstanding request on detach (web: %s)', async (web) => {
  const cancelRequest = vi.fn().mockResolvedValue(undefined);
  await attachWorkspace(scope(), web, web ? undefined : {
    requestWorkspace: async () => ({ apiUrl: 'http://worker.test' }),
    cancelRequest,
  });
  const fetch = vi.fn((_url: string, { signal }: RequestInit) =>
    new Promise<Response>((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason))),
  );
  vi.stubGlobal('fetch', fetch);
  const pending = dataFetch('/api/tables/list-tables', {
    headers: { 'X-Workspace-Id': 'movies', 'X-Identity-Id': 'stale', Authorization: 'Bearer test' },
  });
  const headers = new Headers(fetch.mock.calls[0]![1].headers);
  expect(headers.get('X-Workspace-Id')).toBe('movies');
  expect(headers.has('Authorization')).toBe(false);
  expect(headers.has('X-Identity-Id')).toBe(false);
  const signal = fetch.mock.calls[0]![1].signal;
  detachWorkspace();
  expect(signal?.aborted).toBe(true);
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  if (!web) expect(cancelRequest).toHaveBeenCalledWith(headers.get('X-DF-Request'));
  expect(() => dataFetch('/api/app-config')).toThrow('Connect');
});
