import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { NimiAppSessionProvider, NimiAppAccessGate, NimiConnectionDock, useNimiAppSession, type NimiAppSession } from '@nimiplatform/kit/auth/app';
import { NimiAppChrome } from '@nimiplatform/kit/ui/app-chrome';
import { NimiThemeProvider, TooltipProvider } from '@nimiplatform/kit/ui';
import { attachWorkspace, dataFetch, detachWorkspace } from './transport';
import './styles.css';

const Product = lazy(() => import('../product'));
const language = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
import { bindStorageIdentity } from './storage-identity';

function WorkspaceView({ web }: { web: boolean }) {
  const { snapshot } = useNimiAppSession();
  const scope = snapshot.runtime.status === 'connected' ? snapshot.runtime.scope : null;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    if (scope) {
      void (async () => {
        await attachWorkspace(scope, web);
        const response = await dataFetch('/api/app-config', { signal: scope.signal });
        if (!response.ok) throw new Error('Data Formulator workspace is unavailable');
        const key = (await response.json()).data?.WORKSPACE_STORAGE_ID;
        if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid workspace storage identity');
        if (!live || scope.signal.aborted) return;
        if (!bindStorageIdentity(key)) { location.reload(); return; }
        setReady(true);
      })().catch(reason => { if (live && !scope.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)); });
    }
    return () => { live = false; detachWorkspace(); };
  }, [scope, web, attempt]);
  return <>
    {error && <section role="alert"><p>{error}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>{language === 'zh' ? '重新连接工作区' : 'Reconnect workspace'}</button></section>}
    {ready ? <Suspense fallback={null}><Product /></Suspense> : !error && <p role="status">{language === 'zh' ? '正在打开数据工作区…' : 'Opening your data workspace…'}</p>}
  </>;
}

export function mount(session: NimiAppSession, web: boolean) {
  const root = createRoot(document.getElementById('root')!);
  root.render(<NimiThemeProvider defaultScheme="light" accentPack="nimi-accent"><TooltipProvider><NimiAppSessionProvider session={session}>
    <div className="df-window">{web ? <NimiConnectionDock language={language} /> :
      <NimiAppChrome metadata={{ name: 'Data Formulator', version: '0.1.0', license: 'MIT' }} locale={language} />}
      <div className="df-workspace">{web ? <NimiAppAccessGate title="Data Formulator" language={language} retainWebView externalAccountControl webApp={{}}>
        {() => <WorkspaceView web />}
      </NimiAppAccessGate> : <NimiAppAccessGate title="Data Formulator" language={language}>
        {() => <WorkspaceView web={false} />}
      </NimiAppAccessGate>}</div>
    </div>
  </NimiAppSessionProvider></TooltipProvider></NimiThemeProvider>);
  void session.start();
  return () => { root.unmount(); session.dispose(); detachWorkspace(); };
}
