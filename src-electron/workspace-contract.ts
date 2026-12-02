// Adapted from Open Notebook. See public/licenses/open-notebook.txt.
/** Public Notebook business vocabulary. No arbitrary URL, header, or Nimi method input. */
export const FORMULATOR_INTEGRATION_ID = 'io.github.nimiplatform.data-formulator.workspace.v1';
export const CHUNK_BYTES = 128 * 1024;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const FORMULATOR_ROUTES = [
  { name: 'data.workspace.config', method: 'GET', path: '/app-config' },
  { name: 'data.workspace.identity', method: 'GET', path: '/auth/info' },
  { name: 'data.tables.open_workspace', method: 'POST', path: '/tables/open-workspace' },
  { name: 'data.tables.list_tables', method: 'GET', path: '/tables/list-tables' },
  { name: 'data.tables.sample_table', method: 'POST', path: '/tables/sample-table' },
  { name: 'data.tables.get_table', method: 'GET', path: '/tables/get-table' },
  { name: 'data.tables.create_table', method: 'POST', path: '/tables/create-table' },
  { name: 'data.tables.parse_file', method: 'POST', path: '/tables/parse-file' },
  { name: 'data.tables.sync_table_data', method: 'POST', path: '/tables/sync-table-data' },
  { name: 'data.tables.delete_table', method: 'POST', path: '/tables/delete-table' },
  { name: 'data.tables.upload_db_file', method: 'POST', path: '/tables/upload-db-file' },
  { name: 'data.tables.download_db_file', method: 'GET', path: '/tables/download-db-file' },
  { name: 'data.tables.export_table_csv', method: 'POST', path: '/tables/export-table-csv' },
  { name: 'data.tables.reset_db_file', method: 'POST', path: '/tables/reset-db-file' },
  { name: 'data.tables.analyze', method: 'POST', path: '/tables/analyze' },
  { name: 'data.sessions.save', method: 'POST', path: '/sessions/save' },
  { name: 'data.sessions.list', method: 'GET', path: '/sessions/list' },
  { name: 'data.sessions.load', method: 'POST', path: '/sessions/load' },
  { name: 'data.sessions.delete', method: 'POST', path: '/sessions/delete' },
  { name: 'data.sessions.create', method: 'POST', path: '/sessions/create' },
  { name: 'data.sessions.rename', method: 'POST', path: '/sessions/rename' },
  { name: 'data.sessions.update_meta', method: 'POST', path: '/sessions/update-meta' },
  { name: 'data.sessions.export', method: 'POST', path: '/sessions/export' },
  { name: 'data.sessions.import', method: 'POST', path: '/sessions/import' },
  { name: 'data.knowledge.limits', method: 'POST', path: '/knowledge/limits' },
  { name: 'data.knowledge.memory.read', method: 'POST', path: '/knowledge/memory/read' },
  { name: 'data.knowledge.memory.append', method: 'POST', path: '/knowledge/memory/append' },
  { name: 'data.knowledge.memory.rewrite', method: 'POST', path: '/knowledge/memory/rewrite' },
  { name: 'data.knowledge.list', method: 'POST', path: '/knowledge/list' },
  { name: 'data.knowledge.read', method: 'POST', path: '/knowledge/read' },
  { name: 'data.knowledge.write', method: 'POST', path: '/knowledge/write' },
  { name: 'data.knowledge.delete', method: 'POST', path: '/knowledge/delete' },
  { name: 'data.knowledge.search', method: 'POST', path: '/knowledge/search' },
  { name: 'data.knowledge.distill_workflow', method: 'POST', path: '/knowledge/distill-workflow' },
  { name: 'data.analysis.data_operation_preview', method: 'POST', path: '/agent/data-operation-preview' },
  { name: 'data.analysis.list_global_models_get', method: 'GET', path: '/agent/list-global-models' },
  { name: 'data.analysis.list_global_models', method: 'POST', path: '/agent/list-global-models' },
  { name: 'data.analysis.check_available_models_get', method: 'GET', path: '/agent/check-available-models' },
  { name: 'data.analysis.check_available_models', method: 'POST', path: '/agent/check-available-models' },
  { name: 'data.analysis.process_data_on_load', method: 'POST', path: '/agent/process-data-on-load' },
  { name: 'data.analysis.sort_data', method: 'POST', path: '/agent/sort-data' },
  { name: 'data.analysis.derive_starter_questions', method: 'POST', path: '/agent/derive-starter-questions' },
  { name: 'data.analysis.analyst_streaming', method: 'POST', path: '/agent/analyst-streaming' },
  { name: 'data.analysis.code_expl', method: 'POST', path: '/agent/code-expl' },
  { name: 'data.analysis.refresh_derived_data', method: 'POST', path: '/agent/refresh-derived-data' },
  { name: 'data.analysis.workspace_name', method: 'POST', path: '/agent/workspace-name' },
  { name: 'data.analysis.nl_to_filter', method: 'POST', path: '/agent/nl-to-filter' },
  { name: 'data.analysis.classify_chart_intent', method: 'POST', path: '/agent/classify-chart-intent' },
  { name: 'data.analysis.chart_restyle', method: 'POST', path: '/agent/chart-restyle' },
  { name: 'data.analysis.workspace.scratch.upload', method: 'POST', path: '/agent/workspace/scratch/upload' },
  { name: 'data.analysis.data_loading_chat', method: 'POST', path: '/agent/data-loading-chat' },
  { name: 'data.connectors.list', method: 'GET', path: '/connectors' },
  { name: 'data.connectors.types', method: 'GET', path: '/data-loaders' },
  { name: 'data.connectors.get_status', method: 'POST', path: '/connectors/get-status' },
  { name: 'data.connectors.get_catalog', method: 'POST', path: '/connectors/get-catalog' },
  { name: 'data.connectors.get_catalog_tree', method: 'POST', path: '/connectors/get-catalog-tree' },
  { name: 'data.connectors.get_catalog_progress', method: 'POST', path: '/connectors/get-catalog-progress' },
  { name: 'data.connectors.get_cached_catalog_tree', method: 'POST', path: '/connectors/get-cached-catalog-tree' },
  { name: 'data.connectors.search_catalog', method: 'POST', path: '/connectors/search-catalog' },
  { name: 'data.connectors.preview_data', method: 'POST', path: '/connectors/preview-data' },
  { name: 'data.connectors.import_data', method: 'POST', path: '/connectors/import-data' },
  { name: 'data.connectors.refresh_data', method: 'POST', path: '/connectors/refresh-data' },
  { name: 'data.connectors.column_values', method: 'POST', path: '/connectors/column-values' },
  { name: 'data.connectors.import_group', method: 'POST', path: '/connectors/import-group' },
  { name: 'data.connectors.sync_catalog_metadata', method: 'POST', path: '/connectors/sync-catalog-metadata' },
] as const;
export const TRANSFER_OPERATIONS = ['data.upload.begin', 'data.upload.append', 'data.transfer.read', 'data.transfer.close'] as const;
export type WorkspaceRequest = { workspaceId?: string; language?: string; params?: Record<string, string>; query?: Record<string, string>; body?: unknown; bodyUploadId?: string; form?: Array<{ name: string; value?: string; uploadId?: string; textUploadId?: string }> };
export function findWorkspaceRoute(method: string, pathname: string) {
  for (const route of FORMULATOR_ROUTES) {
    if (route.method !== method.toUpperCase()) continue;
    const names = [...route.path.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
    const match = new RegExp('^' + route.path.replace(/\{\w+\}/g, '([^/]+)') + '$').exec(pathname);
    if (match) return { route, params: Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(match[i + 1])])) };
  }
  throw new Error('FORMULATOR_OPERATION_UNAVAILABLE');
}
