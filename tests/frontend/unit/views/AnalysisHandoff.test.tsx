import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dataFormulatorReducer, dfActions, fetchGlobalModelList } from '../../../../src/app/dfSlice';
import { DataLoadingChat } from '../../../../src/views/DataLoadingChat';
import { SimpleChartRecBox } from '../../../../src/views/SimpleChartRecBox';
import { createDictTable } from '../../../../src/components/ComponentType';

const { openCenter, streamRequest } = vi.hoisted(() => ({
    openCenter: vi.fn(),
    streamRequest: vi.fn(async function* (_url: string, _init: RequestInit) {}),
}));
vi.mock('@nimiplatform/app-shell', () => ({
    getNimiShell: () => ({ openCenter, bootstrap: __NIMI_APP_SHELL_BOOTSTRAP__, setDeclaredSlots: vi.fn() }),
}));
vi.mock('../../../../src/app/store', () => ({ store: { getState: () => ({}) } }));
vi.mock('../../../../src/app/apiClient', () => ({ streamRequest, apiRequest: vi.fn(), ApiRequestError: Error }));

const createStore = () => configureStore({ reducer: dataFormulatorReducer });
function changeModel(store: ReturnType<typeof createStore>) {
    act(() => {
        store.dispatch(fetchGlobalModelList.pending('update', undefined));
        store.dispatch(fetchGlobalModelList.fulfilled([{ id: 'current', status: 'connected' }], 'update', undefined));
    });
}

beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

const image = 'data:image/png;base64,AA==';
for (const analyst of [true, false]) {
    const Editor = analyst ? SimpleChartRecBox : DataLoadingChat;
    const enqueue = analyst ? dfActions.queueAnalystTask : dfActions.queueDataLoadingTask;

    it.each([
        { text: '', images: [image], attachments: [] },
        { text: '', images: [], attachments: ['sheet_123.csv'] },
        { text: 'plot', images: [image], attachments: ['sheet_123.csv'] },
    ])(`${Editor.name} keeps a blocked draft until explicit send %j`, async draft => {
        const store = createStore();
        store.dispatch(enqueue(draft));
        render(<Provider store={store}><Editor /></Provider>);
        expect(openCenter).toHaveBeenCalledWith({ section: 'models', slotId: 'main' });
        changeModel(store);
        const input = screen.getByRole('textbox');
        expect(input).toHaveValue(draft.text);
        expect(streamRequest).not.toHaveBeenCalled();
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(streamRequest).toHaveBeenCalledTimes(1));
        const body = JSON.parse(streamRequest.mock.calls[0][1].body as string);
        expect(body.model.id).toBe('current');
        if (analyst) {
            expect(body.attached_images ?? []).toEqual(draft.images);
            expect(body.scratch_files ?? []).toEqual(draft.attachments.map(name => 'scratch/' + name));
        } else {
            expect(body.messages[0].attachments).toEqual([
                ...draft.images.map(url => expect.objectContaining({ url })),
                ...draft.attachments.map(name => expect.objectContaining({ name })),
            ]);
        }
    });

    it(`${Editor.name} handles identical text as distinct submissions`, async () => {
        const store = createStore();
        changeModel(store);
        render(<Provider store={store}><Editor /></Provider>);
        for (let count = 1; count <= 2; count++) {
            await act(async () => {
                store.dispatch(enqueue({ text: 'again', images: [], attachments: [] }));
            });
            await waitFor(() => expect(streamRequest).toHaveBeenCalledTimes(count));
        }
    });
}

it('only announces a workflow replay after the analyst accepts it', async () => {
    const store = createStore();
    store.dispatch(dfActions.addTableToStore(createDictTable('sheet', [{ value: 3 }])));
    render(<Provider store={store}><SimpleChartRecBox /></Provider>);
    const replay = () => window.dispatchEvent(new CustomEvent('df-replay-workflow', { detail: { prompt: 'plot' } }));
    act(() => { replay(); });
    expect(openCenter).toHaveBeenCalledWith({ section: 'models', slotId: 'main' });
    expect(store.getState().messages).toHaveLength(0);
    changeModel(store);
    expect(streamRequest).not.toHaveBeenCalled();
    await act(async () => { replay(); });
    expect(streamRequest).toHaveBeenCalledTimes(1);
    expect(store.getState().messages).toContainEqual(expect.objectContaining({ type: 'info', component: 'data-agent' }));
});

it('does not take focus or replay a blocked background continuation', () => {
    const store = createStore();
    store.dispatch(dfActions.setDataLoadingChatPending({ text: 'resume', images: [], attachments: [], hidden: true }));
    render(<Provider store={store}><DataLoadingChat /></Provider>);
    changeModel(store);
    expect(openCenter).not.toHaveBeenCalled();
    expect(streamRequest).not.toHaveBeenCalled();
});
