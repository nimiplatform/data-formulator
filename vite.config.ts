import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';

const appRoot = import.meta.dirname;
const manifest = parse(readFileSync(new URL('./nimi.app.yaml', import.meta.url), 'utf8'));

const desktopBootstrap = {
  appId: manifest.app_id,
  slug: manifest.public_slug,
  displayName: manifest.locales?.en?.display_name ?? 'Data Formulator',
  description: manifest.locales?.en?.summary ?? '',
  surfaceTone: manifest.surface_tone ?? 'light',
  accessMode: manifest.access_mode === 'guest-preview' ? 'guest-preview' : 'auth-required',
  carrier: 'native',
  aiSlots: (manifest.ai_slots ?? []).map((slot: Record<string, unknown>) => ({
    slotId: slot.slot_id,
    capabilityContract: slot.capability_contract,
    ...(slot.label !== undefined ? { label: slot.label } : {}),
    ...(slot.description !== undefined ? { description: slot.description } : {}),
    ...(slot.required !== undefined ? { required: slot.required } : {}),
    ...(slot.local_only !== undefined ? { localOnly: slot.local_only } : {}),
  })),
};

export function rendererConfig(
  carrier: 'desktop' | 'web',
  nimiPluginOptions?: Parameters<typeof nimiAppVitePlugin>[0],
) {
  const outDir = path.resolve(appRoot, carrier === 'desktop' ? 'dist' : 'dist-web');
  return defineConfig({
    base: carrier === 'desktop' ? './' : undefined,
    cacheDir: path.resolve(appRoot, 'node_modules', carrier === 'desktop' ? '.vite' : '.vite-data-formulator-web'),
    define: {
      __DATA_FORMULATOR_WEB__: carrier === 'web' ? 'true' : 'false',
      __DATA_FORMULATOR_DESKTOP_BOOTSTRAP__: JSON.stringify(desktopBootstrap),
    },
    plugins: [
      nimiAppVitePlugin({
        root: appRoot,
        ...nimiPluginOptions,
      }),
      react(),
      tailwind(),
      ...(carrier === 'web'
        ? [{
            name: 'data-formulator-web-entry',
            transformIndexHtml: {
              order: 'pre' as const,
              handler: (html: string) => html.replace('/src/index.tsx', '/src/main.web.tsx'),
            },
          }]
        : []),
    ],
    resolve: {
      alias: { '@': path.resolve(appRoot, 'src') },
      dedupe: ['react', 'react-dom', 'vega', 'vega-lite', 'echarts', 'chart.js'],
    },
    server: {
      watch: {
        ignored: ['**/.nimi/**', '**/.venv/**', '**/dist-electron*/**', '**/dist-web/**'],
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
    },
  });
}

export default rendererConfig('desktop');
