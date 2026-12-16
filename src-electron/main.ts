import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, protocol, session, webContents } from 'electron';
import { configureNimiElectronAppHostProfile } from '@nimiplatform/kit/shell/electron/host-profile';
import type { NimiElectronLocalAppTunnelProxy } from '@nimiplatform/kit/shell/electron/main';
import type { TunnelAuthForwarder } from './tunnel-bridge.js';

declare const __NIMI_ELECTRON_PRODUCTION__: boolean;

// Bind user data, session data and temp to the Host profile Nimi Desktop
// prepared under the selected data root, before any session or window and
// before the rest of Kit loads: a module that failed to load first would
// leave Electron on its default paths in the OS user's profile.
try {
  configureNimiElectronAppHostProfile(app);
} catch (error) {
  process.stderr.write(`[nimi-app-host-profile] ${error instanceof Error ? error.message : String(error)}\n`);
  app.exit(78);
  throw error;
}

const {
  createNimiElectronAppChromeHost,
  isAllowedElectronRendererUrl,
  registerNimiElectronAppAssetProtocolScheme,
  registerNimiElectronAppBridge,
} = await import('@nimiplatform/kit/shell/electron/main');
const { Workspace } = await import('./workspace.js');
const { TableProvider } = await import('./table-provider.js');
const { DATA_FORMULATOR_TUNNEL_ROUTES, createTunnelAuthForwarder } = await import('./tunnel-bridge.js');

const APP_ID = 'io.github.nimiplatform.data-formulator';
const NATIVE_BUNDLE_IDENTIFIER = 'ai.nimi.apps.io.github.nimiplatform.data-formulator';
const IS_PRODUCTION_BUNDLE = typeof __NIMI_ELECTRON_PRODUCTION__ !== 'undefined'
  && __NIMI_ELECTRON_PRODUCTION__;
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(currentDir, '..');
const appIconPath = path.join(currentDir, process.platform === 'win32' ? 'app-icon.ico' : process.platform === 'darwin' ? 'app-icon-macos.png' : 'app-icon.png');
if (IS_PRODUCTION_BUNDLE && !existsSync(appIconPath)) throw new Error('Packaged App icon is missing.');
const windowIcon = existsSync(appIconPath) ? appIconPath : undefined;
const preloadPath = path.join(currentDir, 'preload.cjs');
const productionRendererUrl = pathToFileURL(path.join(appRoot, 'dist', 'index.html')).toString();
const developmentRendererUrl = readDevelopmentRendererUrl();
const rendererUrl = developmentRendererUrl || productionRendererUrl;
const allowedRendererUrls = [rendererUrl];

let resettingRenderer = false;
let quitting = false;
let shutdownPromise: Promise<void> | undefined;
let sessionGeneration = 0;
let workspace: import('./workspace.js').Workspace | undefined;
let quality: InstanceType<typeof TableProvider> | undefined;
let starting: Promise<string> | undefined;
let tunnelForwarder: TunnelAuthForwarder | undefined;
let tunnelProxy: NimiElectronLocalAppTunnelProxy | undefined;

async function stopTunnelAndWorkspace(): Promise<void> {
  const closingQuality = quality?.stop();
  quality = undefined;
  const closingProxy = tunnelProxy;
  tunnelProxy = undefined;
  const closingForwarder = tunnelForwarder;
  tunnelForwarder = undefined;
  const closingWorkspace = workspace;
  workspace = undefined;
  starting = undefined;

  await closingProxy?.close().catch(() => undefined);
  await Promise.allSettled([
    closingQuality,
    closingForwarder?.close().catch(() => undefined),
    closingWorkspace?.stop().catch(() => undefined),
  ]);
}

app.setName('Data Formulator');
if (process.platform === 'win32') {
  app.setAppUserModelId(IS_PRODUCTION_BUNDLE ? NATIVE_BUNDLE_IDENTIFIER : `ai.nimi.dev.apps.${APP_ID}`);
}
const chromeHost = createNimiElectronAppChromeHost({
  metadata: { name: 'Data Formulator', version: app.getVersion() },
  titleBarStyle: 'native',
  allowedRendererUrls,
  app,
  appCommands: [{ id: 'app.nimi-account', menu: 'file', labels: { en: 'Nimi account', zh: 'Nimi 账号' } }],
  menu: {
    buildFromTemplate: template => Menu.buildFromTemplate(template as Electron.MenuItemConstructorOptions[]),
    setApplicationMenu: menu => Menu.setApplicationMenu(menu as Electron.Menu | null),
  },
});
registerNimiElectronAppAssetProtocolScheme(protocol);

void app.whenReady().then(async () => {
  if (process.platform === 'darwin' && !IS_PRODUCTION_BUNDLE && windowIcon) app.dock?.setIcon(windowIcon);
  const bridge = registerNimiElectronAppBridge({
    chromeHost,
    appId: APP_ID,
    allowedRendererUrls,
    assetMediaPlatform: { protocol, webRequest: session.defaultSession.webRequest, webContents },
    ipcMain,
    appCommandHandlers: {
      'quality.status': async () => quality?.status() ?? { state: 'off' },
      'quality.start': async () => {
        if (!quality || shutdownPromise) throw Error('Workspace disconnected');
        return quality.start();
      },
      'quality.stop': async () => quality?.stop() ?? { state: 'off' },
      'workspace.open': async () => ({ apiUrl: await ensureWorkspace() }),
      'workspace.cancel': async ({ payload }) => {
        if (typeof payload.id !== 'string') throw new Error('Missing analysis request ID');
        workspace?.cancel(payload.id);
        return {};
      },
    },
    onSessionReady: services => {
      quality = new TableProvider(services);
      const generation = sessionGeneration;
      void startTunnelForActiveSession(generation).catch((error: unknown) => {
        if (quitting || shutdownPromise || generation !== sessionGeneration) return;
        process.stderr.write(`[data-formulator-tunnel] ${error instanceof Error ? error.message : String(error)}\n`);
      });
    },
    onSessionInvalidated: () => {
      sessionGeneration += 1;
      void stopTunnelAndWorkspace();
      resetAccountScopedRenderer();
    },
  });

  function ensureWorkspace(): Promise<string> {
    if (!workspace || workspace.lifetime.signal.aborted) {
      const next = new Workspace(bridge.services);
      workspace = next;
      starting = next.start(appRoot, path.join(app.getPath('appData'), 'Data Formulator'), rendererUrl, IS_PRODUCTION_BUNDLE)
        .catch(error => {
          next.stop();
          if (workspace === next) {
            workspace = undefined;
            starting = undefined;
          }
          throw error;
        });
    }
    return starting!;
  }

  async function startTunnelForActiveSession(generation: number): Promise<void> {
    const apiUrl = await ensureWorkspace();
    if (quitting || shutdownPromise || generation !== sessionGeneration || !workspace || workspace.lifetime.signal.aborted) {
      return;
    }

    const previousProxy = tunnelProxy;
    tunnelProxy = undefined;
    await previousProxy?.close().catch(() => undefined);

    const previousForwarder = tunnelForwarder;
    tunnelForwarder = undefined;
    await previousForwarder?.close().catch(() => undefined);

    if (quitting || shutdownPromise || generation !== sessionGeneration || !workspace || workspace.lifetime.signal.aborted) {
      return;
    }

    const currentWorkspace = workspace;
    const forwarder = await createTunnelAuthForwarder({
      targetOrigin: apiUrl,
      token: currentWorkspace.token,
      routes: DATA_FORMULATOR_TUNNEL_ROUTES,
      onCancelTask: (taskId) => currentWorkspace.cancel(taskId),
    });
    if (quitting || shutdownPromise || generation !== sessionGeneration || workspace !== currentWorkspace || currentWorkspace.lifetime.signal.aborted) {
      await forwarder.close().catch(() => undefined);
      return;
    }
    tunnelForwarder = forwarder;
    try {
      const proxy = await bridge.startLocalAppTunnel({
        baseUrl: forwarder.baseUrl,
        routes: DATA_FORMULATOR_TUNNEL_ROUTES,
        locationPolicy: 'strip',
        onClosed: () => {
          if (tunnelProxy === proxy) tunnelProxy = undefined;
          if (tunnelForwarder === forwarder) {
            tunnelForwarder = undefined;
            void forwarder.close().catch(() => undefined);
          }
        },
      });
      if (quitting || shutdownPromise || generation !== sessionGeneration) {
        if (tunnelForwarder === forwarder) tunnelForwarder = undefined;
        await proxy.close().catch(() => undefined);
        await forwarder.close().catch(() => undefined);
        return;
      }
      tunnelProxy = proxy;
    } catch (error) {
      if (tunnelForwarder === forwarder) tunnelForwarder = undefined;
      await forwarder.close().catch(() => undefined);
      throw error;
    }
  }

  session.defaultSession.webRequest.onBeforeSendHeaders((details, respond) => {
    const headers = { ...details.requestHeaders };
    if (
      workspace?.apiUrl
      && !workspace.lifetime.signal.aborted
      && details.url.startsWith(workspace.apiUrl + '/api/')
      && details.frame
      && details.frame.parent === null
      && isAllowedElectronRendererUrl(details.frame.url, allowedRendererUrls)
      && BrowserWindow.getAllWindows().some(w => w.webContents.id === details.webContentsId)
    ) {
      headers['X-DF-Process'] = workspace.token;
    }
    respond({ requestHeaders: headers });
  });

  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    if (shutdownPromise) return;
    sessionGeneration += 1;
    shutdownPromise = stopTunnelAndWorkspace()
      .catch(() => undefined)
      .finally(() => {
        bridge.unregister();
        quitting = true;
        app.quit();
      });
  });

  await createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !resettingRenderer && BrowserWindow.getAllWindows().length === 0) app.quit();
});

// A revoked/account-changed scope must not leave renderer timers or queued
// promises alive to use the rebound Host. This does not run on normal renewal.
function resetAccountScopedRenderer(): void {
  const windows = BrowserWindow.getAllWindows();
  if (quitting || shutdownPromise || windows.length === 0) return;
  resettingRenderer = true;
  try {
    for (const window of windows) window.destroy();
    void createMainWindow().catch((error: unknown) => {
      process.stderr.write(`[nimi-app-session-reset] ${error instanceof Error ? error.message : String(error)}\n`);
    });
  } finally { resettingRenderer = false; }
}

async function createMainWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 360,
    minHeight: 560,
    title: 'Data Formulator',
    icon: windowIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  chromeHost.bindWindow(window);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedElectronRendererUrl(url, allowedRendererUrls)) event.preventDefault();
  });
  try {
    await window.loadURL(rendererUrl);
  } catch (error) {
    if (!window.isDestroyed()) throw error;
  }
}

function readDevelopmentRendererUrl(): string {
  const flag = '--nimi-dev-renderer-url';
  const prefix = '--nimi-dev-renderer-url=';
  const hasDevelopmentRendererArgument = process.argv.some((value) => value === flag || value.startsWith(prefix));
  if (IS_PRODUCTION_BUNDLE && hasDevelopmentRendererArgument) {
    throw new Error('The production Electron bundle rejects --nimi-dev-renderer-url.');
  }
  if (process.argv.includes(flag)) throw new Error('Nimi development renderer URL is missing.');
  const values = process.argv.filter((value) => value.startsWith(prefix));
  if (values.length === 0) return '';
  if (values.length !== 1) throw new Error('Nimi development renderer URL must be singular.');
  const selected = values[0];
  if (!selected) throw new Error('Nimi development renderer URL is missing.');
  const raw = selected.slice(prefix.length);
  const parsed = new URL(raw);
  if (
    parsed.protocol !== 'http:'
    || !['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname.toLowerCase())
    || !parsed.port
    || parsed.username
    || parsed.password
    || (parsed.pathname !== '/' && parsed.pathname !== '')
    || parsed.search
    || parsed.hash
  ) {
    throw new Error('Nimi development renderer URL must be exact loopback.');
  }
  return parsed.origin;
}
