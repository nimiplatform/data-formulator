import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { waitForNimiShell, type NimiAppScope } from '@nimiplatform/app-shell';
import { attachWorkspace, dataFetch, detachWorkspace, type DesktopWorkspaceHost } from './transport';
import { bindStorageIdentity, discardSignedOutWorkspace } from './storage-identity';
import { WorkspaceConnection } from './workspace-connection';
import './styles.css';

const Product = lazy(() => import('../product'));
const language = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
const zh = language === 'zh';

export interface MountOptions {
  readonly web: boolean;
  readonly requestWorkspace?: DesktopWorkspaceHost['requestWorkspace'];
  readonly cancelRequest?: DesktopWorkspaceHost['cancelRequest'];
}

function workspaceIssue(error: Error): string {
  const message = error.message || String(error);
  if (/TUNNEL_UNAVAILABLE|app-not-running|503/iu.test(message)) {
    return zh
      ? '在主电脑打开 Data Formulator，再重新连接工作区。'
      : 'Open Data Formulator on your PC, then reconnect to the workspace.';
  }
  return message;
}

function WorkspaceView({
  web,
  scope,
  desktopHost,
}: {
  web: boolean;
  scope: NimiAppScope | null;
  desktopHost?: DesktopWorkspaceHost;
}) {
  const [attached, setAttached] = useState<NimiAppScope | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError('');
    if (scope) {
      void (async () => {
        await attachWorkspace(scope, web, desktopHost);
        const response = await dataFetch('/api/app-config', { signal: scope.signal });
        if (!response.ok) throw new Error('Data Formulator workspace is unavailable');
        const key = (await response.json()).data?.WORKSPACE_STORAGE_ID;
        if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) {
          throw new Error('Invalid workspace storage identity');
        }
        if (!live || scope.signal.aborted) return;
        if (!bindStorageIdentity(key)) {
          location.reload();
          return;
        }
        setAttached(scope);
      })().catch((reason) => {
        if (live && !scope.signal.aborted) {
          setError(reason instanceof Error ? workspaceIssue(reason) : String(reason));
        }
      });
    }
    return () => {
      live = false;
      detachWorkspace();
    };
  }, [scope, web, desktopHost, attempt]);

  return (
    <>
      {!attached && (
        <header className="df-access-bar">
          <div className="df-access-brand">
            <span>Data Formulator</span>
          </div>
          <div className="df-access-controls">
            <nimi-model-pill slot-id="main" />
            <nimi-status-pill variant="pill" align="end" />
          </div>
        </header>
      )}
      {web && attached && !scope && (
        <p className="df-reconnecting" role="status">
          {zh
            ? '正在重新连接主电脑。可以继续编辑，连接恢复后可提交分析。'
            : 'Reconnecting to your PC. Keep editing and submit the analysis when connected.'}
        </p>
      )}
      {error && (
        <section role="alert" className="df-status">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {zh ? '重新连接工作区' : 'Reconnect workspace'}
          </button>
        </section>
      )}
      {attached ? (
        <WorkspaceConnection.Provider value={attached === scope && !error}>
          <Suspense fallback={null}>
            <Product />
          </Suspense>
        </WorkspaceConnection.Provider>
      ) : !error ? (
        <p role="status" className="df-status">
          {!scope
            ? (zh
                ? (web ? '请先通过 Nimi 账号连接你的主电脑工作区…' : '正在等待 Nimi 本地运行时连接…')
                : (web ? 'Sign in and connect to your primary PC workspace…' : 'Waiting for Nimi local runtime…'))
            : (zh ? '正在打开数据工作区…' : 'Opening your data workspace…')}
        </p>
      ) : null}
    </>
  );
}

const REVOCATION_REASON_CODES = new Set([
  'RUNTIME_CLIENT_SOURCE_PAUSED',
  'RUNTIME_CLIENT_NOT_ADMITTED',
  'SOURCE_NOT_ALLOWED',
  'RUNTIME_CLIENT_CONTEXT_INVALID',
  'PRIMARY_RUNTIME_BINDING_CHANGED',
  'RUNTIME_CLIENT_SOURCE_CHANGED',
]);

function AppShellFrame({ web, desktopHost }: { web: boolean; desktopHost?: DesktopWorkspaceHost }) {
  const [scope, setScope] = useState<NimiAppScope | null>(null);
  const [viewKey, setViewKey] = useState('signed-out-0');

  useEffect(() => {
    const controller = new AbortController();
    let cleanup: (() => void) | null = null;
    let resetSeq = 0;

    void waitForNimiShell({ signal: controller.signal })
      .then((shell) => {
        if (controller.signal.aborted) return;
        const resetViewKey = () => {
          setViewKey((prev) => (prev.startsWith('signed-out-') ? prev : `signed-out-${++resetSeq}`));
        };
        const sync = () => {
          const snap = shell.snapshot;
          const revoked = Boolean(snap?.pendingRevocation)
            || REVOCATION_REASON_CODES.has(snap?.issue?.reasonCode ?? '')
            || snap?.identity.status !== 'signed-in';

          if (web) {
            if (snap?.identity.status === 'signed-out' && snap.busy === 'none' && !snap.pendingRevocation) {
              discardSignedOutWorkspace();
            }
            const nextViewKey = revoked ? null : (snap?.webView?.viewKey ?? null);
            const nextScope = nextViewKey && snap?.runtime.status === 'connected'
              ? (shell.scope ?? snap.runtime.scope)
              : null;
            setScope(nextScope);
            if (!nextViewKey) {
              resetViewKey();
              return;
            }
            setViewKey(nextViewKey);
            return;
          }

          const nextScope = !revoked && snap?.runtime.status === 'connected'
            ? (shell.scope ?? snap.runtime.scope)
            : null;
          setScope(nextScope);
          if (!nextScope) {
            resetViewKey();
            return;
          }
          setViewKey(nextScope.viewKey);
        };
        const onRevoked = () => {
          detachWorkspace();
          setScope(null);
          resetViewKey();
        };
        sync();
        shell.addEventListener('nimi:ready', sync);
        shell.addEventListener('nimi:scope-change', sync);
        shell.addEventListener('nimi:state-change', sync);
        shell.addEventListener('nimi:revoked', onRevoked);
        cleanup = () => {
          shell.removeEventListener('nimi:ready', sync);
          shell.removeEventListener('nimi:scope-change', sync);
          shell.removeEventListener('nimi:state-change', sync);
          shell.removeEventListener('nimi:revoked', onRevoked);
        };
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
      cleanup?.();
    };
  }, [web]);

  return (
    <div className="df-window">
      <div className="df-workspace">
        <WorkspaceView key={viewKey} web={web} scope={scope} desktopHost={desktopHost} />
      </div>
    </div>
  );
}

export function mount({ web, requestWorkspace, cancelRequest }: MountOptions) {
  const root = createRoot(document.getElementById('root')!);
  const desktopHost = !web && requestWorkspace && cancelRequest
    ? { requestWorkspace, cancelRequest }
    : undefined;
  root.render(<AppShellFrame web={web} desktopHost={desktopHost} />);
  return () => {
    root.unmount();
    detachWorkspace();
  };
}
