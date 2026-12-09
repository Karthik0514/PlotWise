// maplibre-gl 6 locates its worker with new URL(`./${name}`, import.meta.url) — a dynamic name the
// production bundler cannot trace, so the built site would 404 the worker and show a blank map.
// Import the worker as an emitted asset and point maplibre at it (production builds only; the dev
// server serves maplibre unbundled, see vite.config.ts).
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
if (import.meta.env.PROD) maplibregl.setWorkerUrl(workerUrl);
