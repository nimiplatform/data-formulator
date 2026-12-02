import { invokeShell } from '@nimiplatform/kit/shell/renderer/bridge';
import type { NimiAppScope } from '@nimiplatform/kit/core/app-session';
import { bindWorkspaceScope, connectWorkspace, workspaceFetch } from './web-transport';

let scope: NimiAppScope | null = null;
let dispatch: ((url: string, options?: RequestInit) => Promise<Response>) | undefined;

export function detachWorkspace() {
  scope = null;
  dispatch = undefined;
  bindWorkspaceScope(null);
}

export async function attachWorkspace(current: NimiAppScope, web: boolean) {
  scope = current;
  bindWorkspaceScope(web ? current : null);
  if (web) {
    await connectWorkspace();
    current.signal.throwIfAborted();
    dispatch = workspaceFetch;
  } else {
    const { apiUrl } = await invokeShell<{ apiUrl: string }>('workspace.open', {});
    current.signal.throwIfAborted();
    dispatch = async (url, options = {}) => {
      const signal = options.signal ? AbortSignal.any([current.signal, options.signal]) : current.signal;
      signal.throwIfAborted();
      const id = crypto.randomUUID();
      const headers = new Headers(options.headers);
      headers.delete('X-Identity-Id');
      headers.set('X-DF-Request', id);
      const cancel = () => { if (!current.signal.aborted) void invokeShell('workspace.cancel', { id }).catch(() => undefined); };
      options.signal?.addEventListener('abort', cancel, { once: true });
      try {
        return await fetch(apiUrl + url, { ...options, headers, signal });
      } catch (error) { options.signal?.removeEventListener('abort', cancel); throw error; }
    };
  }
}

export function dataFetch(url: string | URL, options?: RequestInit) {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return fetch(url, options);
  if (!dispatch || !scope || scope.signal.aborted) throw new Error('Connect the Data Formulator workspace in Nimi.');
  return dispatch(url, options);
}
