/// <reference types="vitest/config" />
import { defineConfig, Plugin } from 'vite';
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Runtime data (baked, static) is fetched from `${BASE_URL}data/...`. In dev it is served from the
// project root; for the production build the needed files are copied into dist/data.
const RUNTIME_DATA = ['sites.geojson', 'context/buildings.geojson', 'context/roads.geojson', 'context/zone.geojson', 'context/manifest.json'];
function copyRuntimeData(): Plugin {
  let outDir = 'dist';
  return {
    name: 'copy-runtime-data',
    apply: 'build',
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      for (const f of RUNTIME_DATA) { const dst = resolve(outDir, 'data', f); mkdirSync(resolve(dst, '..'), { recursive: true }); cpSync(resolve('data', f), dst); }
    },
  };
}

// Landing: http://localhost:5173/ · app: /app.html · trial evidence page: http://localhost:5173/trials/t1.html
// GitHub Pages serves under /<repo>/: build with VITE_BASE=/<repo>/
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  build: { target: 'es2022', rollupOptions: { input: { landing: 'index.html', app: 'app.html', t1: 'trials/t1.html' } } },
  // maplibre-gl 6 loads its worker via new URL('./maplibre-gl-worker.mjs', import.meta.url).
  // Vite's dep pre-bundling moves maplibre into node_modules/.vite/deps/ without the worker file,
  // so the worker 504s and the map never fires 'load' (blank canvas). Serve it unbundled.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  plugins: [copyRuntimeData()],
  // Test files run one at a time: several tests assert timing budgets (e.g. T2 < 5 ms), which
  // fail spuriously when the heavy envelope/concept tests run on the other cores in parallel.
  test: { fileParallelism: false },
});
