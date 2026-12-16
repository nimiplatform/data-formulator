import { ensureNimiShellMounted, invokeShell, listenShell } from '@nimiplatform/app-shell/runtime';
import { mount } from './nimi/mount';

// Ensure static Electron builds (file://dist/index.html) have canonical bootstrap metadata
// before <nimi-shell> connects as a sibling element of #root.
if (typeof document !== 'undefined' && !document.getElementById('nimi-shell-bootstrap')) {
  const projected =
    typeof __NIMI_APP_SHELL_BOOTSTRAP__ !== 'undefined' ? __NIMI_APP_SHELL_BOOTSTRAP__ : undefined;
  if (!projected) {
    throw new Error('Missing build-time __NIMI_APP_SHELL_BOOTSTRAP__ projected from nimi.app.yaml.');
  }
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'nimi-shell-bootstrap';
  script.textContent = JSON.stringify({ ...projected, carrier: projected.carrier ?? 'native' });
  document.head.appendChild(script);
}

const shell = ensureNimiShellMounted(document);
const unlistenMenu = listenShell?.('nimi.chrome.command', (event) => {
  const payload = event?.payload as { commandId?: string } | undefined;
  if (payload?.commandId === 'app.nimi-account') {
    shell?.openCenter({ section: 'account' });
  }
});

const dispose = mount({
  web: false,
  quality: action => invokeShell('quality.' + action, {}),
  requestWorkspace: () => invokeShell<{ apiUrl: string }>('workspace.open', {}),
  cancelRequest: (id: string) => invokeShell('workspace.cancel', { id }),
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    void unlistenMenu?.then((off) => off()).catch(() => undefined);
    dispose();
  });
}
