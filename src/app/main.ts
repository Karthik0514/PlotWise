// Bangkok Plot Envelope — application shell.
// Pipeline (all in the browser, from static data baked on 2026-12-09):
//   plot outline → site analysis (area, frontage, stations)        [instant, every edit]
//   → rules (T3: permitted floor area, binding rule, flags)          [instant]
//   → permitted envelope (T4: stacked floor plates)                  [~0.4 s, after the edit settles]
//   → two condo concepts inside it + pass/fail checklists            [~0.5 s]
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './maplibre-worker';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { analyseSite, prepareContext, envelopeRoadsFor, PreparedContext, RoadFeature, StationFeature, SiteAnalysis } from '../engine/site';
import { LonLat, utmToLonLat } from '../engine/geo';
import { Vec2 } from '../engine/geom';
import { permittedGfa, requiredOpenSpace, theoreticalMaxGfa } from '../engine/rules/calc';
import { RULES, ZONE_P3 } from '../engine/rules/catalog';
import { Flag, PermitInput, PermitResult, StationBoundary, RuleStatus } from '../engine/rules/types';
import { computeEnvelope, allowedHeightAt, EnvelopeResult, GapMode, EnvelopeRoad } from '../engine/envelope';
import { floorSlabs } from '../engine/envelope-geo';
import { conceptPodiumTower, conceptTwinSlabs, checklist, largestFloor, Concept, ChecklistItem, CheckStatus, CONCEPT_PARAMS } from '../engine/concepts';

type Feat = { type: 'Feature'; properties: Record<string, any>; geometry: any };
const BASE = import.meta.env.BASE_URL;
const LABEL_FONT = ['Noto Sans Regular']; // OpenFreeMap serves only Noto Sans glyphs
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (x: number, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const ROAD_EN: [string, string][] = [['รัชดาภิเษก', 'Ratchadaphisek'], ['พระรามที่ 4', 'Rama IV'], ['พระรามที่ 3', 'Rama III'], ['สุนทรโกษา', 'Sunthon Kosa'], ['ดวงพิทักษ์', 'Duang Phithak'], ['เกษมราษฎร์', 'Kasem Rat'], ['เกษมราษฏร์', 'Kasem Rat'], ['สุขุมวิท', 'Sukhumvit'], ['พระราม 4', 'Rama IV'], ['ริมทางรถไฟ', 'Rim Thang Rot Fai']];
const roadLabel = (th: string) => { const en = ROAD_EN.find(([k]) => th.includes(k))?.[1]; return en ? `${en} (${th})` : th; };

const SOURCES: Record<string, { name: string; url: string }> = {
  CP56: { name: 'Bangkok Comprehensive Plan 2013 (กฎกระทรวงผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖), ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf' },
  R33: { name: 'Ministerial Regulation No. 33 (1992) as amended, ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf' },
  R55: { name: 'Ministerial Regulation No. 55 (2000) as amended to No. 68, ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68.pdf' },
};
const sourceKey = (s: string) => (s.includes('ผังเมือง') ? 'CP56' : s.includes('๓๓') ? 'R33' : 'R55');
const STATUS_LABEL: Record<RuleStatus, [string, string]> = {
  CONFIRMED: ['Confirmed', 'Read in the legal text and cross-checked by a second independent route.'],
  SOURCED: ['Sourced — verify', 'Read in one copy of the legal text only; not yet cross-checked.'],
  INTERPRETATION: ['Interpretation', 'Our reading where the text is silent or ambiguous.'],
};
const BINDING_NAME: Record<string, string> = { 'P-FAR': 'Floor area ratio 7 : 1', 'P-USE': 'Condo size vs road width', 'B-R1': 'Road access (frontage)' };
const CHECK_LABEL: Record<CheckStatus, string> = { pass: '✓ Pass', fail: '✗ Fail', assumed: '≈ Pass, assumed', unverified: '? Not checked' };

// ---------------------------------------------------------------- data (static, baked)
const fc: { features: Feat[] } = await (await fetch(`${BASE}data/sites.geojson`)).json();
const sites = Object.fromEntries(fc.features.filter((f) => f.properties.kind === 'site').map((f) => [f.properties.siteId, f]));
const ctx: PreparedContext = prepareContext(
  fc.features.filter((f) => f.properties.kind.endsWith('road')) as RoadFeature[],
  fc.features.filter((f) => f.properties.kind === 'station') as StationFeature[],
);
const [ctxBuildings, zones] = await Promise.all(['context/buildings', 'context/zone'].map(async (k) => (await fetch(`${BASE}data/${k}.geojson`)).json()));

// ---------------------------------------------------------------- map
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
      const ll = ([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]] as Vec2[]).map(utmToLonLat);
      out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ll, ll[0]]] } });
    }
  }
  return out;
}
const map = new maplibregl.Map({
  container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [100.5615, 13.7185], zoom: 16,
  attributionControl: { compact: true, customAttribution: 'Roads & zones: BMA GIS · Buildings & plots: OSM © contributors (ODbL)' },
});
map.addControl(new maplibregl.NavigationControl(), 'top-left');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
await new Promise<void>((res) => map.on('load', () => res()));
const empty = { type: 'FeatureCollection', features: [] } as any;
map.addSource('row', { type: 'geojson', data: { type: 'FeatureCollection', features: rowBands() } as any });
map.addLayer({ id: 'row-fill', type: 'fill', source: 'row', paint: { 'fill-color': '#f2b133', 'fill-opacity': 0.35 } });
map.addSource('bma', { type: 'geojson', data: { type: 'FeatureCollection', features: fc.features.filter((f) => f.properties.kind === 'bma-road') } as any });
map.addLayer({ id: 'bma-label', type: 'symbol', source: 'bma', layout: { 'text-font': LABEL_FONT, 'symbol-placement': 'line', 'text-field': ['concat', 'ROW ', ['to-string', ['get', 'rowWidth']], ' m'], 'text-size': 11 }, paint: { 'text-color': '#7a5300', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('stations', { type: 'geojson', data: { type: 'FeatureCollection', features: fc.features.filter((f) => f.properties.kind === 'station') } as any });
map.addLayer({ id: 'stn', type: 'circle', source: 'stations', paint: { 'circle-radius': 6, 'circle-color': '#b42318', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
map.addLayer({ id: 'stn-label', type: 'symbol', source: 'stations', layout: { 'text-font': LABEL_FONT, 'text-field': ['concat', 'MRT ', ['coalesce', ['get', 'nameEn'], ['get', 'name']], '\n(station point, not platform)'], 'text-size': 11, 'text-offset': [0, 1.6] }, paint: { 'text-color': '#b42318', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('frontage', { type: 'geojson', data: empty });
map.addLayer({ id: 'frontage', type: 'line', source: 'frontage', paint: { 'line-color': '#1f7a4d', 'line-width': 6 } });
map.addSource('ctx-buildings', { type: 'geojson', data: ctxBuildings });
map.addLayer({ id: 'ctx-3d', type: 'fill-extrusion', source: 'ctx-buildings', layout: { visibility: 'none' }, filter: ['!', ['get', 'onMainPlot']], paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'heightSource'], 'estimated'], '#c9ced8', '#7d8aa3'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.8 } });
map.addSource('envelope', { type: 'geojson', data: empty });
map.addLayer({ id: 'envelope-3d', type: 'fill-extrusion', source: 'envelope', paint: { 'fill-extrusion-color': '#e8590c', 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.16 } });
map.addSource('concept', { type: 'geojson', data: empty });
map.addLayer({ id: 'concept-3d', type: 'fill-extrusion', source: 'concept', paint: { 'fill-extrusion-color': ['match', ['get', 'part'], 'podium', '#5b6b86', 'tower', '#2f5bea', '#2f9e8f'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['-', ['get', 'top'], 0.25], 'fill-extrusion-opacity': 0.95 } });
map.on('click', 'ctx-3d', (e) => {
  const p = e.features?.[0]?.properties as any;
  if (!p) return;
  new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`<b>${esc(p.name ?? 'Building')}</b><br>height ${p.height} m — <i>${p.heightSource === 'estimated' ? 'estimated (no height data: 2 storeys × 3.2 m)' : p.heightSource === 'tag:height' ? 'OSM height tag' : `OSM levels ${p.levels} × 3.2 m`}</i>`).addTo(map);
});

const draw = new TerraDraw({
  adapter: new TerraDrawMapLibreGLAdapter({ map }),
  modes: [
    new TerraDrawPolygonMode({ styles: { fillColor: '#2f5bea', fillOpacity: 0.15, outlineColor: '#2f5bea', outlineWidth: 2 } }),
    new TerraDrawSelectMode({
      flags: { polygon: { feature: { draggable: false, coordinates: { midpoints: true, draggable: true, deletable: true } } } },
      styles: { selectedPolygonColor: '#2f5bea', selectedPolygonFillOpacity: 0.15, selectedPolygonOutlineColor: '#2f5bea', selectedPolygonOutlineWidth: 2 },
    }),
  ],
});
draw.start();

// ---------------------------------------------------------------- state
const state = {
  site: 'M' as string,
  road: 'auto' as string, // roadId or 'auto'
  rowOverride: new Map<string, number>(),
  gapMode: 'assume-zero' as GapMode,
  stationBoundary: 'inclusive' as StationBoundary,
  floorHeight: 3.2,
  concept: 'A' as 'A' | 'B',
  tab: 'site',
  is3d: true,
};

interface Model {
  a: SiteAnalysis;
  roadId: string | null;
  roadName: string;
  rowWidth: number;
  rowSource: 'BMA' | 'user';
  frontageLength: number;
  gap: number;
  zone: { inside: boolean; label: string };
  permitInput: PermitInput;
  permit: PermitResult;
  env?: EnvelopeResult;
  concepts?: Concept[];
  checks?: Record<string, ChecklistItem[]>;
  frontHeight?: number | null;
  frontDir: Vec2;
  heavyMs?: number;
}
let model: Model | null = null;

function pointInRing(p: LonLat, r: LonLat[]) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}
function zoneOf(ring: LonLat[]) {
  const c: LonLat = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  for (const f of zones.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    if (polys.some((poly: LonLat[][]) => pointInRing(c, poly[0]) && !poly.slice(1).some((h) => pointInRing(c, h)))) return { inside: true, label: `${f.properties.LUP_SUBZON} (FAR ${f.properties.LUP_FAR}, open space ${f.properties.LUP_OSR} %)` };
  }
  return { inside: false, label: 'outside the loaded zone data' };
}

function currentRing(): LonLat[] | null {
  const f = draw.getSnapshot().find((x) => x.geometry.type === 'Polygon');
  return f ? (f.geometry.coordinates as LonLat[][])[0] : null;
}

// ---------------------------------------------------------------- fast part: site + rules
function computeFast(): Model | null {
  const ring = currentRing();
  if (!ring || ring.length < 4) return null;
  const a = analyseSite(ring, ctx);
  const candidates = a.frontage.nearest.filter((n) => n.rowWidth != null && n.gap != null && n.gap <= 100);
  const bestSides = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length);
  let roadId: string | null = state.road !== 'auto' && candidates.some((c) => c.roadId === state.road) ? state.road : bestSides[0]?.roadId ?? candidates[0]?.roadId ?? null;
  if (!roadId) return null;
  const near = candidates.find((c) => c.roadId === roadId)!;
  const side = a.frontage.bestByRoad[roadId];
  const bmaWidth = near?.rowWidth ?? side?.rowWidth ?? 0;
  const rowWidth = state.rowOverride.get(roadId) ?? bmaWidth;
  const frontageLength = side?.length ?? 0;
  const gap = Math.max(0, side ? side.gapMean : near?.gap ?? 0);
  const permitInput: PermitInput = {
    siteArea: a.plot.area, buildingType: 'condo',
    road: { name: near?.roadName ?? side?.roadName, rowWidth, frontageLength, connectingRoadWidths: null, distanceToRoad: gap },
    station: a.stations[0] ? { distance: a.stations[0].distance, measuredFrom: 'station-proxy' } : { distance: null, measuredFrom: 'station-proxy' },
    stationBoundary: state.stationBoundary,
  };
  const permit = permittedGfa(permitInput);
  // frontage direction (concept alignment): chosen road's side, else longest plot edge
  const r = a.plot.utmRing;
  let e = side ? side.edges[0] : a.plot.edges.reduce((m, x) => (x.length > m.length ? x : m)).index;
  const p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return {
    a, roadId, roadName: near?.roadName ?? side?.roadName ?? '', rowWidth, rowSource: state.rowOverride.has(roadId) ? 'user' : 'BMA',
    frontageLength, gap, zone: zoneOf(ring), permitInput, permit, frontDir: [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
  };
}

// ---------------------------------------------------------------- heavy part: envelope + concepts
function computeHeavy(m: Model) {
  const t0 = performance.now();
  const cap = m.permit.heightCap && m.permit.heightCap.ruleId === 'B-R1' ? m.permit.heightCap : null;
  const roads: EnvelopeRoad[] = envelopeRoadsFor(m.a, ctx).map((r) => {
    const id = m.a.frontage.nearest.find((n) => n.roadName === r.name && n.rowWidth === r.rowWidth)?.roadId;
    return id && state.rowOverride.has(id) ? { ...r, rowWidth: state.rowOverride.get(id)! } : r;
  });
  const env = computeEnvelope({ plot: m.a.plot.utmRing, setbacks: m.a.plot.utmRing.map(() => 6), roads, heightCap: cap, gapMode: state.gapMode, floorHeight: state.floorHeight });
  const target = m.permit.permittedInclusive ? m.permit.permitted : m.permit.permitted - 1;
  const osFull = requiredOpenSpace({ gfa: m.permit.permitted, siteArea: m.a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const input = { plot: m.a.plot.utmRing, envelope: env, frontDir: m.frontDir, targetGfa: target, maxCoverage: osFull.maxCoveredFootprint };
  const concepts = [conceptPodiumTower(input), conceptTwinSlabs(input)];
  const lim = (id: string) => m.permit.limits.find((l) => l.ruleId === id);
  const checks: Record<string, ChecklistItem[]> = {};
  for (const c of concepts) {
    const within = (id: string) => { const l = lim(id); return !l || l.maxGfa == null || (l.inclusive ? c.gfa <= l.maxGfa : c.gfa < l.maxGfa); };
    const flagIds = (id: string) => (lim(id)?.flags ?? []).map((f) => f.id);
    const st = (id: string): CheckStatus => (!within(id) ? 'fail' : flagIds(id).length ? 'assumed' : 'pass');
    checks[c.id] = checklist(c, {
      plot: m.a.plot.utmRing, setbacks: m.a.plot.utmRing.map(() => 6), envelope: env, siteArea: m.a.plot.area,
      permitted: m.permit.permitted, permittedInclusive: m.permit.permittedInclusive, permittedBinding: m.permit.binding,
      requiredOpenSpace: (cc) => requiredOpenSpace({ gfa: cc.gfa, siteArea: m.a.plot.area, residential: true, highRiseOrSpecialLarge: cc.height >= 23 || cc.gfa >= 10000, largestFloorArea: largestFloor(cc) }),
      heightCap: cap,
      access: { status: st('B-R1'), detail: `${lim('B-R1')?.reason ?? ''}${flagIds('B-R1').length ? ` — relies on ${flagIds('B-R1').join(', ')}` : ''}` },
      use: { status: st('P-USE'), detail: `${lim('P-USE')?.reason ?? ''}${flagIds('P-USE').length ? ` — relies on ${flagIds('P-USE').join(', ')}` : ''}` },
    });
  }
  let frontHeight: number | null = null;
  const side = m.roadId ? m.a.frontage.bestByRoad[m.roadId] : undefined;
  if (side && env.farEdges.length) {
    const r = m.a.plot.utmRing, e = side.edges[0], p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    frontHeight = allowedHeightAt([(p[0] + q[0]) / 2 - ((q[1] - p[1]) / L) * 6, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / L) * 6], env.farEdges);
  }
  Object.assign(m, { env, concepts, checks, frontHeight, heavyMs: performance.now() - t0 });
}

// ---------------------------------------------------------------- scheduling
let heavyTimer: number | undefined;
let fastPending = false;
let gen = 0;
function onEdit(immediateHeavy = false) {
  if (!fastPending) {
    fastPending = true;
    requestAnimationFrame(() => {
      fastPending = false;
      model = computeFast();
      renderFast();
    });
  }
  clearTimeout(heavyTimer);
  $('busy').hidden = false;
  const my = ++gen;
  heavyTimer = window.setTimeout(() => {
    // yield a frame so the "computing" badge paints before the ~1 s of work
    requestAnimationFrame(() => setTimeout(() => {
      if (my !== gen) return;
      model = computeFast();
      if (model) computeHeavy(model);
      $('busy').hidden = true;
      renderFast();
      renderHeavy();
    }, 0));
  }, immediateHeavy ? 0 : 350);
}

// ---------------------------------------------------------------- rendering
function badge(kind: string, text = kind) { return `<span class="badge b-${kind.toLowerCase()}">${esc(text)}</span>`; }
function flagHtml(f: Flag) { return `<div class="flag ${f.kind === 'unresolved' ? 'unresolved' : f.kind === 'missing-input' ? 'info' : ''}"><code>${esc(f.id)}</code> ${badge(f.kind)} ${esc(f.message)}</div>`; }
function dedupe(flags: Flag[]) { const seen = new Map<string, Flag>(); for (const f of flags) if (!seen.has(f.id)) seen.set(f.id, f); return [...seen.values()]; }

function renderFast() {
  const m = model;
  const roadSel = $<HTMLSelectElement>('roadSel');
  if (!m) {
    $('siteInfo').innerHTML = '<p class="note warn">Draw a closed plot outline next to a road with an official BMA width to see results.</p>';
    $('summary').innerHTML = '';
    roadSel.innerHTML = '';
    (map.getSource('frontage') as maplibregl.GeoJSONSource).setData(empty);
    for (const id of ['rulesOut', 'envOut', 'conOut']) $(id).innerHTML = '<p class="note">No plot yet.</p>';
    renderLimits();
    return;
  }
  const a = m.a;
  const siteFeat = sites[state.site];
  // Site info
  $('siteInfo').innerHTML = `
    <table>
      <tr><td>Area (geodesic)</td><td class="n"><b>${fmt(a.plot.area)} m²</b> (${fmt(a.plot.area / 1600, 2)} rai)</td></tr>
      <tr><td>Corners · perimeter</td><td class="n">${a.plot.vertexCount} · ${fmt(a.plot.perimeter, 1)} m</td></tr>
      <tr><td>Zone</td><td class="n">${m.zone.inside ? esc(m.zone.label) : '<span class="badge b-unresolved">not in loaded data</span>'}</td></tr>
      <tr><td>Nearest MRT station</td><td class="n">${a.stations[0] ? `${esc(a.stations[0].name)} · ${fmt(a.stations[0].distance)} m ${badge('assumption', 'to station point')}` : '—'}</td></tr>
    </table>
    ${siteFeat && state.site !== 'draw' ? `<p class="note">${esc(siteFeat.properties.label)}. Source: ${esc(siteFeat.properties.source)}. <b>${esc(siteFeat.properties.boundaryStatus)}.</b></p>` : '<p class="note">Your own outline — not checked against any parcel record.</p>'}`;
  $('zoneNote').innerHTML = m.zone.inside ? `Detected from BMA zoning data: <b>${esc(m.zone.label)}</b>.` : '<span class="warn">The plot centre is outside the loaded zoning data (only sub-zone พ.3-27 is loaded). Results assume พ.3 rules — unverified.</span>';
  $('zoneNote').className = m.zone.inside ? 'note' : 'note warn';
  // road selector
  const cands = a.frontage.nearest.filter((n) => n.rowWidth != null && n.gap != null && n.gap <= 100);
  const opts = [`<option value="auto">Automatic — longest measured frontage</option>`, ...cands.map((c) => { const s = a.frontage.bestByRoad[c.roadId]; return `<option value="${c.roadId}">${esc(roadLabel(c.roadName))} · ROW ${c.rowWidth} m · ${s ? `frontage ${fmt(s.length, 1)} m` : `no frontage (${fmt(c.gap!, 1)} m away)`}</option>`; })].join('');
  if (roadSel.dataset.opts !== opts) { roadSel.innerHTML = opts; roadSel.dataset.opts = opts; }
  roadSel.value = state.road !== 'auto' && cands.some((c) => c.roadId === state.road) ? state.road : 'auto';
  const side = m.roadId ? a.frontage.bestByRoad[m.roadId] : undefined;
  $('roadNote').innerHTML = side
    ? `Using <b>${esc(roadLabel(m.roadName))}</b>: measured frontage <b>${fmt(side.length, 1)} m</b>; plot edge sits ${fmt(side.gapMin, 1)}–${fmt(side.gapMax, 1)} m from the road edge${side.gapMax > 2 ? ' <span class="badge b-assumption">gap counted as frontage (±3 m tolerance)</span>' : ''}.`
    : `<b>${esc(roadLabel(m.roadName))}</b> does not touch the plot (${fmt(m.gap, 1)} m away) — frontage 0 m, so the larger-building road tests fail.`;
  const rowIn = $<HTMLInputElement>('rowIn');
  if (document.activeElement !== rowIn) rowIn.value = String(m.rowWidth);
  $('rowNote').innerHTML = m.rowSource === 'BMA' ? 'Official width from the BMA road layer (ROAD_BMA).' : `<span class="badge b-assumption">user-entered</span> BMA value ${a.frontage.nearest.find((n) => n.roadId === m.roadId)?.rowWidth} m. <a href="#" id="rowResetLink">Use BMA value</a>`;
  $('rowResetLink')?.addEventListener('click', (ev) => { ev.preventDefault(); state.rowOverride.delete(m.roadId!); onEdit(); });
  // frontage on map
  (map.getSource('frontage') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: a.frontage.sides.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.path.map((p) => utmToLonLat(p)) } })) } as any);
  renderRules();
  renderSummary();
  renderLimits();
}

function renderSummary() {
  const m = model!;
  const p = m.permit;
  const k = (label: string, val: string, title = '') => `<div class="kpi" title="${esc(title)}"><small>${label}</small><b>${val}</b></div>`;
  const best = m.concepts ? m.concepts.reduce((x, y) => (y.gfa > x.gfa ? y : x)) : null;
  $('summary').innerHTML = [
    k('Plot area', `${fmt(m.a.plot.area)} m²`),
    k('Permitted floor area', `${p.permittedInclusive ? '≤' : '<'} ${fmt(p.permitted)} m²`, `Binding: ${p.binding.join(', ')}`),
    k('Limited by', esc(p.binding.map((b) => BINDING_NAME[b] ?? b).join(', ')), p.binding.join(', ')),
    k('Envelope', m.env ? `${m.env.floors.length} floors · ${fmt(m.env.maxTop, 1)} m` : '…'),
    k('Best concept', best ? `${best.id}: ${fmt(best.gfa)} m²` : '…'),
  ].join('');
}

function ruleApplied(id: string, m: Model): string {
  const p = m.permit, a = m.a;
  const lim = p.limits.find((l) => l.ruleId === id);
  const os = requiredOpenSpace({ gfa: p.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  switch (id) {
    case 'P-FAR': return `${ZONE_P3.far} × ${fmt(a.plot.area)} m² = <b>${fmt(theoreticalMaxGfa(a.plot.area).value)} m²</b>${p.binding.includes('P-FAR') ? ' — <b>binding</b>' : ''}`;
    case 'P-OSR': return `At the permitted ${fmt(p.permitted)} m²: open space ≥ <b>${fmt(os.components['P-OSR'])} m²</b>, half of it permeable`;
    case 'P-USE': return lim ? `${esc(lim.reason)}${lim.maxGfa != null ? ` → <b>${lim.inclusive ? '≤' : '<'} ${fmt(lim.maxGfa)} m²</b>` : ' → no cap'}${p.binding.includes('P-USE') ? ' — <b>binding</b>' : ''}` : '';
    case 'P-ROAD36': return `Road tests on ${esc(roadLabel(m.roadName))} (ROW ${m.rowWidth} m, frontage ${fmt(m.frontageLength, 1)} m): ` + ([16, 30] as const).map((t) => `${t} m tier ${badge(p.tiers[t].status === 'pass-assumed' ? 'assumed' : p.tiers[t].status === 'unknown' ? 'unverified' : p.tiers[t].status, p.tiers[t].status)}`).join(' ');
    case 'P-STN37': return a.stations[0] ? `${esc(a.stations[0].name)} ${fmt(a.stations[0].distance)} m (to station point) → <b>${p.station.status}</b> 500 m` : 'No station in data';
    case 'B-R1': return lim ? `${esc(lim.reason)}${lim.maxGfa != null ? ` → <b>${lim.inclusive ? '≤' : '<'} ${fmt(lim.maxGfa)} m²</b>` : ''}${lim.maxHeight ? `, height ${lim.heightInclusive ? '≤' : '<'} ${lim.maxHeight} m` : ''}${p.binding.includes('B-R1') ? ' — <b>binding</b>' : ''}` : '';
    case 'B-OS': return `30 % of site = <b>${fmt(os.components['B-OS'] ?? 0.3 * a.plot.area)} m²</b> open${os.binding === 'B-OS' ? ' — the larger open-space requirement here' : ''}; buildings may cover ≤ ${fmt(os.maxCoveredFootprint)} m² of ground`;
    case 'B-OS55': return 'Applies only to residential buildings under 23 m and under 10,000 m² (checked per concept)';
    case 'B-S1': return 'Applied as a 6 m band along every plot edge (the envelope footprint)';
    case 'B-S2': return `Assumed to fit inside the 6 m band ${badge('interpretation', 'A-S2')}`;
    case 'B-H1': return m.frontHeight != null ? `6 m behind the ${esc(roadLabel(m.roadName))} frontage: <b>${fmt(m.frontHeight, 1)} m</b>; applied to every nearby public road` : 'Applied to every nearby public road (see Envelope)';
    case 'P-USE-O': return 'Office — not evaluated in this version';
    default: return '';
  }
}

function renderRules() {
  const m = model!;
  const order = ['P-FAR', 'P-USE', 'B-R1', 'P-ROAD36', 'P-STN37', 'P-OSR', 'B-OS', 'B-OS55', 'B-S1', 'B-S2', 'B-H1'];
  const p = m.permit;
  $('rulesOut').innerHTML = `
    <div class="answer">
      <p>Permitted floor area: <span class="big">${p.permittedInclusive ? '≤' : '<'} ${fmt(p.permitted)} m²</span></p>
      <p>Limited by <b>${p.binding.map((b) => `${b} — ${esc(RULES[b]?.title ?? '')}`).join('; ')}</b>. Zone ceiling (FAR 7): ${fmt(p.theoreticalMax)} m².</p>
      ${p.heightCap ? `<p>Height cap: ${p.heightCap.inclusive ? '≤' : '<'} ${p.heightCap.value} m (${p.heightCap.ruleId}).</p>` : ''}
    </div>
    <p class="note">Status: ${Object.entries(STATUS_LABEL).map(([k, [l, d]]) => `${badge(k.toLowerCase(), l)} ${esc(d)}`).join('<br>')}<br>The Royal Gazette site refused automated access, so the text was read from the Association of Siamese Architects' consolidations and official documents quoting it.</p>
    ${order.map((id) => { const r = RULES[id]; if (!r) return ''; const src = SOURCES[sourceKey(r.source)]; return `
      <div class="rule">
        <div class="hd"><b>${esc(r.title)}</b>${badge(r.status.toLowerCase(), STATUS_LABEL[r.status][0])}</div>
        <div class="applied">${ruleApplied(id, m)}</div>
        <div class="thai" lang="th">“${esc(r.thai)}”</div>
        <div class="src"><code>${id}</code> · ${esc(r.clause)} · <a href="${src.url}" target="_blank" rel="noopener">${esc(src.name)}</a></div>
      </div>`; }).join('')}
    <h2>Assumptions and open questions affecting these rules</h2>
    ${dedupe(p.flags).map(flagHtml).join('') || '<p class="note">None.</p>'}`;
}

function renderHeavy() {
  const m = model;
  if (!m || !m.env || !m.concepts) return;
  const env = m.env;
  (map.getSource('envelope') as maplibregl.GeoJSONSource).setData(floorSlabs(env.floors) as any);
  const c = m.concepts.find((x) => x.id === state.concept)!;
  (map.getSource('concept') as maplibregl.GeoJSONSource).setData(floorSlabs(c.floors, (f) => ({ part: f.part })) as any);
  const p = m.permit;
  const os = requiredOpenSpace({ gfa: Math.min(p.permitted, env.capacity), siteArea: m.a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const stopped = { 'road-plane': 'the road-height rule (B-H1)', 'height-cap': `the height cap ${p.heightCap ? `${p.heightCap.inclusive ? '≤' : '<'} ${p.heightCap.value} m (${p.heightCap.ruleId})` : ''}`, 'empty-footprint': 'the setbacks leaving no footprint', 'max-height': 'the 400 m safety limit' }[env.stoppedBy];
  $('envOut').innerHTML = `
    <div class="answer">
      <p>The legal volume allows <span class="big">${env.floors.length} floors</span> up to <b>${fmt(env.maxTop, 1)} m</b>, stopped by ${stopped}.</p>
      <p>Its plates add up to ${fmt(env.capacity)} m² — ${env.capacity > p.permitted ? `<b>more than the ${fmt(p.permitted)} m² permitted</b>, so the floor-area rule binds, not geometry` : `<b>less than the ${fmt(p.permitted)} m² permitted</b>, so geometry binds`}.</p>
    </div>
    <div class="flag ${env.verified ? 'ok' : 'unresolved'}">${env.verified ? 'Every corner of every floor plate re-checked against the 6 m setback and the road-height rule.' : 'Verification failed — do not rely on this envelope.'}</div>
    <table>
      <tr><td>Footprint after 6 m setbacks</td><td class="n">${fmt(env.footprint.area)} m²</td></tr>
      ${m.frontHeight != null ? `<tr><td>Allowed height 6 m behind the frontage</td><td class="n">${fmt(m.frontHeight, 1)} m</td></tr>` : ''}
      <tr><td>Floors × floor-to-floor height</td><td class="n">${env.floors.length} × ${env.floorHeight} m</td></tr>
      <tr><td>Ground plate vs ground buildings may cover</td><td class="n">${fmt(env.groundPlateArea)} vs ${fmt(os.maxCoveredFootprint)} m²</td></tr>
      <tr><td>Roads used for the height rule</td><td class="n">${env.farEdges.map((f) => `${esc(roadLabel(f.road))} (${f.rowWidth} m)`).join('<br>') || '—'}</td></tr>
      <tr><td>Computed in</td><td class="n">${fmt(m.heavyMs ?? 0)} ms (envelope + concepts)</td></tr>
    </table>
    ${env.groundPlateArea > os.maxCoveredFootprint ? `<p class="note">The envelope's ground floor is larger than the open-space rules allow buildings to cover — a design must leave at least ${fmt(os.required)} m² open (${os.binding}). The concepts do.</p>` : ''}
    <h2>How the height rule shapes it</h2>
    <p class="note">At any point, height ≤ 2 × horizontal distance to the far side of the nearest public road (Reg. 55 ข้อ 44). The envelope is built floor by floor: each floor keeps the part of the 6 m-setback footprint that is far enough from every nearby road for that floor's top.</p>
    <h2>Assumptions and open questions</h2>
    ${env.flags.map(flagHtml).join('')}
    <div class="flag info"><code>numerical</code> Road edges simplified (≤ ${Math.max(0, ...env.farEdges.map((f) => f.simplifyDeviation)).toFixed(2)} m, added back as extra distance) and a ≤ ${(env.footprint.numericalMargin.maxTotal * 1000).toFixed(0)} mm computation margin. These are computation tolerances, not legal values.</div>`;
  renderConcepts();
  renderSummary();
  renderLimits();
}

function floorTable(c: Concept) {
  // group consecutive floors of the same part with ≈ equal area
  const by = new Map<number, { part: string; area: number; top: number }>();
  for (const f of c.floors) { const e = by.get(f.index); by.set(f.index, { part: e ? e.part : f.part, area: (e?.area ?? 0) + f.area, top: f.top }); }
  const rows: { from: number; to: number; part: string; area: number; total: number; top: number }[] = [];
  for (const [i, f] of [...by.entries()].sort((x, y) => x[0] - y[0])) {
    const last = rows[rows.length - 1];
    if (last && last.part === f.part && last.to === i - 1 && Math.abs(last.area - f.area) < 1) { last.to = i; last.total += f.area; last.top = f.top; }
    else rows.push({ from: i, to: i, part: f.part, area: f.area, total: f.area, top: f.top });
  }
  return `<table><tr><th>Floors</th><th>Part</th><th class="n">Area per floor</th><th class="n">Subtotal</th><th class="n">Top</th></tr>
    ${rows.map((r) => `<tr><td>${r.from + 1}${r.to > r.from ? `–${r.to + 1}` : ''}</td><td>${r.part}</td><td class="n">${fmt(r.area)} m²</td><td class="n">${fmt(r.total)} m²</td><td class="n">${fmt(r.top, 1)} m</td></tr>`).join('')}
    <tr><td colspan="3"><b>Total floor area</b></td><td class="n"><b>${fmt(c.gfa)} m²</b></td><td></td></tr></table>`;
}

function renderConcepts() {
  const m = model!;
  const cs = m.concepts!;
  const p = m.permit;
  const cnt = (id: string, s: CheckStatus) => m.checks![id].filter((x) => x.status === s).length;
  const c = cs.find((x) => x.id === state.concept)!;
  const items = m.checks![c.id];
  $('conOut').innerHTML = `
    <p class="note">Two condominium massing concepts, generated inside the permitted envelope: every floor is cut from the envelope floor at the same level, then re-checked independently. Massing studies, not designs — no cores, units or parking.</p>
    <table class="cmp">
      <tr><th></th>${cs.map((x) => `<th>${x.id} · ${esc(x.name)}</th>`).join('')}</tr>
      <tr><td>Total floor area</td>${cs.map((x) => `<td><b>${fmt(x.gfa)} m²</b></td>`).join('')}</tr>
      <tr><td>Share of permitted</td>${cs.map((x) => `<td>${fmt((100 * x.gfa) / p.permitted, 1)} %</td>`).join('')}</tr>
      <tr><td>Storeys · height</td>${cs.map((x) => `<td>${x.storeys} · ${fmt(x.height, 1)} m</td>`).join('')}</tr>
      <tr><td>Ground covered</td>${cs.map((x) => `<td>${fmt(x.coverage)} m²</td>`).join('')}</tr>
      <tr><td>Checklist</td>${cs.map((x) => `<td>${cnt(x.id, 'fail') ? badge('fail', `${cnt(x.id, 'fail')} fail`) + ' ' : ''}${badge('pass', `${cnt(x.id, 'pass')} pass`)} ${badge('assumed', `${cnt(x.id, 'assumed')} assumed`)} ${badge('unverified', `${cnt(x.id, 'unverified')} not checked`)}</td>`).join('')}</tr>
    </table>
    <div class="seg">${cs.map((x) => `<button data-concept="${x.id}" class="${x.id === state.concept ? 'on' : ''}">Show concept ${x.id}</button>`).join('')}</div>
    <h3>${c.id} · ${esc(c.name)}</h3>
    <p class="note">${esc(c.description)}</p>
    ${c.notes.map((n) => `<div class="flag info">${esc(n)}</div>`).join('')}
    <h2>Pass / fail checklist</h2>
    <table class="check">${items.map((x) => `<tr><td>${badge(x.status, CHECK_LABEL[x.status])}</td><td><b>${esc(x.label)}</b> <code>${esc(x.ruleId)}</code><br><span class="note">${esc(x.detail)}</span></td></tr>`).join('')}</table>
    <p class="note">${badge('assumed', '≈ Pass, assumed')} = passes only if the stated assumption holds. ${badge('unverified', '? Not checked')} = outside what this tool can check.</p>
    <h2>Floor areas</h2>
    ${floorTable(c)}
    <p class="note">Floor area = gross plate area (A-GFA); legal exclusions such as parking are not applied. Parameters: podium ${CONCEPT_PARAMS.podiumStoreys} storeys, tower ${CONCEPT_PARAMS.towerWidth} × ${CONCEPT_PARAMS.towerDepth} m, slab depth ${CONCEPT_PARAMS.slabDepth} m, slab spacing ${CONCEPT_PARAMS.slabGap} m.</p>`;
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-concept]')) b.onclick = () => { state.concept = b.dataset.concept as 'A' | 'B'; renderHeavy(); };
}

function renderLimits() {
  const m = model;
  const flags = m ? dedupe([...m.permit.flags, ...(m.env?.flags ?? [])]) : [];
  const siteFlags: string[] = state.site !== 'draw' && sites[state.site] ? sites[state.site].properties.flags : [];
  $('limOut').innerHTML = `
    <h2>Read this before using any figure</h2>
    <div class="flag unresolved"><b>Plot boundaries are not legal parcels.</b> The example plots are OpenStreetMap land-use outlines, not surveyed title-deed (โฉนด) boundaries. Areas and frontages are measured from those outlines.</div>
    <div class="flag">Data is a snapshot from 2026-12-09: BMA road widths (ROAD_BMA), BMA zoning (only sub-zone พ.3-27 is loaded), OpenStreetMap plots, buildings and stations.</div>
    <div class="flag">Station distances are to the mapped station point, not the platform edge the law measures from (A-PLATFORM).</div>
    <div class="flag">Widths of the roads that the access road connects to are unknown, so the road tests pass only by assumption (A-CONNECT).</div>
    <div class="flag">Surrounding building heights are mostly estimated (about 96 % have no height data) and are shown for context only.</div>
    <div class="flag">Condominium only. Parking, unit mix, cores, structure, building separation, fire-code details, EIA thresholds and airport or other height controls are not checked.</div>
    <div class="flag info">Legal text was read from consolidations (the Royal Gazette site refused automated access). Rules marked "Sourced — verify" were seen in one copy only.</div>
    ${siteFlags.length ? `<h2>About this example plot</h2>${siteFlags.map((f) => `<div class="flag">${esc(f)}</div>`).join('')}` : ''}
    <h2>Assumptions and open questions in the current result</h2>
    ${flags.map(flagHtml).join('') || '<p class="note">—</p>'}`;
}

// ---------------------------------------------------------------- controls
function frameSite(ring: LonLat[]) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const cam = map.cameraForBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 80 });
  // in 3D, step back so a tall envelope fits in view
  if (cam) map.easeTo({ center: cam.center, zoom: (cam.zoom ?? 16) - (state.is3d ? 1.3 : 0), pitch: state.is3d ? 55 : 0, bearing: state.is3d ? -25 : 0, duration: 600 });
}
function loadSite(id: string) {
  state.site = id;
  state.road = 'auto';
  draw.clear();
  $<HTMLSelectElement>('siteSel').value = id;
  if (id === 'draw') {
    draw.setMode('polygon');
    $('drawHint').textContent = 'Click to place corners; click the first corner to close the outline. Then drag corners to adjust.';
    model = null; renderFast();
    (map.getSource('envelope') as maplibregl.GeoJSONSource).setData(empty);
    (map.getSource('concept') as maplibregl.GeoJSONSource).setData(empty);
    return;
  }
  $('drawHint').textContent = 'Drag a corner to move it · click a midpoint to add a corner · right-click a corner to delete it.';
  const ring: LonLat[] = sites[id].geometry.coordinates[0];
  const fid = draw.getFeatureId();
  draw.addFeatures([{ id: fid, type: 'Feature', properties: { mode: 'polygon' }, geometry: { type: 'Polygon', coordinates: [ring] } } as any]);
  draw.setMode('select');
  draw.selectFeature(fid);
  frameSite(ring);
  onEdit(true);
}
draw.on('change', () => { if (draw.getMode() === 'select' || draw.getSnapshot().some((f) => f.geometry.type === 'Polygon' && !(f.properties as any).currentlyDrawing)) onEdit(); });
draw.on('finish', () => {
  if (state.site === 'draw') { const f = draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); draw.setMode('select'); if (f) draw.selectFeature(f.id!); onEdit(true); }
});
$<HTMLSelectElement>('siteSel').onchange = (e) => loadSite((e.target as HTMLSelectElement).value);
$('bDraw').onclick = () => loadSite('draw');
$('bReset').onclick = () => loadSite(state.site === 'draw' ? 'M' : state.site);
$<HTMLSelectElement>('roadSel').onchange = (e) => { state.road = (e.target as HTMLSelectElement).value; onEdit(); };
$<HTMLInputElement>('rowIn').onchange = (e) => {
  const v = Number((e.target as HTMLInputElement).value);
  if (model?.roadId && v > 0) { const bma = model.a.frontage.nearest.find((n) => n.roadId === model!.roadId)?.rowWidth; if (v === bma) state.rowOverride.delete(model.roadId); else state.rowOverride.set(model.roadId, v); onEdit(); }
};
$<HTMLSelectElement>('gapSel').onchange = (e) => { state.gapMode = (e.target as HTMLSelectElement).value as GapMode; onEdit(true); };
$<HTMLSelectElement>('stnSel').onchange = (e) => { state.stationBoundary = (e.target as HTMLSelectElement).value as StationBoundary; onEdit(true); };
$<HTMLSelectElement>('fhSel').onchange = (e) => { state.floorHeight = Number((e.target as HTMLSelectElement).value); onEdit(true); };
for (const b of document.querySelectorAll<HTMLButtonElement>('.tabs button')) b.onclick = () => {
  state.tab = b.dataset.tab!;
  for (const x of document.querySelectorAll('.tabs button')) x.classList.toggle('on', x === b);
  for (const s of document.querySelectorAll<HTMLElement>('.tabbody > section')) s.classList.toggle('on', s.dataset.pane === state.tab);
};
function set3d(on: boolean) {
  state.is3d = on;
  const r = currentRing();
  if (r) { $('v3d').classList.toggle('on', on); $('v3d').textContent = on ? '3D view (on)' : '3D view'; frameSite(r); return; }
  $('v3d').classList.toggle('on', on);
  $('v3d').textContent = on ? '3D view (on)' : '3D view';
  map.easeTo({ pitch: on ? 55 : 0, bearing: on ? -25 : 0, duration: 600 });
}
$('v3d').onclick = () => set3d(!state.is3d);
const vis = (layer: string, on: boolean) => map.setLayoutProperty(layer, 'visibility', on ? 'visible' : 'none');
$<HTMLInputElement>('lyEnv').onchange = (e) => vis('envelope-3d', (e.target as HTMLInputElement).checked);
$<HTMLInputElement>('lyConcept').onchange = (e) => vis('concept-3d', (e.target as HTMLInputElement).checked);
$<HTMLInputElement>('lyCtx').onchange = (e) => {
  const on = (e.target as HTMLInputElement).checked;
  vis('ctx-3d', on);
  for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion' && !['ctx-3d', 'envelope-3d', 'concept-3d'].includes(l.id)) vis(l.id, !on);
};
// basemap 3D buildings would overlap the plot's own existing buildings: hide them by default
for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion' && !['ctx-3d', 'envelope-3d', 'concept-3d'].includes(l.id)) vis(l.id, false);

(window as any).__app = { map, draw, state, model: () => model, loadSite, onEdit };
set3d(true);
const q = new URLSearchParams(location.search).get('site');
loadSite(q && sites[q] ? q : 'M');
