import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  define: { __DATA_FORMULATOR_WEB__: 'false' },
  plugins: [react(), tailwind()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
    dedupe: ['react', 'react-dom', 'vega', 'vega-lite', 'echarts', 'chart.js'],
  },
  server: { watch: { ignored: ['**/.nimi/**', '**/.venv/**', '**/dist-electron*/**', '**/dist-web/**'] } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
});
