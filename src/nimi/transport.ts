import type { NimiAppScope } from '@nimiplatform/app-shell';

export interface DesktopWorkspaceHost {
  readonly requestWorkspace: () => Promise<{ apiUrl: string }>;
  readonly cancelRequest: (id: string) => Promise<unknown>;
}

let connection: AbortController | undefined;
let dispatch: ((url: string, options?: RequestInit) => Promise<Response>) | undefined;

export function detachWorkspace() {
  dispatch = undefined;
  connection?.abort();
  connection = undefined;
}

export async function attachWorkspace(
  current: NimiAppScope,
  web: boolean,
  desktopHost?: DesktopWorkspaceHost,
) {
  detachWorkspace();
  const host = web ? undefined : desktopHost;
  if (!web && !host) throw new Error('Desktop workspace bridge is unavailable.');

  connection = new AbortController();
  const active = AbortSignal.any([current.signal, connection.signal]);
  active.throwIfAborted();
  const apiUrl = host ? (await host.requestWorkspace()).apiUrl : '';
  // The user may have switched workspaces while the worker started.
  active.throwIfAborted();
  dispatch = async (url, options = {}) => {
    const signal = options.signal ? AbortSignal.any([active, options.signal]) : active;
    signal.throwIfAborted();
    const headers = new Headers(options.headers);
    headers.delete('X-Identity-Id');
    headers.delete('Authorization');
    if (!host) return fetch(url, { ...options, headers, signal });

    const id = crypto.randomUUID();
    headers.set('X-DF-Request', id);
    const cancel = () => {
      if (!current.signal.aborted) void host.cancelRequest(id).catch(() => undefined);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      return await fetch(apiUrl + url, { ...options, headers, signal });
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };
}

export function dataFetch(url: string | URL, options?: RequestInit) {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return fetch(url, options);
  if (!dispatch) throw new Error('Connect the Data Formulator workspace in Nimi.');
  return dispatch(url, options);
}
