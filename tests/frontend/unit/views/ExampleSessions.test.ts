import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { exampleSessions, fetchExampleSessions } from '../../../../src/views/ExampleSessions';

afterEach(() => vi.unstubAllGlobals());

it('resolves the demo catalog, previews and ZIPs beside the packaged renderer', async () => {
    const entry = pathToFileURL(resolve('public/index.html'));
    const catalog = new URL('demos/demos.yaml', entry);
    const fetchAsset = vi.fn(async (url: string) =>
        new Response(readFileSync(new URL(url, entry), 'utf8')));
    vi.stubGlobal('fetch', fetchAsset);

    const sessions = await fetchExampleSessions();
    expect(new URL(fetchAsset.mock.calls[0][0], entry).href).toBe(catalog.href);
    expect(sessions.length).toBeGreaterThan(0);
    for (const session of [...exampleSessions, ...sessions]) {
        for (const path of [session.workspace, session.previewImage]) {
            expect(existsSync(new URL(path, entry)), path).toBe(true);
            expect(new URL(path, 'https://example.org/').pathname).toMatch(/^\/demos\//);
        }
    }
});
