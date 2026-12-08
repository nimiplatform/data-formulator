import type { NimiAppScope } from '@nimiplatform/app-shell';

export interface DesktopWorkspaceHost {
  readonly requestWorkspace: () => Promise<{ apiUrl: string }>;
  readonly cancelRequest: (id: string) => Promise<unknown>;
}

let scope: NimiAppScope | null = null;
let dispatch: ((url: string, options?: RequestInit) => Promise<Response>) | undefined;

export function detachWorkspace() {
  scope = null;
  dispatch = undefined;
}

export async function attachWorkspace(
  current: NimiAppScope,
  web: boolean,
  desktopHost?: DesktopWorkspaceHost,
) {
  scope = current;
  if (web) {
    current.signal.throwIfAborted();
    dispatch = async (url, options = {}) => {
      const signal = options.signal ? AbortSignal.any([current.signal, options.signal]) : current.signal;
      signal.throwIfAborted();
      const headers = new Headers(options.headers);
      headers.delete('X-Identity-Id');
      headers.delete('Authorization');
      return await fetch(url, { ...options, headers, signal });
    };
  } else {
    if (!desktopHost) throw new Error('Desktop workspace bridge is unavailable.');
    const { apiUrl } = await desktopHost.requestWorkspace();
    current.signal.throwIfAborted();
    dispatch = async (url, options = {}) => {
      const signal = options.signal ? AbortSignal.any([current.signal, options.signal]) : current.signal;
      signal.throwIfAborted();
      const id = crypto.randomUUID();
      const headers = new Headers(options.headers);
      headers.delete('X-Identity-Id');
      headers.set('X-DF-Request', id);
      const cancel = () => {
        if (!current.signal.aborted) {
          void desktopHost.cancelRequest(id).catch(() => undefined);
        }
      };
      options.signal?.addEventListener('abort', cancel, { once: true });
      try {
        return await fetch(apiUrl + url, { ...options, headers, signal });
      } finally {
        options.signal?.removeEventListener('abort', cancel);
      }
    };
  }
}

export function dataFetch(url: string | URL, options?: RequestInit) {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return fetch(url, options);
  if (!dispatch || !scope || scope.signal.aborted) throw new Error('Connect the Data Formulator workspace in Nimi.');
  return dispatch(url, options);
}
