import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Provider } from 'react-redux';
import { VirtuosoMockContext } from 'react-virtuoso';
import { afterEach, expect, it, vi } from 'vitest';
import * as api from '../../../../src/app/apiClient';
import { dataFormulatorReducer, dfActions } from '../../../../src/app/dfSlice';
import { FreeDataViewFC } from '../../../../src/views/DataView';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('loads a workspace table without a preview, searches it and restores the first page', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const store = configureStore({ reducer: dataFormulatorReducer });
    store.dispatch(dfActions.loadState({
        inputTables: [{
            id: 'trips', displayId: 'Trips', kind: 'input-table',
            source: { kind: 'workspace', tableId: 'trips_2026' },
            snapshot: { rowCount: 2, columns: [{ name: 'City', type: 'string' }], capturedAt: 1 },
        }],
        focusedId: { type: 'table', tableId: 'trips' },
    }));
    const firstPage = { data: { rows: [{ City: 'Oslo' }, { City: 'Kyoto' }], total_row_count: 2 } };
    const sample = vi.spyOn(api, 'apiRequest')
        .mockResolvedValueOnce(firstPage)
        .mockResolvedValueOnce({ data: { rows: [{ City: 'Kyoto' }], total_row_count: 1 } })
        .mockResolvedValueOnce(firstPage);
    const report = vi.fn();
    render(
        <Provider store={store}>
            <DndProvider backend={HTML5Backend}>
                <VirtuosoMockContext.Provider value={{ viewportHeight: 200, itemHeight: 25 }}>
                    <FreeDataViewFC tableId="trips" showHeaderBar hideFooter onStateReport={report} />
                </VirtuosoMockContext.Provider>
            </DndProvider>
        </Provider>,
    );

    expect(sample).toHaveBeenCalledOnce();
    expect(sample.mock.calls[0][0]).toBe('/api/tables/sample-table');
    const query = (index: number) => JSON.parse(String(sample.mock.calls[index][1]?.body));
    expect(query(0)).toMatchObject({ table: 'trips_2026', method: 'head', offset: 0 });
    expect(await screen.findByText('Oslo')).toBeInTheDocument();
    const search = screen.getByRole('textbox');
    fireEvent.change(search, { target: { value: 'Kyoto' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => expect(screen.queryByText('Oslo')).not.toBeInTheDocument());
    expect(query(1)).toMatchObject({ search: 'Kyoto', offset: 0 });
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ loadedCount: 1, rowCount: 1 }));

    fireEvent.keyDown(search, { key: 'Escape' });
    expect(await screen.findByText('Oslo')).toBeInTheDocument();
    expect(query(2)).toEqual(query(0));
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ loadedCount: 2, rowCount: 2 }));
});
