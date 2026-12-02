import { describe, expect, it } from 'vitest';
import { dataFormulatorReducer, dfActions } from '../../../../src/app/dfSlice';

describe('editing a completed report', () => {
  it('keeps edited content readable when a workspace is reopened', () => {
    const initial = dataFormulatorReducer(undefined, { type: 'init' });
    const state = dataFormulatorReducer({
      ...initial,
      generatedReports: [{ id: 'sales', content: '上海 35', status: 'completed', selectedChartIds: [], createdAt: 1, updatedAt: 1 }],
    }, dfActions.updateGeneratedReportContent({ id: 'sales', content: '<p>已核对：50</p>' }));
    expect(state.generatedReports[0]).toMatchObject({ status: 'completed', content: '<p>已核对：50</p>' });
    expect(state.generatedReports[0].generatingPhase).toBeUndefined();
  });
});
