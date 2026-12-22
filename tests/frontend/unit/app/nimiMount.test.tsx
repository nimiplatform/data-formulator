import React, { useContext, useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppScope, NimiAppSessionSnapshot } from '@nimiplatform/app-shell';
import { WorkspaceConnection } from '../../../../src/nimi/workspace-connection';
import { detachWorkspace } from '../../../../src/nimi/transport';

const mocks = vi.hoisted(() => ({
  shell: null as FakeNimiShell | null,
  productMountCount: 0,
  productUnmountCount: 0,
  discardSignedOutWorkspace: vi.fn(),
  bindStorageIdentity: vi.fn(() => true),
}));

class FakeNimiShell extends EventTarget {
  snapshot: NimiAppSessionSnapshot;
  scope: NimiAppScope | null;

  constructor(snapshot: NimiAppSessionSnapshot, scope: NimiAppScope | null) {
    super();
    this.snapshot = snapshot;
    this.scope = scope;
  }

  emitState(snapshot: NimiAppSessionSnapshot, scope: NimiAppScope | null) {
    this.snapshot = snapshot;
    this.scope = scope;
    this.dispatchEvent(new CustomEvent('nimi:scope-change'));
    this.dispatchEvent(new CustomEvent('nimi:state-change'));
  }

  emitRevoked(reasonCode: string) {
    this.snapshot = {
      ...this.snapshot,
      runtime: { status: 'disconnected' },
      issue: {
        area: 'runtime',
        message: 'App tunnel access is paused.',
        reasonCode,
      },
      revoked: true,
      view: null,
      webView: null,
    };
    this.scope = null;
    this.dispatchEvent(new CustomEvent('nimi:revoked', { detail: { reasonCode } }));
    this.dispatchEvent(new CustomEvent('nimi:state-change'));
  }
}

function makeScope(viewKey: string): NimiAppScope {
  return {
    client: {} as NimiAppScope['client'],
    features: {} as NimiAppScope['features'],
    signal: new AbortController().signal,
    viewKey,
  };
}

function signedInConnectedSnapshot(scope: NimiAppScope, webViewKey: string): NimiAppSessionSnapshot {
  return {
    identity: {
      status: 'signed-in',
      user: { displayName: 'Analyst', accountId: 'acct-1' },
      viewKey: 'identity-1',
      signal: new AbortController().signal,
    },
    runtime: { status: 'connected', scope },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: { viewKey: webViewKey, scope },
    webView: { viewKey: webViewKey, scope },
  };
}

function transientDisconnectSnapshot(webViewKey: string): NimiAppSessionSnapshot {
  return {
    identity: {
      status: 'signed-in',
      user: { displayName: 'Analyst', accountId: 'acct-1' },
      viewKey: 'identity-1',
      signal: new AbortController().signal,
    },
    runtime: { status: 'recovering' },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: { viewKey: webViewKey, scope: null },
    webView: { viewKey: webViewKey, scope: null },
  };
}

function signedOutSnapshot(): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-out' },
    runtime: { status: 'disconnected', reason: 'signed-out' },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: null,
    webView: null,
  };
}

vi.mock('@nimiplatform/app-shell', () => ({
  waitForNimiShell: vi.fn(async () => {
    if (!mocks.shell) throw new Error('No fake shell configured');
    return mocks.shell;
  }),
}));

vi.mock('../../../../src/nimi/storage-identity', () => ({
  bindStorageIdentity: (...args: unknown[]) => mocks.bindStorageIdentity(...(args as [string])),
  discardSignedOutWorkspace: () => mocks.discardSignedOutWorkspace(),
}));

vi.mock('../../../../src/product', () => ({
  default: function MockProduct() {
    const connected = useContext(WorkspaceConnection);
    const [draft, setDraft] = useState('');

    useEffect(() => {
      mocks.productMountCount += 1;
      return () => {
        mocks.productUnmountCount += 1;
      };
    }, []);

    return (
      <div>
        <span data-testid="connection-state">{connected ? 'connected' : 'disconnected'}</span>
        <input
          aria-label="analysis-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
    );
  },
}));

import { AppShellFrame } from '../../../../src/nimi/mount';

const WORKSPACE_UUID = '11111111-2222-3333-4444-555555555555';

function okAppConfigResponse() {
  return new Response(JSON.stringify({ data: { WORKSPACE_STORAGE_ID: WORKSPACE_UUID } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('AppShellFrame session boundaries', () => {
  beforeEach(() => {
    mocks.productMountCount = 0;
    mocks.productUnmountCount = 0;
    mocks.discardSignedOutWorkspace.mockReset();
    mocks.bindStorageIdentity.mockReset();
    mocks.bindStorageIdentity.mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    detachWorkspace();
    vi.unstubAllGlobals();
    mocks.shell = null;
  });

  it('preserves mounted product and draft across transient disconnect and reconnect without remounting', async () => {
    const scope1 = makeScope('conn-1');
    const scope2 = makeScope('conn-2');
    const shell = new FakeNimiShell(signedInConnectedSnapshot(scope1, 'web-1-1'), scope1);
    mocks.shell = shell;

    const fetchMock = vi.fn(async () => okAppConfigResponse());
    vi.stubGlobal('fetch', fetchMock);

    render(<AppShellFrame web={true} />);

    const input = await screen.findByLabelText('analysis-draft');
    expect(screen.getByTestId('connection-state').textContent).toBe('connected');
    expect(mocks.productMountCount).toBe(1);

    fireEvent.change(input, { target: { value: 'Compare revenue by region' } });
    expect((input as HTMLInputElement).value).toBe('Compare revenue by region');

    // Transient disconnect keeps view.viewKey intact
    act(() => {
      shell.emitState(transientDisconnectSnapshot('web-1-1'), null);
    });

    expect(screen.getByTestId('connection-state').textContent).toBe('disconnected');
    expect((screen.getByLabelText('analysis-draft') as HTMLInputElement).value).toBe('Compare revenue by region');
    expect(mocks.productUnmountCount).toBe(0);
    expect(mocks.discardSignedOutWorkspace).not.toHaveBeenCalled();

    // Reconnect under same view.viewKey re-attaches without unmounting Product
    act(() => {
      shell.emitState(signedInConnectedSnapshot(scope2, 'web-1-1'), scope2);
    });

    await waitFor(() => {
      expect(screen.getByTestId('connection-state').textContent).toBe('connected');
    });
    expect((screen.getByLabelText('analysis-draft') as HTMLInputElement).value).toBe('Compare revenue by region');
    expect(mocks.productMountCount).toBe(1);
    expect(mocks.productUnmountCount).toBe(0);
  });

  it('unmounts product on revocation and clears signed-out workspace on explicit sign-out', async () => {
    const scope1 = makeScope('conn-1');
    const shell = new FakeNimiShell(signedInConnectedSnapshot(scope1, 'web-1-1'), scope1);
    mocks.shell = shell;
    vi.stubGlobal('fetch', vi.fn(async () => okAppConfigResponse()));

    render(<AppShellFrame web={true} />);
    await screen.findByLabelText('analysis-draft');
    expect(mocks.productMountCount).toBe(1);

    act(() => {
      shell.emitRevoked('RUNTIME_CLIENT_SOURCE_PAUSED');
    });

    expect(screen.queryByLabelText('analysis-draft')).toBeNull();
    expect(mocks.productUnmountCount).toBe(1);
    expect(mocks.discardSignedOutWorkspace).not.toHaveBeenCalled();

    act(() => {
      shell.emitState(signedOutSnapshot(), null);
    });

    expect(mocks.discardSignedOutWorkspace).toHaveBeenCalled();
  });

  it('does not discard signed-out data on a late mount while revocation is still active', async () => {
    const shell = new FakeNimiShell({ ...signedOutSnapshot(), revoked: true }, null);
    mocks.shell = shell;
    await act(async () => { render(<AppShellFrame web={true} />); });
    expect(mocks.discardSignedOutWorkspace).not.toHaveBeenCalled();
    expect(mocks.productMountCount).toBe(0);
    act(() => shell.emitState(signedOutSnapshot(), null));
    expect(mocks.discardSignedOutWorkspace).toHaveBeenCalled();
  });

  it('unmounts previous workspace on cross-account viewKey switch', async () => {
    const scope1 = makeScope('conn-1');
    const scope2 = makeScope('conn-2');
    const shell = new FakeNimiShell(signedInConnectedSnapshot(scope1, 'web-1-1'), scope1);
    mocks.shell = shell;
    vi.stubGlobal('fetch', vi.fn(async () => okAppConfigResponse()));

    render(<AppShellFrame web={true} />);
    const input = await screen.findByLabelText('analysis-draft');
    fireEvent.change(input, { target: { value: 'Account A secret query' } });

    act(() => {
      shell.emitState(signedInConnectedSnapshot(scope2, 'web-2-1'), scope2);
    });

    await waitFor(() => {
      expect(mocks.productMountCount).toBe(2);
    });
    expect(mocks.productUnmountCount).toBe(1);
    expect((screen.getByLabelText('analysis-draft') as HTMLInputElement).value).toBe('');
  });

  it('surfaces localized PC reconnect guidance on 503 tunnel unavailable responses', async () => {
    const scope1 = makeScope('conn-1');
    const shell = new FakeNimiShell(signedInConnectedSnapshot(scope1, 'web-1-1'), scope1);
    mocks.shell = shell;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({
        error: 'tunnel_unavailable',
        reasonCode: 'REMOTE_TUNNEL_RESET_BACKEND_UNAVAILABLE',
        message: 'PC app is not running',
      }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })),
    );

    render(<AppShellFrame web={true} />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Data Formulator/i);
    expect(screen.getByRole('button', { name: /Reconnect workspace|重新连接工作区/ })).toBeTruthy();
  });
});
