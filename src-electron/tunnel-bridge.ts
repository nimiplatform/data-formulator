import { randomUUID } from 'node:crypto';
import http, { type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  REMOTE_TUNNEL_STREAM_KIND,
  matchTunnelRoute,
  type RemoteTunnelRouteRule,
} from '@nimiplatform/kit/shell/electron/main';

export type ManifestTunnelRouteEntry = Readonly<{
  path: string;
  methods: readonly string[];
  kind: 'http';
}>;

/**
 * Canonical pc-app-tunnel route allowlist for Data Formulator.
 * Must stay 1:1 with `remote_access.routes` in `nimi.app.yaml`.
 */
export const DATA_FORMULATOR_MANIFEST_TUNNEL_ROUTES: readonly ManifestTunnelRouteEntry[] = Object.freeze([
  { path: '/api/app-config', methods: ['GET'], kind: 'http' },
  { path: '/api/auth/info', methods: ['GET'], kind: 'http' },
  { path: '/api/tables/open-workspace', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/list-tables', methods: ['GET'], kind: 'http' },
  { path: '/api/tables/sample-table', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/get-table', methods: ['GET'], kind: 'http' },
  { path: '/api/tables/create-table', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/parse-file', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/sync-table-data', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/delete-table', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/upload-db-file', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/download-db-file', methods: ['GET'], kind: 'http' },
  { path: '/api/tables/export-table-csv', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/reset-db-file', methods: ['POST'], kind: 'http' },
  { path: '/api/tables/analyze', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/save', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/list', methods: ['GET'], kind: 'http' },
  { path: '/api/sessions/load', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/delete', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/create', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/rename', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/update-meta', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/export', methods: ['POST'], kind: 'http' },
  { path: '/api/sessions/import', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/limits', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/memory/read', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/memory/append', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/memory/rewrite', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/list', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/read', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/write', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/delete', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/search', methods: ['POST'], kind: 'http' },
  { path: '/api/knowledge/distill-workflow', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/data-operation-preview', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/list-global-models', methods: ['GET', 'POST'], kind: 'http' },
  { path: '/api/agent/check-available-models', methods: ['GET', 'POST'], kind: 'http' },
  { path: '/api/agent/process-data-on-load', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/sort-data', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/derive-starter-questions', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/analyst-streaming', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/code-expl', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/refresh-derived-data', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/workspace-name', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/nl-to-filter', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/classify-chart-intent', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/chart-restyle', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/workspace/scratch/upload', methods: ['POST'], kind: 'http' },
  { path: '/api/agent/data-loading-chat', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors', methods: ['GET'], kind: 'http' },
  { path: '/api/data-loaders', methods: ['GET'], kind: 'http' },
  { path: '/api/connectors/get-status', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/get-catalog', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/get-catalog-tree', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/get-catalog-progress', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/get-cached-catalog-tree', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/search-catalog', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/preview-data', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/import-data', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/refresh-data', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/column-values', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/import-group', methods: ['POST'], kind: 'http' },
  { path: '/api/connectors/sync-catalog-metadata', methods: ['POST'], kind: 'http' },
]);

export const DATA_FORMULATOR_TUNNEL_ROUTES: readonly RemoteTunnelRouteRule[] = Object.freeze(
  DATA_FORMULATOR_MANIFEST_TUNNEL_ROUTES.map((entry) => Object.freeze({
    path: entry.path,
    methods: Object.freeze([...entry.methods]),
    websocket: false,
  })),
);

export type TunnelAuthForwarder = Readonly<{
  baseUrl: string;
  close: () => Promise<void>;
}>;

const REJECTED_BROWSER_HEADERS = new Set(['origin', 'referer', 'cookie', 'authorization']);

function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  return remoteAddress === '127.0.0.1' || remoteAddress === '::ffff:127.0.0.1';
}

function hasForbiddenBrowserHeader(headers: IncomingHttpHeaders): boolean {
  for (const key of Object.keys(headers)) {
    const lower = key.toLowerCase();
    if (REJECTED_BROWSER_HEADERS.has(lower) || lower.startsWith('sec-fetch-')) {
      return true;
    }
  }
  return false;
}

function buildForwardedHeaders(
  incoming: IncomingHttpHeaders,
  targetHost: string,
  token: string,
  requestId: string,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [rawKey, value] of Object.entries(incoming)) {
    if (value === undefined) continue;
    const key = rawKey.toLowerCase();
    if (
      key === 'x-df-process'
      || key === 'x-df-request'
      || key === 'x-identity-id'
      || key === 'host'
      || key === 'connection'
      || key === 'upgrade'
      || key === 'keep-alive'
      || REJECTED_BROWSER_HEADERS.has(key)
    ) {
      continue;
    }
    out[key] = value;
  }
  out.host = targetHost;
  out['x-df-process'] = token;
  out['x-df-request'] = requestId;
  return out;
}

/**
 * Localhost-only reverse proxy used exclusively as the `baseUrl` target of Kit's
 * `startLocalAppTunnel()`. Enforces the exact route allowlist and injects the private
 * per-session `X-DF-Process` and `X-DF-Request` headers for the Python Flask worker.
 */
export async function createTunnelAuthForwarder(options: {
  readonly targetOrigin: string;
  readonly token: string;
  readonly routes?: readonly RemoteTunnelRouteRule[];
  readonly onCancelTask?: (taskId: string) => void;
}): Promise<TunnelAuthForwarder> {
  const target = new URL(options.targetOrigin);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || !target.port) {
    throw new Error('Tunnel auth forwarder targetOrigin must be http://127.0.0.1:<port>');
  }
  const routes = options.routes ?? DATA_FORMULATOR_TUNNEL_ROUTES;
  const targetPort = Number(target.port);
  const targetHost = target.host;
  let boundHost = '';
  let closed = false;

  const isAuthorizedTunnelRequest = (req: IncomingMessage): boolean => {
    if (closed) return false;
    if (!isLoopbackAddress(req.socket.remoteAddress)) return false;
    if (!boundHost || req.headers.host !== boundHost) return false;
    if (hasForbiddenBrowserHeader(req.headers)) return false;
    const method = (req.method ?? 'GET').toUpperCase();
    const pathAndQuery = req.url ?? '';
    return matchTunnelRoute(routes, REMOTE_TUNNEL_STREAM_KIND.HTTP, method, pathAndQuery);
  };

  const server: Server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!isAuthorizedTunnelRequest(req)) {
      res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: 'Route forbidden by Nimi tunnel allowlist.' }));
      return;
    }

    const requestId = randomUUID();
    const cancelTask = () => {
      options.onCancelTask?.(requestId);
    };

    const upstreamReq = http.request(
      {
        hostname: '127.0.0.1',
        port: targetPort,
        method: req.method,
        path: req.url,
        headers: buildForwardedHeaders(req.headers, targetHost, options.token, requestId),
      },
      (upstreamRes) => {
        if (res.destroyed) {
          upstreamRes.destroy();
          return;
        }
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );

    upstreamReq.on('error', () => {
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ error: 'Local Data Formulator backend unavailable.' }));
      } else if (!res.destroyed) {
        res.destroy();
      }
    });
    req.on('aborted', () => {
      cancelTask();
      upstreamReq.destroy();
    });
    res.on('close', () => {
      if (!res.writableFinished) {
        cancelTask();
        upstreamReq.destroy();
      }
    });
    req.pipe(upstreamReq);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      const addr = server.address() as AddressInfo | null;
      if (!addr || addr.port < 1) {
        reject(new Error('Failed to bind tunnel auth forwarder'));
        return;
      }
      boundHost = `127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  return Object.freeze({
    baseUrl: `http://${boundHost}`,
    close: async () => {
      if (closed) return;
      closed = true;
      try {
        server.closeAllConnections();
      } catch {
        // ignore if already closed
      }
      await new Promise<void>((resolve) => {
        try {
          server.close(() => resolve());
        } catch {
          resolve();
        }
      });
    },
  });
}
