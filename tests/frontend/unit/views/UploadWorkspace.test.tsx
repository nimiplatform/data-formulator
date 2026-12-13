import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dataFormulatorReducer, dfActions, fetchGlobalModelList } from '../../../../src/app/dfSlice';
import { DataFormulatorFC } from '../../../../src/views/DataFormulator';
import { SimpleChartRecBox } from '../../../../src/views/SimpleChartRecBox';

const { getState, openCenter, streamRequest } = vi.hoisted(() => ({
    getState: vi.fn(),
    openCenter: vi.fn(),
    streamRequest: vi.fn(async function* (_url: string, _init: RequestInit) {}),
}));
vi.mock('@nimiplatform/app-shell', () => ({
    getNimiShell: () => ({ openCenter, bootstrap: __NIMI_APP_SHELL_BOOTSTRAP__, setDeclaredSlots: vi.fn() }),
}));
vi.mock('../../../../src/app/store', () => ({ store: { getState } }));
vi.mock('../../../../src/app/App', () => ({ toolName: 'Data Formulator' }));
vi.mock('../../../../src/app/apiClient', () => ({
    streamRequest, apiRequest: async () => ({ data: { connectors: [] } }), ApiRequestError: Error,
}));
vi.mock('../../../../src/app/workspaceService', () => ({
    listWorkspaces: async () => [], onWorkspaceListChanged: () => () => {},
}));
vi.mock('../../../../src/app/useDataRefresh', () => ({ useDerivedTableRefresh: () => {} }));
vi.mock('../../../../src/views/VisualizationView', () => ({ VisualizationViewFC: () => null }));
vi.mock('../../../../src/views/ReportView', () => ({ ReportView: () => null }));
vi.mock('../../../../src/views/ExampleSessions', () => ({ exampleSessions: [], fetchExampleSessions: async () => [] }));
vi.mock('../../../../src/components/AnvilLoader', () => ({ AnvilLoader: () => null }));
vi.mock('allotment', () => {
    const Pane = ({ children }: React.PropsWithChildren) => <>{children}</>;
    return { Allotment: Object.assign(Pane, { Pane }) };
});
vi.mock('../../../../src/views/DataThread', () => ({ DataThread: () => <SimpleChartRecBox /> }));
vi.mock('../../../../src/views/DataSourceSidebar', () => ({
    DataSourceSidebar: ({ onOpenUploadDialog }: { onOpenUploadDialog(): void }) =>
        <button onClick={() => onOpenUploadDialog()}>Add data</button>,
}));
vi.mock('../../../../src/views/UnifiedDataUploadDialog', () => ({
    DataLoadMenu: ({ onStartChat }: { onStartChat(text: string, images: string[], files: string[]): void }) =>
        <button onClick={() => onStartChat('plot', [], ['sheet_123.csv'])}>Ask analyst</button>,
    UnifiedDataUploadDialog: ({ open, onClose }: { open: boolean; onClose(): void }) =>
        open ? <button onClick={onClose}>Cancel upload</button> : null,
}));

beforeEach(() => {
    vi.stubGlobal('__DATA_FORMULATOR_WEB__', false);
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

function openApp() {
    const store = configureStore({ reducer: dataFormulatorReducer });
    getState.mockImplementation(store.getState);
    render(<Provider store={store}><DataFormulatorFC /></Provider>);
    return store;
}

it('keeps the blocked analyst draft mounted when a sidebar upload is canceled', async () => {
    const store = openApp();
    fireEvent.click(screen.getByText('Ask analyst'));
    expect(openCenter).toHaveBeenCalledWith({ section: 'models', slotId: 'main' });
    const workspace = store.getState().activeWorkspace;
    expect(workspace).toBeTruthy();
    const input = screen.getByRole('textbox');
    fireEvent.click(screen.getByText('Add data'));
    expect(input).toBeInTheDocument();
    fireEvent.click(screen.getByText('Cancel upload'));
    expect(store.getState().activeWorkspace).toEqual(workspace);
    expect(input).toHaveValue('plot');
    act(() => {
        store.dispatch(fetchGlobalModelList.pending('refresh', undefined));
        store.dispatch(fetchGlobalModelList.fulfilled([{ id: 'main', status: 'connected' }], 'refresh', undefined));
    });
    expect(streamRequest).not.toHaveBeenCalled();
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
    expect(streamRequest).toHaveBeenCalledOnce();
    expect(JSON.parse(streamRequest.mock.calls[0][1].body as string).scratch_files).toEqual(['scratch/sheet_123.csv']);
});

it('releases only the empty workspace created by that landing upload', () => {
    const store = openApp();
    fireEvent.click(screen.getByText('Add data'));
    expect(store.getState().activeWorkspace).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel upload'));
    expect(store.getState().activeWorkspace).toBeNull();
    fireEvent.click(screen.getByText('Add data'));
    const other = { id: 'another', displayName: 'Other session' };
    act(() => { store.dispatch(dfActions.setActiveWorkspace(other)); });
    fireEvent.click(screen.getByText('Cancel upload'));
    expect(store.getState().activeWorkspace).toEqual(other);
});
