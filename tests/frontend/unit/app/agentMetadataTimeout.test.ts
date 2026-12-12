import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
    apiRequest: vi.fn(),
}));

vi.mock('../../../../src/app/apiClient', () => ({
    apiRequest: mocks.apiRequest,
    ApiRequestError: class ApiRequestError extends Error {
        constructor(public apiError: any, public httpStatus: number) {
            super(apiError.message);
        }
        get isRetryable() { return this.apiError.retry === true; }
    },
}));

vi.mock('../../../../src/app/utils', () => ({
    getTriggers: vi.fn(() => []),
    getUrls: vi.fn(() => ({
        SERVER_PROCESS_DATA_ON_LOAD: '/api/agent/process-data-on-load',
        CODE_EXPL_URL: '/api/agent/code-expl',
    })),
    computeContentHash: vi.fn(() => 'hash'),
}));

vi.mock('../../../../src/app/chartCache', () => ({
    getChartPngDataUrl: vi.fn(),
}));

vi.mock('../../../../src/app/workspaceService', () => ({
    deleteTablesFromWorkspace: vi.fn(),
}));

vi.mock('../../../../src/app/identity', () => ({
    Identity: {},
    IdentityType: { BROWSER: 'browser' },
    getBrowserId: vi.fn(() => 'browser-id'),
}));

vi.mock('../../../../src/app/store', () => ({
    store: {
        getState: vi.fn(() => ({})),
        dispatch: vi.fn(),
    },
}));

vi.mock('../../../../src/i18n', () => ({
    default: {
        t: (key: string) => key,
    },
}));

import {
    dataFormulatorSlice,
    fetchAvailableModels,
    fetchCodeExpl,
    fetchFieldSemanticType,
    fetchGlobalModelList,
} from '../../../../src/app/dfSlice';
import { ApiRequestError } from '../../../../src/app/apiClient';

describe('agent metadata thunks', () => {
    const model = { id: 'model-1', endpoint: 'http://example.test', model: 'gpt-test' };
    const sourceTable = {
        kind: 'table',
        id: 'source',
        displayId: 'source',
        names: ['value'],
        metadata: {},
        rows: [{ value: 1 }],
    } as any;

    const makeState = () => ({
        ...dataFormulatorSlice.getInitialState(),
        selectedModelId: model.id,
        globalModels: [model],
        inputTables: [{
            kind: 'input-table',
            id: sourceTable.id,
            displayId: sourceTable.displayId,
            source: { kind: 'workspace', tableId: sourceTable.id },
            snapshot: { columns: [{ name: 'value', type: 'integer', levels: [] }], rowCount: 1, capturedAt: 1 },
            description: '',
            addedAt: 1,
        }],
    });

    let setTimeoutSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        mocks.apiRequest.mockResolvedValue({ data: { result: [] } });
        setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    });

    afterEach(() => {
        mocks.apiRequest.mockReset();
        setTimeoutSpy.mockRestore();
    });

    it('does not add a frontend timeout to semantic type requests', async () => {
        await fetchFieldSemanticType(sourceTable)(vi.fn(), makeState, undefined);

        const [, options] = mocks.apiRequest.mock.calls[0];
        expect(options.signal).toBeUndefined();
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    it('retries semantic type inference once for transient model errors', async () => {
        mocks.apiRequest
            .mockRejectedValueOnce(new ApiRequestError({
                code: 'LLM_SERVICE_ERROR',
                message: 'Temporary model service failure',
                retry: true,
            }, 200))
            .mockResolvedValueOnce({ data: { result: [{ fields: {} }] } });

        const action = await fetchFieldSemanticType(sourceTable)(vi.fn(), makeState, undefined);

        expect(mocks.apiRequest).toHaveBeenCalledTimes(2);
        expect(action.type).toBe(fetchFieldSemanticType.fulfilled.type);
    });

    it('does not retry non-retryable semantic type errors', async () => {
        mocks.apiRequest.mockRejectedValueOnce(new ApiRequestError({
            code: 'LLM_AUTH_FAILED',
            message: 'Authentication failed',
            retry: false,
        }, 200));

        const action = await fetchFieldSemanticType(sourceTable)(vi.fn(), makeState, undefined);

        expect(mocks.apiRequest).toHaveBeenCalledTimes(1);
        expect(action.type).toBe(fetchFieldSemanticType.rejected.type);
    });

    it('does not add a frontend timeout to code explanation requests', async () => {
        const derivedTable = {
            ...sourceTable,
            id: 'derived',
            derive: {
                source: ['source'],
                code: 'df = source.copy()',
                outputVariable: 'df',
                dialog: [],
                trigger: {},
            },
        } as any;

        await fetchCodeExpl(derivedTable)(vi.fn(), makeState, undefined);

        const [, options] = mocks.apiRequest.mock.calls[0];
        expect(options.signal).toBeUndefined();
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    const { reducer } = dataFormulatorSlice;
    const connected = [{ ...model, status: 'connected' }];
    const startRefresh = (id: string) => reducer(makeState(), fetchGlobalModelList.pending(id, undefined));

    it('clears stale selections throughout a refresh and on unavailable or removed slots', () => {
        const pending = startRefresh('current');
        expect(pending.selectedModelId).toBeUndefined();
        expect(pending.globalModels).toEqual([]);
        for (const payload of [[], [{ ...model, status: 'unavailable' }]]) {
            const next = reducer(pending, fetchGlobalModelList.fulfilled(payload, 'current', undefined));
            expect(next.selectedModelId).toBeUndefined();
            expect(next.globalModels).toEqual([]);
        }
    });

    it('ignores late successes and failures without losing tables or drafts', () => {
        const queued = reducer(startRefresh('previous'), dataFormulatorSlice.actions.queueAnalystTask({
            text: 'hello', images: [], attachments: ['sheet.csv'],
        }));
        const pending = reducer(queued, fetchGlobalModelList.pending('latest', undefined));
        const current = reducer(pending, fetchGlobalModelList.fulfilled(connected, 'latest', undefined));
        expect(current.selectedModelId).toBe(model.id);
        expect(current.analystChatPending).toEqual(queued.analystChatPending);
        expect(current.inputTables).toEqual(queued.inputTables);
        expect(reducer(current, fetchGlobalModelList.fulfilled([], 'previous', undefined))).toBe(current);
        expect(reducer(current, fetchGlobalModelList.rejected(new Error('late'), 'previous', undefined))).toBe(current);
    });

    it('warns only on current non-abort model list errors', () => {
        const pending = startRefresh('current');
        const state = reducer(pending, fetchGlobalModelList.rejected(new Error('boom'), 'current', undefined));
        expect(state.messages.at(-1)?.value).toBe('messages.globalModelListFailed');
        expect(state.globalModels).toEqual([]);
        const cancelled = reducer(pending, fetchGlobalModelList.rejected({ name: 'AbortError' }, 'current', undefined));
        expect(cancelled.messages).toHaveLength(0);
    });

    it('clears testing model status when connectivity check fails', () => {
        const initial = {
            ...dataFormulatorSlice.getInitialState(),
            testedModels: [{ id: 'global-1', status: 'testing' as const, message: 'checking' }],
        };

        const state = dataFormulatorSlice.reducer(
            initial,
            { type: fetchAvailableModels.rejected.type, error: { name: 'Error', message: 'boom' } },
        );

        expect(state.testedModels[0]).toEqual({ id: 'global-1', status: 'unknown', message: '' });
        expect(state.messages.at(-1)?.value).toBe('messages.availableModelsFailed');
    });

    it('ignores aborted connectivity checks', () => {
        const initial = {
            ...dataFormulatorSlice.getInitialState(),
            testedModels: [{ id: 'global-1', status: 'testing' as const, message: 'checking' }],
        };

        const state = dataFormulatorSlice.reducer(
            initial,
            { type: fetchAvailableModels.rejected.type, error: { name: 'AbortError' } },
        );

        expect(state.testedModels[0].status).toBe('testing');
        expect(state.messages).toHaveLength(0);
    });
});
