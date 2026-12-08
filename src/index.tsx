import { ensureNimiShellMounted, invokeShell, listenShell } from '@nimiplatform/app-shell/runtime';
import { mount } from './nimi/mount';

declare const __DATA_FORMULATOR_DESKTOP_BOOTSTRAP__: Record<string, unknown>;

// Ensure static Electron builds (file://dist/index.html) have canonical bootstrap metadata
// before <nimi-shell> connects as a sibling element of #root.
if (typeof document !== 'undefined' && !document.getElementById('nimi-shell-bootstrap')) {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'nimi-shell-bootstrap';
  script.textContent = JSON.stringify(__DATA_FORMULATOR_DESKTOP_BOOTSTRAP__);
  document.head.appendChild(script);
}

const shell = ensureNimiShellMounted(document);
const unlistenMenu = listenShell?.('nimi.chrome.command', (event) => {
  const payload = event?.payload as { commandId?: string } | undefined;
  if (payload?.commandId === 'app.nimi-account' && shell?.session?.account?.kind === 'home-managed') {
    void shell.session.account.openAccountOwner();
  }
});

const dispose = mount({
  web: false,
  requestWorkspace: () => invokeShell<{ apiUrl: string }>('workspace.open', {}),
  cancelRequest: (id: string) => invokeShell('workspace.cancel', { id }),
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    void unlistenMenu?.then((off) => off()).catch(() => undefined);
    dispose();
  });
}
