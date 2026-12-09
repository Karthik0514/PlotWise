// T1 trial page: real map, editable plot, live geodesic area + frontage + measured-input rules.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/app/maplibre-worker';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { analyseSite, prepareContext, toPermitInput, PreparedContext, RoadFeature, StationFeature, SiteAnalysis } from '../src/engine/site';
import { LonLat, utmToLonLat } from '../src/engine/geo';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
import { computeEnvelope, allowedHeightAt, EnvelopeResult, GapMode } from '../src/engine/envelope';
import { envelopeSlabs } from '../src/engine/envelope-geo';
import { envelopeRoadsFor } from '../src/engine/site';
import { Vec2 } from '../src/engine/geom';

type Feat = { type: 'Feature'; properties: Record<string, any>; geometry: any };

// What T3 assumed before measurement (docs/TRIALS.md, T3 worked examples)
const T3_ASSUMED: Record<string, { area: number; road: string; row: number; frontage: string; station: number }> = {
  A: { area: 9043, road: 'Rama IV', row: 30, frontage: 'not measured (20 / 40 m hypotheticals)', station: 820 },
  B: { area: 15672, road: 'Ratchadaphisek', row: 40, frontage: 'not measured (60 m hypothetical)', station: 180 },
};

// OpenFreeMap serves only Noto Sans glyphs; MapLibre's default font stack 404s.
const LABEL_FONT = ['Noto Sans Regular'];

const fmt = (x: number, d = 1) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const fc: { features: Feat[] } = await (await fetch(`${import.meta.env.BASE_URL}data/sites.geojson`)).json();
const sites = Object.fromEntries(fc.features.filter((f) => f.properties.kind === 'site').map((f) => [f.properties.siteId, f]));
const ctx: PreparedContext = prepareContext(
  fc.features.filter((f) => f.properties.kind.endsWith('road')) as RoadFeature[],
  fc.features.filter((f) => f.properties.kind === 'station') as StationFeature[],
);

// ROW bands: each BMA centreline segment offset ±ROW/2 (UTM) → lon/lat quads
function rowBands(): Feat[] {
  const out: Feat[] = [];
  for (const r of ctx.bma) {
    if (r.rowWidth == null) continue;
    const h = r.rowWidth / 2;
    for (const l of r.lines) for (let i = 0; i + 1 < l.length; i++) {
      const [a, b] = [l[i], l[i + 1]];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!L) continue;
      const nx = (-(b[1] - a[1]) / L) * h, ny = ((b[0] - a[0]) / L) * h;
      const q: Vec2[] = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
      const ll = q.map(utmToLonLat);
      out.push({ type: 'Feature', properties: { name: r.name, w: r.rowWidth }, geometry: { type: 'Polygon', coordinates: [[...ll, ll[0]]] } });
    }
  }
  return out;
}

const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [100.5615, 13.7185],
  zoom: 16,
  attributionControl: { compact: true, customAttribution: 'Roads: BMA ROAD_BMA (ROW widths) · OSM © contributors (ODbL)' },
});
map.addControl(new maplibregl.NavigationControl(), 'top-left');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
await new Promise<void>((res) => map.on('load', () => res()));

map.addSource('row', { type: 'geojson', data: { type: 'FeatureCollection', features: rowBands() } as any });
map.addLayer({ id: 'row-fill', type: 'fill', source: 'row', paint: { 'fill-color': '#f2b133', 'fill-opacity': 0.35 } });
map.addSource('bma', { type: 'geojson', data: { type: 'FeatureCollection', features: fc.features.filter((f) => f.properties.kind === 'bma-road') } as any });
map.addLayer({ id: 'bma-line', type: 'line', source: 'bma', paint: { 'line-color': '#c28400', 'line-width': 1, 'line-dasharray': [3, 2] } });
map.addLayer({ id: 'bma-label', type: 'symbol', source: 'bma', layout: { 'text-font': LABEL_FONT, 'symbol-placement': 'line', 'text-field': ['concat', ['get', 'name'], '  ROW ', ['to-string', ['get', 'rowWidth']], ' m'], 'text-size': 11 }, paint: { 'text-color': '#7a5300', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('stations', { type: 'geojson', data: { type: 'FeatureCollection', features: fc.features.filter((f) => f.properties.kind === 'station') } as any });
map.addLayer({ id: 'stn', type: 'circle', source: 'stations', paint: { 'circle-radius': 6, 'circle-color': '#b42318', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
map.addLayer({ id: 'stn-label', type: 'symbol', source: 'stations', layout: { 'text-font': LABEL_FONT, 'text-field': ['concat', 'MRT ', ['coalesce', ['get', 'nameEn'], ['get', 'name']], '\n(station point, not platform)'], 'text-size': 11, 'text-offset': [0, 1.6] }, paint: { 'text-color': '#b42318', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('frontage', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
map.addLayer({ id: 'frontage', type: 'line', source: 'frontage', paint: { 'line-color': '#1f7a4d', 'line-width': 6 } });
map.addSource('gap', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
map.addLayer({ id: 'gap', type: 'line', source: 'gap', paint: { 'line-color': '#b42318', 'line-width': 2, 'line-dasharray': [2, 2] } });

// ---- T5: baked surroundings (static files; no runtime calls to OSM/BMA) ----
const t5t0 = performance.now();
const [ctxBuildings, ctxRoads] = await Promise.all(['buildings', 'roads'].map(async (k) => (await fetch(`${import.meta.env.BASE_URL}data/context/${k}.geojson`)).json()));
const t5LoadMs = performance.now() - t5t0;
(window as any).__t5 = { buildings: ctxBuildings.features.length, roads: ctxRoads.features.length, loadMs: t5LoadMs };
map.addSource('ctx-buildings', { type: 'geojson', data: ctxBuildings });
map.addLayer({
  id: 'ctx-buildings-3d', type: 'fill-extrusion', source: 'ctx-buildings',
  layout: { visibility: 'none' },
  paint: {
    'fill-extrusion-color': ['case', ['get', 'onMainPlot'], '#2f5bea', ['==', ['get', 'heightSource'], 'estimated'], '#c9ced8', '#5b6b86'],
    'fill-extrusion-height': ['get', 'height'],
    'fill-extrusion-opacity': 0.85,
  },
});
let show3d = false;
function toggle3d(on = !show3d) {
  show3d = on;
  map.setLayoutProperty('ctx-buildings-3d', 'visibility', on ? 'visible' : 'none');
  // hide the basemap's own extrusions so only our baked, source-labelled heights are shown
  for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion' && l.id !== 'ctx-buildings-3d') map.setLayoutProperty(l.id, 'visibility', on ? 'none' : 'visible');
  map.easeTo({ pitch: on ? 55 : 0, bearing: on ? -20 : 0, duration: 700 });
  document.getElementById('b3d')!.classList.toggle('on', on);
  document.getElementById('lg3d')!.style.display = on ? 'inline-flex' : 'none';
}
map.on('click', 'ctx-buildings-3d', (e) => {
  const p = e.features?.[0]?.properties as any;
  if (!p) return;
  new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<b>${esc(p.name ?? 'Building')}</b><br>${p.osm} · ${esc(String(p.building))}<br>height ${p.height} m — <i>${p.heightSource === 'estimated' ? 'ESTIMATED (no height data; 2 storeys × 3.2 m)' : p.heightSource === 'tag:height' ? 'OSM height tag' : `OSM building:levels ${p.levels} × 3.2 m`}</i>`).addTo(map);
});

// ---- T4: permitted envelope (stacked floor plates; same polygons as the numbers) ----
map.addSource('envelope', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
map.addLayer({
  id: 'envelope-3d', type: 'fill-extrusion', source: 'envelope', layout: { visibility: 'none' },
  paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'top'], 0, '#f08c00', 120, '#e8590c', 260, '#c92a2a'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.55 },
});
let showEnv = false;
let gapMode: GapMode = 'assume-zero';
let envTimer: number | undefined;
let lastEnv: EnvelopeResult | null = null;
function scheduleEnvelope(delay = 300) {
  if (!showEnv) return;
  clearTimeout(envTimer);
  document.getElementById('env')!.innerHTML = '<h2>Permitted envelope (T4)</h2><p class="sub">Recomputing…</p>';
  envTimer = window.setTimeout(runEnvelope, delay);
}
function runEnvelope() {
  const ring = currentRing();
  const box = document.getElementById('env')!;
  if (!ring || ring.length < 4) { box.innerHTML = ''; return; }
  const a = analyseSite(ring, ctx);
  let permit = null as ReturnType<typeof permittedGfa> | null;
  try { permit = permittedGfa(toPermitInput(a, 'condo')); } catch { /* no road with width */ }
  const cap = permit?.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads: envelopeRoadsFor(a, ctx), heightCap: cap, gapMode });
  lastEnv = env;
  const slabs = envelopeSlabs(env);
  (map.getSource('envelope') as maplibregl.GeoJSONSource).setData(slabs as any);
  const os = permit ? requiredOpenSpace({ gfa: Math.min(permit.permitted, env.capacity), siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true }) : null;
  const side = a.frontage.sides[0];
  let frontH = '';
  if (side) { const e = side.edges[0], r = a.plot.utmRing, p = r[e], q = r[(e + 1) % r.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); frontH = `${fmt(allowedHeightAt([(p[0] + q[0]) / 2 - ((q[1] - p[1]) / L) * 6, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / L) * 6], env.farEdges))} m`; }
  const achievable = permit ? Math.min(env.capacity, permit.permitted) : env.capacity;
  (window as any).__t4 = { floors: env.floors.length, maxTop: env.maxTop, capacity: env.capacity, slabFeatures: slabs.features.length, ms: env.ms, verified: env.verified, stoppedBy: env.stoppedBy, gapMode };
  box.innerHTML = `
    <h2>Permitted envelope (T4)</h2>
    <div class="flag ${env.verified ? 'ok' : 'bad'}">${env.verified ? 'Every plate vertex verified against setbacks and the road-height plane.' : 'VERIFICATION FAILED — do not rely on this envelope.'}</div>
    <table>
      <tr><td>Floors × ${env.floorHeight} m · max top</td><td class="n"><b>${env.floors.length}</b> · <b>${fmt(env.maxTop)} m</b></td></tr>
      <tr><td>Stopped by</td><td class="n">${{ 'road-plane': 'road-height plane (H1)', 'height-cap': `height cap ${cap ? (cap.inclusive ? '≤' : '<') + ' ' + cap.value + ' m (' + cap.ruleId + ')' : ''}`, 'empty-footprint': 'setbacks leave no footprint', 'max-height': 'safety limit' }[env.stoppedBy]}</td></tr>
      ${frontH ? `<tr><td>Allowed height 6 m behind mid-frontage</td><td class="n">${frontH}</td></tr>` : ''}
      <tr><td>S1 footprint (6 m all edges)</td><td class="n">${fmt(env.footprint.area, 0)} m²</td></tr>
      <tr><td>Envelope capacity (Σ plates)</td><td class="n">${fmt(env.capacity, 0)} m²</td></tr>
      ${permit ? `<tr><td>Permitted floor area (T3)</td><td class="n">${permit.permittedInclusive ? '≤' : '<'} ${fmt(permit.permitted, 0)} m² (${permit.binding.join(', ')})</td></tr>
      <tr><td><b>Achievable</b> = min(capacity, permitted)</td><td class="n"><b>${fmt(achievable, 0)} m²</b> · ${env.capacity > permit.permitted ? 'floor-area rule binds' : 'geometry binds'}</td></tr>` : ''}
      ${os ? `<tr><td>Ground plate vs max covered footprint</td><td class="n">${fmt(env.groundPlateArea, 0)} vs ${fmt(os.maxCoveredFootprint, 0)} m² ${env.groundPlateArea > os.maxCoveredFootprint ? '<br><span class="tag">design must leave ≥ ' + fmt(os.required, 0) + ' m² open (' + os.binding + ')</span>' : ''}</td></tr>` : ''}
      <tr><td>Computed in</td><td class="n">${env.ms.toFixed(0)} ms · ${slabs.features.length} slabs</td></tr>
    </table>
    <div class="btns" style="margin:6px 0"><span class="sub" style="margin:0">Mapped plot–ROW gap:</span>
      <button id="gapZero" class="${gapMode === 'assume-zero' ? 'on' : ''}">treat as mapping error (conservative)</button>
      <button id="gapMapped" class="${gapMode === 'as-mapped' ? 'on' : ''}">use as mapped</button></div>
    ${env.flags.map((f) => `<div class="flag ${f.kind === 'unresolved' ? 'bad' : ''}"><span class="tag">${f.id}</span> ${esc(f.message)}</div>`).join('')}
    <div class="flag"><span class="tag">numerical</span> Far edges simplified (max ${Math.max(0, ...env.farEdges.map((f) => f.simplifyDeviation)).toFixed(2)} m, added to the allowance); capsule margin ≤ ${(env.footprint.numericalMargin.maxTotal * 1000).toFixed(0)} mm. Computation tolerance, not law.</div>`;
  document.getElementById('gapZero')!.onclick = () => { gapMode = 'assume-zero'; runEnvelope(); };
  document.getElementById('gapMapped')!.onclick = () => { gapMode = 'as-mapped'; runEnvelope(); };
}
function toggleEnv(on = !showEnv) {
  showEnv = on;
  map.setLayoutProperty('envelope-3d', 'visibility', on ? 'visible' : 'none');
  document.getElementById('bEnv')!.classList.toggle('on', on);
  document.getElementById('lgEnv')!.style.display = on ? 'inline-flex' : 'none';
  if (on) { map.easeTo({ pitch: 55, bearing: -20, zoom: 16.2, duration: 700 }); runEnvelope(); }
  else { document.getElementById('env')!.innerHTML = ''; if (!show3d) map.easeTo({ pitch: 0, bearing: 0, duration: 700 }); }
}

const draw = new TerraDraw({
  adapter: new TerraDrawMapLibreGLAdapter({ map }),
  modes: [
    new TerraDrawPolygonMode({ styles: { fillColor: '#2f5bea', fillOpacity: 0.25, outlineColor: '#2f5bea', outlineWidth: 2 } }),
    new TerraDrawSelectMode({
      flags: { polygon: { feature: { draggable: false, coordinates: { midpoints: true, draggable: true, deletable: true } } } },
      styles: { selectedPolygonColor: '#2f5bea', selectedPolygonFillOpacity: 0.25, selectedPolygonOutlineColor: '#2f5bea', selectedPolygonOutlineWidth: 2 },
    }),
  ],
});
draw.start();

let currentSite = 'M';
let plotId: string | number | null = null;

function loadSite(id: string) {
  currentSite = id;
  draw.clear();
  const ring: LonLat[] = sites[id].geometry.coordinates[0];
  plotId = draw.getFeatureId();
  const v = draw.addFeatures([{ id: plotId, type: 'Feature', properties: { mode: 'polygon' }, geometry: { type: 'Polygon', coordinates: [ring] } } as any]);
  if (!v[0]?.valid) console.warn('terra-draw rejected site', v);
  draw.setMode('select');
  draw.selectFeature(plotId!);
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 120, duration: 600 });
  markButtons();
  update();
}

function markButtons() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-site]')) b.classList.toggle('on', b.dataset.site === currentSite);
  document.getElementById('bDraw')!.classList.toggle('on', currentSite === 'draw');
}

function currentRing(): LonLat[] | null {
  const f = draw.getSnapshot().find((x) => x.geometry.type === 'Polygon');
  if (!f) return null;
  plotId = f.id ?? plotId;
  return (f.geometry.coordinates as LonLat[][])[0];
}

let pending = false;
function update() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; render(); });
}

function render() {
  const out = document.getElementById('out')!;
  const ring = currentRing();
  if (!ring || ring.length < 4) { out.innerHTML = '<p class="sub">Draw a polygon: click to add vertices, click the first vertex to close.</p>'; return; }
  const t0 = performance.now();
  let a: SiteAnalysis;
  try { a = analyseSite(ring, ctx); } catch (e) { out.innerHTML = `<div class="flag bad">${esc(String(e))}</div>`; return; }
  const ms = performance.now() - t0;
  const permit = (() => { try { return permittedGfa(toPermitInput(a, 'condo')); } catch { return null; } })();

  // map overlays
  (map.getSource('frontage') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: a.frontage.sides.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.path.map(utmToLonLat) } })) } as any);
  (map.getSource('gap') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });

  const p = a.plot;
  const src = currentSite in sites ? sites[currentSite].properties : null;
  const best = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length);
  const nearestW = a.frontage.nearest.filter((r) => r.rowWidth != null).slice(0, 4);
  const assumed = T3_ASSUMED[currentSite];
  const edited = src ? JSON.stringify(ring.slice(0, -1)) !== JSON.stringify(sites[currentSite].geometry.coordinates[0].slice(0, -1)) : true;

  out.innerHTML = `
    <h2>Plot ${src ? `· ${esc(src.label)}` : '· user-drawn'}</h2>
    <div class="flag ${edited ? '' : 'bad'}">${src && !edited
      ? `Source: ${esc(src.source)}. <b>${esc(src.boundaryStatus)}</b>. Adjust it if you know the parcel.`
      : 'Edited / drawn by user: measurements describe this outline, not a verified parcel.'}</div>
    ${src ? `<div class="sub"><span class="tag">${esc(src.role)}</span> ${(src.flags as string[]).map((f) => `<div class="flag">${esc(f)}</div>`).join('')}</div>` : ''}
    <div class="big">${fmt(p.area)} m²</div>
    <table>
      <tr><td>Geodesic area (WGS84 ellipsoid, GeographicLib)</td><td class="n">${fmt(p.area, 2)} m²</td></tr>
      <tr><td>UTM 47N grid area (EPSG:32647; BMA's basis)</td><td class="n">${fmt(p.areaUtm, 2)} m²</td></tr>
      <tr><td>Grid vs geodesic</td><td class="n">${p.utmVsGeodesicPct.toFixed(4)} %</td></tr>
      <tr><td>Perimeter · vertices</td><td class="n">${fmt(p.perimeter)} m · ${p.vertexCount}</td></tr>
    </table>
    <details><summary>Edge lengths (geodesic)</summary><table>${p.edges.map((e) => `<tr><td>edge ${e.index}</td><td class="n">${fmt(e.length, 2)} m</td></tr>`).join('')}</table></details>

    <h2>Road frontage (roads with an official ROW width, ±${a.frontage.options.gapTol} m)</h2>
    ${best.length
      ? `<table><tr><th>Road</th><th class="n">ROW</th><th class="n">Frontage</th><th class="n">Gap</th></tr>${best.map((s) => `<tr><td>${esc(s.roadName)}</td><td class="n">${s.rowWidth} m</td><td class="n"><b>${fmt(s.length)} m</b></td><td class="n">${fmt(s.gapMin)}…${fmt(s.gapMax)} m</td></tr>`).join('')}</table>`
      : `<div class="flag bad"><b>No frontage found.</b> The plot does not touch the ROW of any road with an official width. Nearest: ${nearestW[0] ? `${esc(nearestW[0].roadName)} (ROW ${nearestW[0].rowWidth} m), ROW edge <b>${fmt(nearestW[0].gap!)} m</b> away` : 'none'}.</div>`}
    <table><tr><th>Nearest BMA roads</th><th class="n">ROW</th><th class="n">Gap to ROW edge</th></tr>${nearestW.map((r) => `<tr><td>${esc(r.roadName)}</td><td class="n">${r.rowWidth} m</td><td class="n">${fmt(r.gap!)} m</td></tr>`).join('')}</table>
    <details><summary>Nearest mapped carriageways (OSM, no official width)</summary><table>${a.nearestOsm.map((r) => `<tr><td>${esc(r.name)} <span class="tag">${esc(r.highway)}</span></td><td class="n">${fmt(r.distance)} m</td></tr>`).join('')}</table></details>

    <h2>Station distance</h2>
    <table>${a.stations.map((s) => `<tr><td>MRT ${esc(s.name)}</td><td class="n">${fmt(s.distance, 0)} m</td></tr>`).join('')}</table>
    <div class="flag">Measured plot boundary → station <i>point</i>. CP56 clause 37 measures from the <b>platform edge</b>; platform outlines are not in the data (A-PLATFORM, unresolved).</div>

    <h2>Unresolved data</h2>
    <div class="flag">Legal parcel boundary (title deed) — not openly available; OSM outline used.</div>
    <div class="flag">Connecting-road widths (clause 36) — not measured; T3 treats as assumption A-CONNECT.</div>

    ${assumed ? `<h2>Measured vs T3 assumptions (historical site)</h2>
    <table><tr><th></th><th>T3 assumed</th><th>Measured (T1)</th></tr>
      <tr><td>Area</td><td>${fmt(assumed.area, 0)} m²</td><td>${fmt(p.area, 1)} m²</td></tr>
      <tr><td>Fronting road</td><td>${assumed.road}, ROW ${assumed.row} m</td><td>${best.length ? esc(best[0].roadName) : '<b>none</b> (outline does not touch a ROW)'}</td></tr>
      <tr><td>Frontage</td><td>${assumed.frontage}</td><td>${best.length ? fmt(best[0].length) + ' m' : '<b>0 m</b> on this outline'}</td></tr>
      <tr><td>Station (proxy)</td><td>≈ ${assumed.station} m</td><td>${fmt(a.stations[0]?.distance ?? NaN, 0)} m</td></tr>
    </table>` : ''}

    ${permit ? `<h2>T3 rules on these measured inputs (condo)</h2>
    <div class="big">${permit.permittedInclusive ? '≤' : '<'} ${fmt(permit.permitted, 0)} m²</div>
    <table>
      <tr><td>Theoretical (FAR 7 × area)</td><td class="n">${fmt(permit.theoreticalMax, 0)} m²</td></tr>
      <tr><td>Binding rule</td><td class="n">${permit.binding.join(', ')}</td></tr>
      <tr><td>Height cap</td><td class="n">${permit.heightCap ? `${permit.heightCap.inclusive ? '≤' : '<'} ${permit.heightCap.value} m (${permit.heightCap.ruleId})` : 'road-plane rule'}</td></tr>
    </table>
    ${permit.flags.map((f) => `<div class="flag"><span class="tag">${f.id}</span> ${esc(f.message)}</div>`).join('')}` : ''}

    <p class="sub" style="margin-top:16px">Computed in ${ms.toFixed(1)} ms · data snapshot 2026-12-09</p>`;
}

draw.on('change', () => { update(); scheduleEnvelope(); });
draw.on('finish', () => { if (currentSite === 'draw') { draw.setMode('select'); update(); } });
for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-site]')) b.onclick = () => loadSite(b.dataset.site!);
document.getElementById('bReset')!.onclick = () => loadSite(currentSite in sites ? currentSite : 'M');
document.getElementById('b3d')!.onclick = () => toggle3d();
document.getElementById('bEnv')!.onclick = () => toggleEnv();
document.getElementById('bDraw')!.onclick = () => { currentSite = 'draw'; draw.clear(); draw.setMode('polygon'); markButtons(); update(); };
const q = new URLSearchParams(location.search).get('site');
loadSite(q && q in sites ? q : 'M');
(window as any).__t1 = { draw, map, toggle3d, toggleEnv, lastEnv: () => lastEnv, analyse: () => { const r = currentRing(); return r ? analyseSite(r, ctx) : null; } };
