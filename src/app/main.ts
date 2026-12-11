// PlotWise — analysis workspace.
// Pipeline (all in the browser, from static data baked on 2026-12-09):
//   plot outline → site analysis (area, frontage, stations)        [instant, every edit]
//   → rules (permitted floor area, limiting rule, flags)             [instant]
//   → permitted envelope (stacked floor plates)                      [~0.4 s, after the edit settles]
//   → two condo concepts inside it + pass/fail checklists            [~0.5 s]
// The engine (src/engine) is unchanged by this file: everything here is presentation.
import '../styles/fonts';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './maplibre-worker';
import { TerraDraw, TerraDrawModeUndoRedo, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { analysePlot, prepareContext, envelopeRoadsFor, PlotAnalysis, PreparedContext, RoadFeature, StationFeature, SiteAnalysis } from '../engine/site';
import { roadRelation, RowOverlap } from '../engine/row-overlap';
import { LonLat, PlotMeasure, utmToLonLat } from '../engine/geo';
import { Vec2, signedArea } from '../engine/geom';
import { permittedGfa, requiredOpenSpace, theoreticalMaxGfa } from '../engine/rules/calc';
import { RULES, ZONE_P3, BC, USE_TIERS } from '../engine/rules/catalog';
import { Flag, PermitInput, PermitResult, StationBoundary, RuleStatus } from '../engine/rules/types';
import { computeEnvelope, allowedHeightAt, EnvelopeResult, GapMode, EnvelopeRoad } from '../engine/envelope';
import { floorSlabs } from '../engine/envelope-geo';
import { ConceptId, conceptPodiumTower, conceptTwinSlabs, checklist, largestFloor, Concept, ChecklistItem, CheckStatus, CONCEPT_PARAMS } from '../engine/concepts';
import { alternativeConcepts } from '../engine/strategies';
import { zoneCheck, ZoneCheck, limitRows, stationWhatIf, frontageWhatIf, gapToRoad, WhatIf, LIMIT_NAME } from './insights';
import { TRADEOFF, GLOSSARY, RULE_PLAIN, RULE_HIGHLIGHT, CHECK_EXPLAIN, STAGES } from './explain';
import { axoSvg, frontAzimuth, toLocal } from './axo';
import { renderReport } from './report';
import { DataArea, outlineProblem, parseBoundary } from './plot-input';
import { prepareBuildings, replacedBuildings } from './surroundings';
import { icon } from './icons';
import { createTour, resumeStep, Snapshot, Work } from './tour';
import { HELP, HelpKey, Info, SECTIONS, STEPS } from './tour-steps';
import { roadLabel, roadShort, SOURCES, sourceKey, STATUS_LABEL, RULE_SHORT, CHECK_LABEL, widthText } from './labels';

type Feat = { type: 'Feature'; properties: Record<string, any>; geometry: any };
const BASE = import.meta.env.BASE_URL;
const FRONTAGE_TOL = 3; // m, mapping-error allowance at the road edge (engine/frontage.ts)
const LABEL_FONT = ['Noto Sans Regular']; // OpenFreeMap serves only Noto Sans glyphs
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (x: number, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const le = (inclusive: boolean) => (inclusive ? '≤' : '<');

const RULE_ORDER = ['P-FAR', 'P-USE', 'B-R1', 'P-ROAD36', 'P-STN37', 'P-OSR', 'B-OS', 'B-OS55', 'B-S1', 'B-S2', 'B-H1'];
const SITE_META: Record<string, { name: string; sub: string }> = {
  M: { name: 'Ratchadaphisek', sub: 'Main example · near MRT QSNCC' },
  S2: { name: 'Duang Phithak', sub: 'Narrow 13 m road' },
  A: { name: 'Behind Rama IV', sub: 'No road frontage' },
  B: { name: 'Near MRT QSNCC', sub: 'Set back from the road' },
};

// ---------------------------------------------------------------- data (static, baked)
const fc: { features: Feat[] } = await (await fetch(`${BASE}data/sites.geojson`)).json();
const sites = Object.fromEntries(fc.features.filter((f) => f.properties.kind === 'site').map((f) => [f.properties.siteId, f]));
const ctx: PreparedContext = prepareContext(
  fc.features.filter((f) => f.properties.kind.endsWith('road')) as RoadFeature[],
  fc.features.filter((f) => f.properties.kind === 'station') as StationFeature[],
);
/** Neighbourhood with road data: the box around the loaded street network. */
const dataArea: DataArea = fc.features.filter((f) => f.properties.kind === 'osm-road').flatMap((f) => (f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates.flat()) as LonLat[])
  .reduce((b, p) => ({ west: Math.min(b.west, p[0]), south: Math.min(b.south, p[1]), east: Math.max(b.east, p[0]), north: Math.max(b.north, p[1]) }), { west: 180, south: 90, east: -180, north: -90 });
const stationPts = fc.features.filter((f) => f.properties.kind === 'station');
const [ctxBuildings, zones] = await Promise.all(['context/buildings', 'context/zone'].map(async (k) => (await fetch(`${BASE}data/${k}.geojson`)).json()));

// ---------------------------------------------------------------- map
const C = { ink: '#16202e', plot: '#16202e', setback: '#b5652b', row: '#e2c36f', rowSel: '#d39b1f', front: '#0f7a5a', gap: '#c0392b', env: '#c8743a', podium: '#b9ad98', podiumEdge: '#e9e2d4', tower: '#5b7698', courtyard: '#5f8577', tierLow: '#93a5bd', tierMid: '#768da9', slabEdge: '#dfe6ee', hl: '#2557d6', zone: '#7a5fb0', stn: '#b42318' };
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
      out.push({ type: 'Feature', properties: { roadId: r.id, name: roadLabel(r.name), width: r.rowWidth }, geometry: { type: 'Polygon', coordinates: [[...ll, ll[0]]] } });
    }
  }
  return out;
}
const circle = (c: Vec2, r: number, n = 96) => { const ll = Array.from({ length: n }, (_, i) => utmToLonLat([c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)])); return [...ll, ll[0]]; };
const ringLL = (r: Vec2[]) => { const ll = r.map(utmToLonLat); return [...ll, ll[0]]; };

const map = new maplibregl.Map({
  container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [100.5615, 13.7185], zoom: 16,
  attributionControl: { compact: true, customAttribution: 'Roads & zones: BMA GIS · Buildings & plots: OSM © contributors (ODbL)' },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
await new Promise<void>((res) => map.on('load', () => res()));
const empty = { type: 'FeatureCollection', features: [] } as any;
const fcOf = (features: Feat[]) => ({ type: 'FeatureCollection', features }) as any;
const src = (id: string) => map.getSource(id) as maplibregl.GeoJSONSource;
// zoning data extent (so users can see where verified zoning ends)
map.addSource('zone', { type: 'geojson', data: zones });
map.addLayer({ id: 'zone-line', type: 'line', source: 'zone', paint: { 'line-color': C.zone, 'line-width': 1.6, 'line-dasharray': [3, 2], 'line-opacity': 0.8 } });
map.addLayer({ id: 'zone-label', type: 'symbol', source: 'zone', layout: { 'text-font': LABEL_FONT, 'symbol-placement': 'line', 'text-field': 'Zoning data loaded: P.3-27 (BMA) — none beyond this line', 'text-size': 11, 'symbol-spacing': 420 }, paint: { 'text-color': C.zone, 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('row', { type: 'geojson', data: fcOf(rowBands()) });
map.addLayer({ id: 'row-fill', type: 'fill', source: 'row', paint: { 'fill-color': C.row, 'fill-opacity': 0.38 } });
map.addLayer({ id: 'row-sel', type: 'fill', source: 'row', filter: ['==', ['get', 'roadId'], ''], paint: { 'fill-color': C.rowSel, 'fill-opacity': 0.55 } });
map.addSource('bma', { type: 'geojson', data: fcOf(fc.features.filter((f) => f.properties.kind === 'bma-road')) });
map.addLayer({ id: 'bma-label', type: 'symbol', source: 'bma', layout: { 'text-font': LABEL_FONT, 'symbol-placement': 'line', 'text-field': ['concat', 'ROW ', ['number-format', ['get', 'rowWidth'], { locale: 'en-US', 'max-fraction-digits': 2 }], ' m'], 'text-size': 11 }, paint: { 'text-color': '#7a5300', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('stnring', { type: 'geojson', data: empty });
map.addLayer({ id: 'stn-ring', type: 'line', source: 'stnring', layout: { visibility: 'none' }, paint: { 'line-color': C.stn, 'line-width': 1.5, 'line-dasharray': [2, 2] } });
map.addSource('stations', { type: 'geojson', data: fcOf(stationPts) });
map.addLayer({ id: 'stn', type: 'circle', source: 'stations', paint: { 'circle-radius': 6, 'circle-color': C.stn, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
map.addLayer({ id: 'stn-label', type: 'symbol', source: 'stations', layout: { 'text-font': LABEL_FONT, 'text-field': ['concat', 'MRT ', ['coalesce', ['get', 'nameEn'], ['get', 'name']], '\n(station point, not platform)'], 'text-size': 11, 'text-offset': [0, 1.6] }, paint: { 'text-color': C.stn, 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
map.addSource('setback', { type: 'geojson', data: empty });
map.addLayer({ id: 'setback-line', type: 'line', source: 'setback', paint: { 'line-color': C.setback, 'line-width': 1.6, 'line-dasharray': [2, 1.5] } });
map.addSource('frontage', { type: 'geojson', data: empty });
map.addLayer({ id: 'frontage', type: 'line', source: 'frontage', paint: { 'line-color': C.front, 'line-width': 6, 'line-opacity': 0.9 } });
map.addSource('gap', { type: 'geojson', data: empty });
map.addLayer({ id: 'gap-line', type: 'line', source: 'gap', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': C.gap, 'line-width': 2.5, 'line-dasharray': [1.5, 1] } });
map.addLayer({ id: 'gap-label', type: 'symbol', source: 'gap', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-font': LABEL_FONT, 'text-field': ['get', 'label'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-allow-overlap': true }, paint: { 'text-color': C.gap, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
map.addSource('overlap', { type: 'geojson', data: empty });
map.addLayer({ id: 'overlap-fill', type: 'fill', source: 'overlap', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.gap, 'fill-opacity': 0.42 } });
map.addLayer({ id: 'overlap-line', type: 'line', source: 'overlap', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': C.gap, 'line-width': 2 } });
map.addLayer({ id: 'overlap-label', type: 'symbol', source: 'overlap', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-font': LABEL_FONT, 'text-field': ['get', 'label'], 'text-size': 12.5, 'text-max-width': 30, 'text-offset': [0, 1.4], 'text-allow-overlap': true }, paint: { 'text-color': C.gap, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
map.addSource('plotline', { type: 'geojson', data: empty });
map.addLayer({ id: 'plot-casing', type: 'line', source: 'plotline', paint: { 'line-color': '#fff', 'line-width': 5, 'line-opacity': 0.9 } });
map.addLayer({ id: 'plot-line', type: 'line', source: 'plotline', paint: { 'line-color': C.plot, 'line-width': 2.2 } });
map.addSource('hl', { type: 'geojson', data: empty });
map.addLayer({ id: 'hl-fill', type: 'fill', source: 'hl', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': C.hl, 'fill-opacity': 0.22 } });
map.addLayer({ id: 'hl-line', type: 'line', source: 'hl', paint: { 'line-color': C.hl, 'line-width': 3 } });
const existing = prepareBuildings(ctxBuildings.features);
map.addSource('ctx-buildings', { type: 'geojson', data: ctxBuildings });
map.addLayer({ id: 'ctx-3d', type: 'fill-extrusion', source: 'ctx-buildings', paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'heightSource'], 'estimated'], '#d9dbe0', '#9aa3b3'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.85 } });
map.addSource('envelope', { type: 'geojson', data: empty });
map.addLayer({ id: 'envelope-3d', type: 'fill-extrusion', source: 'envelope', paint: { 'fill-extrusion-color': C.env, 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.15 } });
map.addSource('concept', { type: 'geojson', data: empty });
map.addLayer({ id: 'concept-3d', type: 'fill-extrusion', source: 'concept', paint: { 'fill-extrusion-color': ['case', ['has', 'edge'], ['match', ['get', 'part'], 'podium', C.podiumEdge, C.slabEdge], ['match', ['get', 'part'], 'podium', C.podium, 'courtyard', C.courtyard, 'lower tier', C.tierLow, 'middle tier', C.tierMid, C.tower]], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.97, 'fill-extrusion-vertical-gradient': false } });

// Draw the opaque concept BEFORE the translucent envelope: fill-extrusion layers share the depth
// buffer, so an envelope drawn first hides every concept face behind its (transparent) walls.
map.moveLayer('concept-3d', 'envelope-3d');
// A warning must not be hidden by the volumes it warns about: draw the road overlap over everything.
for (const l of ['overlap-fill', 'overlap-line', 'overlap-label']) map.moveLayer(l);
// hover information
const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'pw-tip', offset: 12, maxWidth: '280px' });
const hoverHtml: Record<string, (p: any) => string> = {
  'concept-3d': (p) => `<b>Concept ${esc(state.concept)} · floor ${p.floor + 1}</b><br>${esc(p.part)} · ${fmt(p.floorArea)} m² · top ${fmt(state.floorHeight * (p.floor + 1), 1)} m`,
  'envelope-3d': (p) => `<b>Permitted envelope · floor ${p.floor + 1}</b><br>plate ${fmt(p.floorArea)} m² · top ${fmt(p.top, 1)} m`,
  'ctx-3d': (p) => `<b>${esc(p.name ?? 'Existing building')}</b><br>${p.height} m — ${p.heightSource === 'estimated' ? '<i>estimated (no height data: 2 storeys × 3.2 m)</i>' : p.heightSource === 'tag:height' ? 'OSM height tag' : `OSM levels ${p.levels} × 3.2 m`}`,
  stn: (p) => `<b>MRT ${esc(p.nameEn ?? p.name ?? '')}</b><br>Mapped station point. The law measures 500 m from the platform edge, which is not in the data.`,
  'overlap-fill': (p) => `<b>Plot overlaps the road</b><br>About ${fmt(p.area)} m² of the outline is inside the mapped right-of-way. Not counted as plot area.`,
  'row-fill': (p) => `<b>${esc(p.name)}</b><br>Right-of-way ${widthText(+p.width)} m · BMA road layer`,
};
const hoverLayers = Object.keys(hoverHtml);
map.on('mousemove', (e) => {
  const fs = map.queryRenderedFeatures(e.point, { layers: hoverLayers.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none') });
  const f = fs[0];
  map.getCanvas().style.cursor = f ? 'pointer' : '';
  if (!f || isDrawing() || removing) { tip.remove(); if (removing) map.getCanvas().style.cursor = 'crosshair'; return; }
  tip.setLngLat(e.lngLat).setHTML(hoverHtml[f.layer.id](f.properties)).addTo(map);
});
map.on('mouseout', () => tip.remove());

const draw = new TerraDraw({
  adapter: new TerraDrawMapLibreGLAdapter({ map }),
  modes: [
    new TerraDrawPolygonMode({ styles: { fillColor: '#16202e', fillOpacity: 0.06, outlineColor: '#16202e', outlineWidth: 2, closingPointColor: '#0f7a5a', closingPointWidth: 8, closingPointOutlineColor: '#ffffff', closingPointOutlineWidth: 2, coordinatePointColor: '#ffffff', coordinatePointOutlineColor: '#16202e', coordinatePointWidth: 5, coordinatePointOutlineWidth: 2 }, showCoordinatePoints: true, keyEvents: null }),
    new TerraDrawSelectMode({
      flags: { polygon: { feature: { draggable: false, coordinates: { midpoints: true, draggable: true, deletable: true } } } },
      styles: { selectedPolygonColor: '#16202e', selectedPolygonFillOpacity: 0.05, selectedPolygonOutlineColor: '#16202e', selectedPolygonOutlineWidth: 1, selectionPointColor: '#ffffff', selectionPointOutlineColor: '#16202e', selectionPointOutlineWidth: 2, selectionPointWidth: 6, midPointColor: '#0f7a5a', midPointOutlineColor: '#ffffff', midPointWidth: 4, midPointOutlineWidth: 1.5 },
    }),
  ],
  undoRedo: { modeLevel: new TerraDrawModeUndoRedo() },
});
draw.start();

// ---------------------------------------------------------------- state
const state = {
  site: 'M' as string,
  road: 'auto' as string,
  rowOverride: new Map<string, number>(),
  gapMode: 'assume-zero' as GapMode,
  stationBoundary: 'inclusive' as StationBoundary,
  floorHeight: 3.2,
  concept: 'A' as ConceptId,
  tab: 'site',
  is3d: true,
  highlight: null as string | null,
};

export interface Model {
  /** The analysis every figure is calculated on: the drawn plot, or the part of it outside mapped road land. */
  a: SiteAnalysis;
  /** The outline exactly as drawn. */
  drawn: PlotMeasure;
  /** Mapped road land inside the drawn outline; while set, every figure is provisional. */
  overlap: RowOverlap | null;
  /** Plot edge that runs along the access road (index into a.plot.utmRing). */
  frontEdge: number;
  roadId: string | null;
  roadName: string;
  rowWidth: number;
  bmaWidth: number;
  rowSource: 'BMA' | 'user';
  frontageLength: number;
  gap: number;
  gapGeom: ReturnType<typeof gapToRoad>;
  zone: ZoneCheck;
  permitInput: PermitInput;
  permit: PermitResult;
  stationIf: WhatIf | null;
  frontIf: WhatIf | null;
  env?: EnvelopeResult;
  concepts?: Concept[];
  checks?: Record<string, ChecklistItem[]>;
  frontHeight?: number | null;
  frontDir: Vec2;
  heavyMs?: number;
}
let model: Model | null = null;
/** Kept even when no figures can be given (e.g. the whole plot lies inside a road). */
let plotNow: PlotAnalysis | null = null;
/** Why the current outline cannot be analysed (it crosses itself, is far too small…). */
let plotProblem: string | null = null;

function currentRing(): LonLat[] | null {
  const f = draw.getSnapshot().find((x) => x.geometry.type === 'Polygon');
  return f ? (f.geometry.coordinates as LonLat[][])[0] : null;
}

// ---------------------------------------------------------------- fast part: site + rules
function computeFast(): Model | null {
  const ring = currentRing();
  plotProblem = ring && !isDrawing() ? outlineProblem(ring) : null;
  plotNow = ring && ring.length >= 4 && !plotProblem ? analysePlot(ring, ctx) : null;
  if (!ring || !plotNow?.used) return null;
  const { drawn, overlap, used: a } = plotNow;
  const candidates = a.frontage.nearest.filter((n) => n.rowWidth != null && n.gap != null && n.gap <= 100);
  const bestSides = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length);
  const roadId: string | null = state.road !== 'auto' && candidates.some((c) => c.roadId === state.road) ? state.road : bestSides[0]?.roadId ?? candidates[0]?.roadId ?? null;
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
  const r = a.plot.utmRing;
  // cut along a curved road the front can start with a very short edge: take the longest one there
  const e = side ? (overlap ? side.edges.reduce((m, i) => (a.plot.edges[i].length > a.plot.edges[m].length ? i : m)) : side.edges[0]) : a.plot.edges.reduce((m, x) => (x.length > m.length ? x : m)).index;
  const p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const road = ctx.bma.find((x) => x.id === roadId);
  return {
    a, drawn, overlap, frontEdge: e, roadId, roadName: near?.roadName ?? side?.roadName ?? '', rowWidth, bmaWidth, rowSource: state.rowOverride.has(roadId) ? 'user' : 'BMA',
    frontageLength, gap, gapGeom: !side && road ? gapToRoad(r, road.lines, rowWidth) : null,
    zone: zoneCheck(ring, zones), permitInput, permit,
    stationIf: stationWhatIf(permitInput, permit), frontIf: frontageWhatIf(permitInput, permit),
    frontDir: [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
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
  const concepts = [conceptPodiumTower(input), conceptTwinSlabs(input), ...alternativeConcepts(input)];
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
    // nothing can be a plain "pass" while the plot boundary itself is in question
    if (m.overlap) checks[c.id] = checks[c.id].map((x) => (x.status === 'pass' ? { ...x, status: 'assumed' as const, detail: `${x.detail} — provisional: the plot overlaps a mapped road` } : x));
  }
  let frontHeight: number | null = null;
  const side = m.roadId ? m.a.frontage.bestByRoad[m.roadId] : undefined;
  if (side && env.farEdges.length) {
    const r = m.a.plot.utmRing, e = m.frontEdge, p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    frontHeight = allowedHeightAt([(p[0] + q[0]) / 2 - ((q[1] - p[1]) / L) * 6, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / L) * 6], env.farEdges);
  }
  Object.assign(m, { env, concepts, checks, frontHeight, heavyMs: performance.now() - t0 });
}

// ---------------------------------------------------------------- scheduling
let heavyTimer: number | undefined;
let fastPending = false;
let gen = 0;
let stale = false;
/** Map emphasis follows the step: the Envelope step shows the legal volume, the Concepts step the
 *  selected concept; while results are recomputing both are dimmed so stale volumes never look current. */
function applyEmphasis() {
  const envStep = state.tab === 'envelope', hlH = state.highlight != null && RULE_HIGHLIGHT[state.highlight]?.kind === 'height';
  map.setPaintProperty('concept-3d', 'fill-extrusion-opacity', stale ? 0.3 : envStep ? 0.22 : 0.96);
  map.setPaintProperty('envelope-3d', 'fill-extrusion-opacity', stale ? 0.06 : envStep || hlH ? 0.3 : state.tab === 'concepts' ? 0.09 : 0.15);
}
function setStale(on: boolean) {
  stale = on;
  $('busy').hidden = !on;
  document.body.classList.toggle('is-stale', on);
  applyEmphasis();
}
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
  setStale(true);
  const my = ++gen;
  heavyTimer = window.setTimeout(() => {
    // yield a frame so the "updating" badge paints before the ~1 s of work
    requestAnimationFrame(() => setTimeout(() => {
      if (my !== gen) return;
      model = computeFast();
      if (model) computeHeavy(model);
      setStale(false);
      renderFast();
      renderHeavy();
    }, 0));
  }, immediateHeavy ? 0 : 350);
}

// ---------------------------------------------------------------- small render helpers
const chip = (kind: string, text: string, title = '') => `<span class="chip c-${kind}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
const statusChip = (s: RuleStatus) => chip(s.toLowerCase(), STATUS_LABEL[s][0], STATUS_LABEL[s][1]);
const checkChip = (s: CheckStatus) => `<span class="chk k-${s}">${icon(s === 'pass' ? 'check' : s === 'fail' ? 'cross' : s === 'assumed' ? 'approx' : 'question')}${CHECK_LABEL[s]}</span>`;
const term = (k: string, text?: string) => `<button type="button" class="term" data-term="${k}">${esc(text ?? GLOSSARY[k].term)}${icon('info')}</button>`;
const helpBtn = (k: HelpKey) => `<button type="button" class="help" data-help="${k}" aria-label="Explain: ${esc(HELP[k].title)}" aria-expanded="false">?</button>`;
const flagKind = (f: Flag) => (f.kind === 'unresolved' ? 'unresolved' : f.kind === 'missing-input' ? 'missing' : 'assumed');
const flagLabel: Record<string, string> = { unresolved: 'Unresolved', missing: 'Missing input', assumed: 'Assumption' };
function flagHtml(f: Flag) { const k = flagKind(f); return `<div class="note-row n-${k}"><span class="note-id">${esc(f.id)}</span>${chip(k, flagLabel[k])}<span>${esc(f.message)}</span></div>`; }
function dedupe(flags: Flag[]) { const seen = new Map<string, Flag>(); for (const f of flags) if (!seen.has(f.id)) seen.set(f.id, f); return [...seen.values()]; }
const fact = (label: string, value: string, prov = '', extra = '') => `<div class="fact"><div class="fact-l">${label}</div><div class="fact-v">${value}${prov ? ` ${prov}` : ''}${extra ? `<div class="fact-x">${extra}</div>` : ''}</div></div>`;
const callout = (kind: 'warn' | 'info' | 'risk' | 'ok', title: string, body: string) => `<div class="callout co-${kind}"><div class="co-h">${icon(kind === 'ok' ? 'check' : kind === 'info' ? 'info' : 'alert')}<b>${title}</b></div><div class="co-b">${body}</div></div>`;
const permittedText = (p: { permitted: number; permittedInclusive: boolean }) => `${le(p.permittedInclusive)} ${fmt(p.permitted)} m²`;
const whatIfText = (w: WhatIf) => w.changes ? `<b>${esc(w.label)}</b>, the permitted floor area would be <b>${le(w.inclusive)} ${fmt(w.permitted)} m²</b> (limited by ${esc(w.binding.map((b) => LIMIT_NAME[b] ?? b).join(', '))}).` : `<b>${esc(w.label)}</b>, the permitted floor area would not change.`;
const siteFeat = () => (state.site !== 'draw' ? sites[state.site] : undefined);

const roadNames = (o: RowOverlap) => [...new Set(o.roads.map((r) => roadShort(r.roadName)))].join(' and ');
const overlapFlag = (o: RowOverlap): Flag => ({ id: 'U-ROWOVERLAP', kind: 'unresolved', message: `The drawn plot overlaps the mapped right-of-way of ${roadNames(o)}${o.area == null ? '' : ` by about ${fmt(o.area)} m²`}. Figures use only the part outside the road and are provisional until the legal boundary is verified.` });
const allFlags = (m: Model) => dedupe([...(m.overlap ? [overlapFlag(m.overlap)] : []), ...m.permit.flags, ...(m.env?.flags ?? [])]);
const provisional = (m: Model) => (m.overlap ? chip('unverified', 'Provisional', 'The plot overlaps a mapped road: verify the legal boundary') : '');

/** Warning and map highlight when part of the drawn outline is mapped public road land. */
function renderOverlap() {
  const o = plotNow?.overlap ?? null, used = plotNow?.used;
  $('rowWarn').hidden = !o;
  $('lgOverlap').hidden = !o;
  if (!o) { src('overlap').setData(empty); return; }
  const where = `inside the right-of-way of <b>${esc(roadNames(o))}</b>`;
  const html = o.area == null
    ? `Part of the outline is ${where}, but its area could not be calculated reliably, so no figures are shown. Check that the outline does not cross itself.`
    : `About <b>${fmt(o.area)} m²</b> of the outline is ${where} (red on the map). ${!used ? 'No usable land is left outside the road, so no figures are shown.' : `Every figure uses only the <b>${fmt(used.plot.area)} m²</b> outside it and is <b>provisional</b>.${o.parts > 1 ? ` The road divides the outline: a further ${fmt(o.cutOffArea)} m² on the other side is left out too.` : ''}`}`;
  if ($('rowWarnFacts').dataset.html !== html) { $('rowWarnFacts').innerHTML = html; $('rowWarnFacts').dataset.html = html; }
  const big = [...o.polygons].sort((a, b) => Math.abs(signedArea(b[0])) - Math.abs(signedArea(a[0])))[0]?.[0];
  src('overlap').setData(fcOf([
    ...o.polygons.map((p): Feat => ({ type: 'Feature', properties: { area: o.area }, geometry: { type: 'Polygon', coordinates: p.map(ringLL) } })),
    ...(big && o.area != null ? [{ type: 'Feature', properties: { label: `${fmt(o.area)} m² overlaps the road` }, geometry: { type: 'Point', coordinates: utmToLonLat([big.reduce((s, p) => s + p[0], 0) / big.length, big.reduce((s, p) => s + p[1], 0) / big.length]) } } as Feat] : []),
  ]));
}

// ---------------------------------------------------------------- rendering: fast (site + rules + summary)
function renderFast() {
  const m = model;
  const roadSel = $<HTMLSelectElement>('roadSel');
  renderSiteCards();
  renderOverlap();
  if (!m) {
    const blocked = !!plotNow?.overlap;
    const roadless = !!plotNow?.used && !blocked; // a good outline, but no road with a BMA width within 100 m
    const [ic, title, body, kpi] = blocked ? ['alert', 'No figures for this outline', 'Move the plot boundary out of the road, then the analysis starts again.', 'No figures: the plot lies in a mapped road.']
      : plotProblem ? ['alert', 'This outline cannot be analysed yet', plotProblem, 'No figures: the outline needs a correction.']
      : roadless ? ['alert', 'No road data near this plot', 'PlotWise needs a road with an official BMA width (yellow on the map) within 100 m of the plot, and has that data only for this neighbourhood. Move the outline, draw a new one, or pick an example.', 'No figures: no road with an official width nearby.']
      : ['pen', 'Your figures will appear here', 'They are calculated as soon as you close the outline.', 'Finish the outline to see what your land can become.'];
    $('siteInfo').innerHTML = `<div class="empty">${icon(ic)}<div><b>${title}</b><p>${esc(body)}</p></div></div>`;
    $('summary').innerHTML = `<div class="kpi kpi-empty">${icon(ic)} ${kpi}</div>`;
    $('siteName').textContent = state.site === 'draw' ? 'Your own plot' : SITE_META[state.site]?.name ?? '';
    $('cavCount').textContent = '0';
    for (const id of ['roadNote', 'rowNote', 'zoneNote']) $(id).innerHTML = '';
    roadSel.innerHTML = '';
    for (const s of ['frontage', 'gap', 'plotline', 'setback', 'envelope', 'concept', 'hl']) src(s).setData(empty);
    for (const id of ['rulesOut', 'envOut', 'conOut']) $(id).innerHTML = `<div class="empty">${icon('pen')}<div><b>No plot yet</b><p>Go back to Site and choose or draw a plot.</p></div></div>`;
    if (blocked && plotNow) src('plotline').setData(fcOf([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ringLL(plotNow!.drawn.utmRing) } }]));
    renderLimits();
    return;
  }
  const a = m.a, o = m.overlap;
  const feat = siteFeat();
  const side = m.roadId ? a.frontage.bestByRoad[m.roadId] : undefined;
  // ----- facts
  const zoneTxt = m.zone.status === 'inside'
    ? fact('Zone', `<b>${esc(m.zone.subzone ?? '')}</b> <span class="dim" lang="th">${esc(m.zone.subzoneTh ?? '')}</span> · FAR ${m.zone.far} · open space ${m.zone.osr} %`, chip('mapped', 'BMA zoning data'))
    : fact('Zone', `<b>P.3 assumed</b>`, chip('unverified', m.zone.status === 'partial' ? 'Crosses data edge' : 'Not confirmed'), m.zone.status === 'partial' ? `${m.zone.cornersInside} of ${m.zone.corners} corners inside the loaded P.3-27 data.` : 'Outside the loaded zoning data.');
  const st = a.stations[0];
  $('siteInfo').innerHTML = `
    <div class="facts">
      ${fact('Plot area', `<b>${fmt(a.plot.area)} m²</b> <span class="dim">${fmt(a.plot.area / 1600, 2)} rai · ${m.drawn.vertexCount} corners</span>`, o ? provisional(m) : chip('measured', 'Measured'), `${o ? `Your outline is ${fmt(m.drawn.area)} m². The ${fmt(o.area!)} m² inside the mapped road${o.parts > 1 ? ` and the ${fmt(o.cutOffArea)} m² beyond it are` : ' is'} not counted.<br>` : ''}${feat ? 'From an OpenStreetMap outline — <b>not a surveyed title-deed parcel</b>.' : 'Your own outline — not checked against any parcel record.'}`)}
      ${zoneTxt}
      ${fact(`Access road`, `<b>${esc(roadShort(m.roadName))}</b> · ROW ${fmt(m.rowWidth, m.rowWidth % 1 ? 2 : 0)} m`, m.rowSource === 'user' ? chip('user', 'You entered') : chip('mapped', 'BMA width'), state.road === 'auto' ? 'Chosen automatically: longest measured frontage.' : 'Chosen by you.')}
      ${fact(`Road frontage ${term('frontage', '')}`, side ? `<b>${fmt(side.length, 1)} m</b>` : `<b class="t-risk">0 m</b> <span class="dim">plot edge is ${fmt(m.gap, 1)} m from the road edge</span>`, o ? provisional(m) : chip('measured', 'Measured'))}
      ${fact(`Nearest station ${term('station', '')}`, st ? `<b>${fmt(st.distance)} m</b> <span class="dim">to ${esc(st.name)}</span>` : '—', st ? chip('assumed', 'To station point, approx.') : '')}
    </div>
    ${side ? '' : frontageExplainer(m)}
    ${stationCallout(m, 'site')}
    ${m.zone.status !== 'inside' ? callout('risk', 'Zoning not confirmed for this plot', `PlotWise has BMA zoning data only for sub-zone P.3-27 (purple dashed line on the map). ${m.zone.status === 'partial' ? 'Part of this plot lies outside it, so part of it may be in a different zone.' : 'This plot lies outside it.'} The rules below assume <b>P.3 (FAR 7 : 1)</b> because that is the only zone loaded — <b>this is an assumption, not a finding</b>. Check the plot's zone on the BMA zoning map before relying on any figure.`) : ''}`;
  $('zoneNote').innerHTML = m.zone.status === 'inside'
    ? `${chip('mapped', 'Matches BMA data')} The plot lies inside mapped sub-zone ${esc(m.zone.subzone ?? '')}.`
    : `${chip('unverified', 'Selected, not confirmed')} P.3 is applied because it is the only zone loaded; the map data does not confirm it for this plot.`;
  // ----- road selector
  const cands = a.frontage.nearest.filter((n) => n.rowWidth != null && n.gap != null && n.gap <= 100);
  const opts = [`<option value="auto">Automatic — longest measured frontage</option>`, ...cands.map((c) => { const s = a.frontage.bestByRoad[c.roadId]; return `<option value="${c.roadId}">${esc(roadLabel(c.roadName))} · ROW ${widthText(c.rowWidth!)} m · ${s ? `frontage ${fmt(s.length, 1)} m` : `no frontage (${fmt(c.gap!, 1)} m away)`}</option>`; })].join('');
  if (roadSel.dataset.opts !== opts) { roadSel.innerHTML = opts; roadSel.dataset.opts = opts; }
  roadSel.value = state.road !== 'auto' && cands.some((c) => c.roadId === state.road) ? state.road : 'auto';
  const rel = roadRelation(m.roadId!, m.gap, o);
  $('roadNote').innerHTML = side && rel === 'overlap'
    ? `${chip('unverified', 'Overlaps the road')} Frontage on ${esc(roadShort(m.roadName))}: <b>${fmt(side.length, 1)} m</b>, measured along the mapped road edge because the outline crosses it. Provisional.`
    : side
    ? `Frontage on ${esc(roadShort(m.roadName))}: <b>${fmt(side.length, 1)} m</b>. ${Math.max(Math.abs(side.gapMin), Math.abs(side.gapMax)) <= 0.1 ? 'The plot touches the mapped road edge' : `The plot edge sits ${fmt(Math.max(0, side.gapMin), 1)}–${fmt(Math.max(0, side.gapMax), 1)} m from the mapped road edge`}${side.gapMax > 0.5 ? ` ${chip('assumed', 'counted as frontage (within 3 m tolerance)')}` : ''}.`
    : `${chip('fail', 'No frontage')} ${esc(roadShort(m.roadName))} does not reach the plot (${fmt(m.gap, 1)} m away).`;
  const rowIn = $<HTMLInputElement>('rowIn');
  if (document.activeElement !== rowIn) rowIn.value = widthText(m.rowWidth);
  $('rowNote').innerHTML = m.rowSource === 'BMA' ? `${chip('mapped', 'BMA road layer')} Official right-of-way width (ROAD_BMA).` : `${chip('user', 'You entered')} BMA value is ${widthText(m.bmaWidth)} m. <button type="button" class="linkbtn" id="rowResetLink">Use BMA value</button>`;
  $('rowResetLink')?.addEventListener('click', (ev) => { ev.preventDefault(); state.rowOverride.delete(m.roadId!); toast('Road width reset to the BMA value'); onEdit(); });
  // ----- map: plot line, frontage, selected road, gap
  src('plotline').setData(fcOf([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ringLL(m.drawn.utmRing) } }]));
  src('frontage').setData(fcOf(a.frontage.sides.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s.path.map((p) => utmToLonLat(p)) } }))));
  map.setFilter('row-sel', ['==', ['get', 'roadId'], m.roadId ?? '']);
  const g = m.gapGeom;
  src('gap').setData(g && g.gap > 0 ? fcOf([
    { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [utmToLonLat(g.plot), utmToLonLat(g.edge)] } },
    { type: 'Feature', properties: { label: `${fmt(g.gap, 1)} m gap — not frontage` }, geometry: { type: 'Point', coordinates: utmToLonLat([(g.plot[0] + g.edge[0]) / 2, (g.plot[1] + g.edge[1]) / 2]) } },
  ]) : empty);
  if (st) { const sp = ctx.stations.find((s) => s.name === st.name); src('stnring').setData(sp ? fcOf([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circle(sp.utm, USE_TIERS.stationRadius) } }]) : empty); }
  $('siteName').textContent = state.site === 'draw' ? 'Your own plot' : SITE_META[state.site]?.name ?? '';
  renderRules();
  renderSummary();
  renderLimits();
  if (state.highlight) highlightRule(state.highlight, false);
}

function frontageExplainer(m: Model) {
  const near = m.gap > FRONTAGE_TOL && m.gap <= 12;
  const tier = callout('risk', `Why is the road frontage 0 m?`, `
    ${near ? `<p><b>Your outline may simply stop short.</b> It ends ${fmt(m.gap, 1)} m from the road edge, and up to ${FRONTAGE_TOL} m is allowed. If your land does reach the road, drag its road-side corners to the edge of the yellow band.</p>` : ''}
    <p>Frontage only counts where the plot boundary reaches the road's <b>legal edge</b> (its ${fmt(m.rowWidth)} m right-of-way, shaded yellow on the map), within a ${FRONTAGE_TOL} m allowance for mapping error.</p>
    ${m.gap <= 0.1 ? `<p>The plot meets the edge of ${esc(roadShort(m.roadName))}, but no stretch of its boundary runs alongside the road, so there is no frontage to measure.</p>` : `<p>The closest point of this plot is <b>${fmt(m.gap, 1)} m</b> from the edge of ${esc(roadShort(m.roadName))} (red dashed line on the map). The strip in between — another parcel, a soi or a service strip — is not part of this plot, so on this map the plot does not front the road.</p>`}
    <p><b>Consequence:</b> the road-access test (${BC.r1Frontage} m frontage on a road ≥ ${BC.r1RoadSmall} m, Reg. 33 ข้อ ๒) is not met, so the building must stay <b>below 23 m and below 10,000 m²</b>.</p>
    ${m.frontIf ? `<p class="whatif">${icon('branch')}<span>What if: ${whatIfText(m.frontIf)} This is a comparison, not a result for this plot.</span></p>` : ''}
    <p class="dim">${near ? '' : 'If the real parcel does reach the road, drag the plot edge up to the edge of the yellow band, not into it. '}PlotWise does not move the boundary for you.</p>`);
  return tier;
}

function stationCallout(m: Model, where: 'site' | 'rules') {
  const st = m.a.stations[0];
  if (!st) return '';
  const w = m.stationIf;
  const within = m.permit.station.status === 'within';
  const margin = Math.abs(USE_TIERS.stationRadius - st.distance);
  const matters = !!w && w.changes;
  if (!matters && where === 'site' && st.distance > 1500) return '';
  return callout(matters ? 'warn' : 'info', `Station distance is approximate: ${fmt(st.distance)} m`, `
    <p>Measured to the <b>mapped station point</b> of ${esc(st.name)}. The law (Comprehensive Plan ข้อ ๓๗) measures 500 m from the <b>platform edge</b>, which is not in the data (assumption A-PLATFORM).</p>
    <p>By the station point the plot is <b>${within ? 'within' : 'outside'} 500 m</b>, ${fmt(margin)} m ${within ? 'inside' : 'beyond'} the line.</p>
    ${w ? `<p class="whatif">${icon('branch')}<span>${matters ? 'This matters: ' : ''}${whatIfText(w)}</span></p>` : ''}
    ${matters ? '<p class="dim">Confirm the platform-edge distance on a survey before relying on the figure.</p>' : ''}`);
}

function renderSummary() {
  const m = model!;
  const p = m.permit;
  const best = m.concepts ? m.concepts.reduce((x, y) => (y.gfa > x.gfa ? y : x)) : null;
  const bestHtml = !best ? ['<span class="shimmer">computing</span>', '&nbsp;'] : best.gfa ? [`${fmt(best.gfa)} m²`, `${best.id} · ${esc(best.name)} · ${fmt((100 * best.gfa) / p.permitted, 0)} % of permitted`] : ['None fits', 'see Concepts'];
  const flags = allFlags(m);
  const bindNames = p.binding.map((b) => LIMIT_NAME[b] ?? b).join(' and ');
  const rule = RULES[p.binding[0]];
  const warn: string[] = [];
  if (m.overlap) warn.push('overlaps road');
  if (m.zone.status !== 'inside') warn.push('zone unconfirmed');
  if (m.stationIf?.changes && p.station.status === 'within') warn.push('relies on station exception');
  if (!m.a.frontage.bestByRoad[m.roadId ?? '']) warn.push('no road frontage');
  $('summary').innerHTML = `
    <div class="kpi kpi-main">
      <div class="kpi-l">Permitted floor area${helpBtn('permitted')}</div>
      <div class="kpi-big">${permittedText(p)}</div>
      <div class="kpi-s">Limited by <button type="button" class="linkbtn strong" data-goto="rules">${esc(bindNames)}</button> ${m.overlap ? provisional(m) : rule ? statusChip(rule.status) : ''}</div>
    </div>
    <div class="kpi"><div class="kpi-l">Plot</div><div class="kpi-v">${fmt(m.a.plot.area)} m²</div><div class="kpi-s">${m.overlap ? `outside the road · drawn ${fmt(m.drawn.area)} m²` : `FAR ceiling ${fmt(p.theoreticalMax)} m²${helpBtn('whyLower')}`}</div></div>
    <div class="kpi"><div class="kpi-l">Permitted envelope${helpBtn('envelope')}</div><div class="kpi-v">${m.env ? `${m.env.floors.length} floors` : '<span class="shimmer">computing</span>'}</div><div class="kpi-s">${m.env ? `up to ${fmt(m.env.maxTop, 1)} m${p.heightCap ? ` · cap ${le(p.heightCap.inclusive)} ${p.heightCap.value} m` : ''}` : '&nbsp;'}</div></div>
    <div class="kpi"><div class="kpi-l">Best concept${helpBtn('best')}</div><div class="kpi-v">${bestHtml[0]}</div><div class="kpi-s">${bestHtml[1]}</div></div>
    <button type="button" class="kpi kpi-conf${warn.length ? ' has-warn' : ''}" data-goto="limits" title="${esc(warn.length ? `Check: ${warn.join('; ')}` : 'Open the caveats')}">
      <div class="kpi-l">Confidence</div>
      <div class="kpi-v">${flags.length} assumption${flags.length === 1 ? '' : 's'}</div>
      <div class="kpi-s">${warn.length ? `${icon('alert')}${esc(warn.join(' · '))}` : 'See caveats'}</div>
    </button>`;
  $('cavCount').textContent = String(flags.length);
}

function ruleApplied(id: string, m: Model): string {
  const p = m.permit, a = m.a;
  const lim = p.limits.find((l) => l.ruleId === id);
  const os = requiredOpenSpace({ gfa: p.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const bind = (rid: string) => (p.binding.includes(rid) ? ` ${chip('binding', 'Limiting')}` : '');
  switch (id) {
    case 'P-FAR': return `${ZONE_P3.far} × ${fmt(a.plot.area)} m² = <b>${fmt(theoreticalMaxGfa(a.plot.area).value)} m²</b>${bind('P-FAR')}`;
    case 'P-OSR': return `At the permitted ${fmt(p.permitted)} m²: open space ≥ <b>${fmt(os.components['P-OSR'])} m²</b>, half of it permeable`;
    case 'P-USE': return lim ? `${esc(lim.reason)}${lim.maxGfa != null ? ` → <b>${le(lim.inclusive)} ${fmt(lim.maxGfa)} m²</b>` : ' → no cap'}${bind('P-USE')}` : '';
    case 'P-ROAD36': return `${esc(roadShort(m.roadName))} (ROW ${widthText(m.rowWidth)} m, frontage ${fmt(m.frontageLength, 1)} m): ` + ([16, 30] as const).map((t) => { const s = p.tiers[t].status; return `${t} m tier ${chip(s === 'pass-assumed' ? 'assumed' : s === 'unknown' ? 'unverified' : s, s === 'pass-assumed' ? 'pass, assumed' : s)}`; }).join(' ');
    case 'P-STN37': return a.stations[0] ? `${esc(a.stations[0].name)}: ${fmt(a.stations[0].distance)} m to the station point → <b>${p.station.status}</b> 500 m ${chip('assumed', 'approx.')}` : 'No station in data';
    case 'B-R1': return lim ? `${esc(lim.reason)}${lim.maxGfa != null ? ` → <b>${le(lim.inclusive)} ${fmt(lim.maxGfa)} m²</b>` : ''}${lim.maxHeight ? `, height ${le(!!lim.heightInclusive)} ${lim.maxHeight} m` : ''}${bind('B-R1')}` : '';
    case 'B-OS': return `30 % of site = <b>${fmt(os.components['B-OS'] ?? 0.3 * a.plot.area)} m²</b> open${os.binding === 'B-OS' ? ' (the larger requirement here)' : ''}; buildings may cover ≤ ${fmt(os.maxCoveredFootprint)} m²`;
    case 'B-OS55': return 'Applies only to residential buildings under 23 m and under 10,000 m² — checked per concept';
    case 'B-S1': return 'A 6 m band along every plot edge — the envelope footprint';
    case 'B-S2': return `Assumed to fit inside the 6 m band ${chip('interpretation', 'A-S2')}`;
    case 'B-H1': return m.frontHeight != null ? `6 m behind the ${esc(roadShort(m.roadName))} frontage: <b>${fmt(m.frontHeight, 1)} m</b>; applied to every nearby public road` : 'Applied to every nearby public road (see Envelope)';
    default: return '';
  }
}

function limitStack(m: Model) {
  const p = m.permit;
  const rows = limitRows(p);
  const top = p.theoreticalMax;
  return `<div class="stack">
    ${rows.map((r) => {
      const w = r.maxGfa == null ? 100 : Math.max(2, Math.min(100, (100 * r.maxGfa) / top));
      return `<div class="stack-row${r.binding ? ' is-binding' : ''}">
        <div class="stack-h"><span class="stack-n">${esc(r.name)} <code>${r.ruleId}</code></span><span class="stack-v">${r.maxGfa == null ? 'no cap here' : `${le(r.inclusive)} ${fmt(r.maxGfa)} m²`}</span></div>
        <div class="bar"><i style="width:${w}%"${r.maxGfa == null ? ' class="open"' : ''}></i></div>
        <div class="stack-r">${esc(r.reason)}${r.assumed ? ` ${chip('assumed', `relies on ${r.flagIds.filter((x) => x.startsWith('A')).join(', ')}`)}` : ''}</div>
      </div>`;
    }).join('')}
    <div class="stack-eq"><span>Permitted = the smallest of these</span><b>${permittedText(p)}</b></div>
  </div>`;
}

function renderRules() {
  const m = model!;
  const p = m.permit;
  const bindNames = p.binding.map((b) => `${LIMIT_NAME[b] ?? b}`).join(' and ');
  const bl = p.limits.find((l) => l.ruleId === p.binding[0]);
  const open = new Set([...document.querySelectorAll<HTMLDetailsElement>('#rulesOut details.rule[open]')].map((d) => d.dataset.rule));
  $('rulesOut').innerHTML = `
    <div class="answer">
      <div class="answer-l">Permitted floor area ${provisional(m)}</div>
      <div class="answer-big">${permittedText(p)}</div>
      <p>Limited by <b>${esc(bindNames)}</b>${bl ? `: ${esc(bl.reason)}` : ''}.${p.binding.includes('P-FAR') ? '' : ` The zone's FAR ceiling alone would allow ${fmt(p.theoreticalMax)} m².`}</p>
      ${p.heightCap ? `<p>Height cap: <b>${le(p.heightCap.inclusive)} ${p.heightCap.value} m</b> (${p.heightCap.ruleId}).</p>` : ''}
    </div>
    <h3 class="sec">How the figure is reached${helpBtn('stack')}</h3>
    ${limitStack(m)}
    ${m.frontIf && m.frontIf.changes ? `<p class="whatif">${icon('branch')}<span>${whatIfText(m.frontIf)} Comparison only.</span></p>` : ''}
    ${stationCallout(m, 'rules')}
    <h3 class="sec">Every rule applied${helpBtn('rules')} <span class="sec-sub">select one to see it on the map</span></h3>
    <div class="legend-row">${(Object.keys(STATUS_LABEL) as RuleStatus[]).map((k) => `${statusChip(k)}<span>${esc(STATUS_LABEL[k][1])}</span>`).join('')}</div>
    ${RULE_ORDER.map((id) => {
      const r = RULES[id]; if (!r) return '';
      const s = SOURCES[sourceKey(r.source)];
      return `<details class="rule${state.highlight === id ? ' is-hl' : ''}" data-rule="${id}"${open.has(id) ? ' open' : ''}>
        <summary><div class="rule-h"><b>${esc(RULE_SHORT[id] ?? r.title)}</b>${statusChip(r.status)}</div><div class="rule-a">${ruleApplied(id, m)}</div></summary>
        <div class="rule-body">
          <p>${esc(RULE_PLAIN[id] ?? '')}</p>
          <div class="thai" lang="th">“${esc(r.thai)}”</div>
          <div class="rule-src"><code>${id}</code> · ${esc(r.clause)} · <a href="${s.url}" target="_blank" rel="noopener">${esc(s.name)}</a></div>
          <div class="rule-src">Official title: ${esc(r.title)}</div>
          ${RULE_HIGHLIGHT[id] ? `<button type="button" class="btn sm" data-hl="${id}">${icon('target')}Show on map</button>` : ''}
        </div>
      </details>`;
    }).join('')}
    <p class="dim small">The Royal Gazette site refused automated access, so the legal text was read from the Association of Siamese Architects' consolidations and official documents quoting it.</p>
    <details class="more"><summary>Assumptions and open questions behind these rules (${dedupe(p.flags).length})</summary>${dedupe(p.flags).map(flagHtml).join('') || '<p class="dim">None.</p>'}</details>`;
}

// ---------------------------------------------------------------- rendering: heavy (envelope + concepts)
const origin = (m: Model): Vec2 => { const r = m.a.plot.utmRing; return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]; };
const ringLocal = (m: Model) => { const o = origin(m); return m.a.plot.utmRing.map((p) => [p[0] - o[0], p[1] - o[1]]); };
const fpLocal = (m: Model) => { const o = origin(m); return m.env!.footprint.polygons.map((poly) => poly.map((r) => r.map((p) => [p[0] - o[0], p[1] - o[1]]))); };
export function conceptAxo(m: Model, c: Concept, w: number, h: number, every = 4) {
  return axoSvg(toLocal(c.floors, origin(m), (f) => f.part), { width: w, height: h, azimuth: frontAzimuth(m.frontDir), ring: ringLocal(m), footprint: fpLocal(m), envelope: toLocal(m.env!.floors, origin(m)), envelopeEvery: every, strokeWidth: 0.5, title: `Concept ${c.id} axonometric` });
}
export function envelopeAxo(m: Model, w: number, h: number) {
  return axoSvg(toLocal(m.env!.floors, origin(m), () => 'env'), { width: w, height: h, azimuth: frontAzimuth(m.frontDir), ring: ringLocal(m), footprint: fpLocal(m), strokeWidth: 0.45, palettes: { env: { top: '#f8ece1', wallA: '#e0b391', wallB: '#f0d8c3', stroke: '#c08155' } }, title: 'Permitted envelope axonometric' });
}

function renderHeavy() {
  const m = model;
  if (!m || !m.env || !m.concepts) return;
  const env = m.env;
  src('envelope').setData(floorSlabs(env.floors) as any);
  map.setFilter('ctx-3d', ['!', ['in', ['get', 'osm'], ['literal', replacedBuildings(existing, m.drawn.utmRing, env.footprint.polygons)]]]);
  src('setback').setData(fcOf(env.footprint.polygons.flatMap((poly) => poly.map((r) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ringLL(r) } })))));
  const c = m.concepts.find((x) => x.id === state.concept)!;
  // the top 0.6 m of every storey is drawn as its floor-slab edge: same plates, same areas
  const EDGE = 0.6, plates = floorSlabs(c.floors, (f) => ({ part: f.part })).features;
  src('concept').setData({ type: 'FeatureCollection', features: plates.flatMap((f: any) => [{ ...f, properties: { ...f.properties, top: f.properties.top - EDGE } }, { ...f, properties: { ...f.properties, base: f.properties.top - EDGE, edge: 1 } }]) } as any);
  const p = m.permit;
  const os = requiredOpenSpace({ gfa: Math.min(p.permitted, env.capacity), siteArea: m.a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const stopped = { 'road-plane': `the height-from-road-width rule (B-H1)`, 'height-cap': `the height cap ${p.heightCap ? `${le(p.heightCap.inclusive)} ${p.heightCap.value} m (${p.heightCap.ruleId})` : ''}`, 'empty-footprint': 'the setbacks leaving no footprint', 'max-height': 'the 400 m safety limit' }[env.stoppedBy];
  const geomBinds = env.capacity <= p.permitted;
  $('envOut').innerHTML = `
    <div class="answer">
      <div class="answer-l">Permitted envelope ${provisional(m)}</div>
      <div class="answer-big">${env.floors.length} floors <span class="answer-unit">up to ${fmt(env.maxTop, 1)} m</span></div>
      <p>Growth stops at ${esc(stopped)}. Its floor plates add up to <b>${fmt(env.capacity)} m²</b> — ${geomBinds ? `<b>less</b> than the ${fmt(p.permitted)} m² permitted, so the geometry limits floor area here` : `<b>more</b> than the ${fmt(p.permitted)} m² permitted, so a design must leave part of the envelope empty`}.</p>
    </div>
    <figure class="axo-fig">${envelopeAxo(m, 420, 300)}<figcaption>Envelope drawn from the computed floor plates. Dashed line: 6 m setback.</figcaption></figure>
    <div class="${env.verified ? 'verified' : 'verified bad'}">${icon(env.verified ? 'check' : 'alert')}${env.verified ? 'Every corner of every floor plate re-checked against the 6 m setback and the road-height rule.' : 'Verification failed — do not rely on this envelope.'}</div>
    <div class="stats">
      <div><span>Footprint after 6 m setbacks ${term('setback', '')}</span><b>${fmt(env.footprint.area)} m²</b></div>
      ${m.frontHeight != null ? `<div><span>Allowed height 6 m behind the frontage ${term('height', '')}</span><b>${fmt(m.frontHeight, 1)} m</b></div>` : ''}
      <div><span>Floors × floor-to-floor height</span><b>${env.floors.length} × ${env.floorHeight} m</b></div>
      <div><span>Ground plate vs ground buildings may cover ${term('openspace', '')}</span><b>${fmt(env.groundPlateArea)} / ${fmt(os.maxCoveredFootprint)} m²</b></div>
    </div>
    ${env.groundPlateArea > os.maxCoveredFootprint ? `<p class="dim small">The envelope's ground floor is larger than the open-space rules allow buildings to cover: a design must leave at least ${fmt(os.required)} m² open (${os.binding}). Every concept does.</p>` : ''}
    <h3 class="sec">What shapes it</h3>
    <p>At any point, height ≤ 2 × horizontal distance to the far side of the nearest public road (Reg. 55 ข้อ ๔๔). PlotWise builds the envelope floor by floor: each floor keeps the part of the 6 m-setback footprint that is far enough from every nearby road for that floor's top.</p>
    <div class="facts">${fact('Roads used for the height rule', env.farEdges.map((f) => `${esc(roadShort(f.road))} (${widthText(f.rowWidth)} m)`).join(', ') || '—', chip('mapped', 'BMA widths'))}${fact('Computed in', `${fmt(m.heavyMs ?? 0)} ms`, '', 'Envelope and all concepts, in your browser.')}</div>
    <details class="more"><summary>Assumptions and tolerances (${env.flags.length + 1})</summary>
      ${env.flags.map(flagHtml).join('')}
      <div class="note-row n-missing"><span class="note-id">numerical</span>${chip('missing', 'Tolerance')}<span>Road edges simplified (≤ ${Math.max(0, ...env.farEdges.map((f) => f.simplifyDeviation)).toFixed(2)} m, added back as extra distance) and a ≤ ${(env.footprint.numericalMargin.maxTotal * 1000).toFixed(0)} mm computation margin. Computation tolerances, not legal values.</span></div>
    </details>`;
  renderConcepts();
  renderSummary();
  renderLimits();
  if (state.highlight) highlightRule(state.highlight, false);
}

function floorTable(c: Concept) {
  const by = new Map<number, { part: string; area: number; top: number }>();
  for (const f of c.floors) { const e = by.get(f.index); by.set(f.index, { part: e ? e.part : f.part, area: (e?.area ?? 0) + f.area, top: f.top }); }
  const rows: { from: number; to: number; part: string; area: number; total: number; top: number }[] = [];
  for (const [i, f] of [...by.entries()].sort((x, y) => x[0] - y[0])) {
    const last = rows[rows.length - 1];
    if (last && last.part === f.part && last.to === i - 1 && Math.abs(last.area - f.area) < 1) { last.to = i; last.total += f.area; last.top = f.top; }
    else rows.push({ from: i, to: i, part: f.part, area: f.area, total: f.area, top: f.top });
  }
  return `<table class="tbl"><thead><tr><th>Floors</th><th>Part</th><th class="n">Per floor</th><th class="n">Subtotal</th><th class="n">Top</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.from + 1}${r.to > r.from ? `–${r.to + 1}` : ''}</td><td>${r.part}</td><td class="n">${fmt(r.area)} m²</td><td class="n">${fmt(r.total)} m²</td><td class="n">${fmt(r.top, 1)} m</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="3">Total floor area</td><td class="n">${fmt(c.gfa)} m²</td><td></td></tr></tfoot></table>`;
}

/** Why a concept uses the share of permitted floor area it does: the generator reports what stopped it. */
export function whyShare(c: Concept, permitted: number): string {
  const share = `${fmt((100 * c.gfa) / permitted, 0)} %`;
  const at = `stops it at ${c.storeys} storeys (${fmt(c.height, 1)} m)`;
  if (c.why) return `uses ${share}. ${c.why}`;
  switch (c.stop) {
    case 'no-fit': return 'does not fit on this plot.';
    case 'floor-area': return `uses ${share}. Another full floor would exceed the permitted floor area.`;
    case 'height-cap': return `uses ${share}. The height cap ${at}, before the floor area runs out.`;
    case 'proportions': return `uses ${share}. PlotWise keeps a building no taller than ${CONCEPT_PARAMS.maxSlenderness} times its depth, which ${at}. That is a design choice, not a law.`;
    default: return `uses ${share}. The height-from-road rule ${at}. ${c.id === 'F' ? 'Using the rest would take more or larger towers.' : 'Using the rest would take another building on the plot.'}`;
  }
}

function renderConcepts() {
  const m = model!;
  const cs = m.concepts!;
  const p = m.permit;
  const cnt = (id: string, s: CheckStatus) => m.checks![id].filter((x) => x.status === s).length;
  const c = cs.find((x) => x.id === state.concept)!;
  const items = m.checks![c.id];
  const cmpOpen = !!document.querySelector('#conOut details.cmpall[open]');
  const openItems = new Set([...document.querySelectorAll<HTMLDetailsElement>('#conOut details.ck[open]')].map((d) => d.dataset.ck));
  $('conOut').innerHTML = `
    <div class="cards2">
      ${cs.map((x) => { const on = x.id === state.concept, fits = x.floors.length > 0, fails = cnt(x.id, 'fail'); return `<button type="button" class="ccard${on ? ' on' : ''}${fits ? '' : ' off'}" data-concept="${x.id}" aria-pressed="${on}">
        <div class="ccard-h"><span class="ccard-id">${x.id}</span><span class="ccard-n">${esc(x.name)}</span></div>
        <div class="ccard-fig">${conceptAxo(m, x, 220, 132)}</div>
        ${!fits ? '<div class="ccard-none">Does not fit on this plot</div>' : `<div class="ccard-big">${fmt(x.gfa)} m²</div>
        <div class="bar"><i style="width:${Math.min(100, (100 * x.gfa) / p.permitted)}%"></i></div>
        <div class="ccard-s">${fmt((100 * x.gfa) / p.permitted, 0)} % · ${x.storeys} storeys</div>
        ${fails ? `<div class="ccard-k"><span class="chk k-fail">${icon('cross')}${fails} not met</span></div>` : ''}`}
      </button>`; }).join('')}
    </div>
    <h3 class="sec">${c.id} · ${esc(c.name)}${c.floors.length ? `<span class="ccard-on">${icon('eye')}On map</span>` : ''}</h3>
    ${c.floors.length ? `<div class="why">${icon('info')}<div><p><b>Good for.</b> ${esc(TRADEOFF[c.id].good)}</p><p><b>Trade-off.</b> ${esc(TRADEOFF[c.id].cost)}</p><p><b>How much of the permitted area it uses.</b>${helpBtn('share')} Concept ${c.id} ${esc(whyShare(c, p.permitted))}</p></div></div>` : ''}
    ${c.description ? `<p>${esc(c.description)}</p>` : ''}
    ${c.notes.map((n) => `<div class="note-row n-missing"><span class="note-id">note</span><span>${esc(n)}</span></div>`).join('')}
    <details class="cmpall"${cmpOpen ? ' open' : ''}><summary>Compare all ${cs.length} side by side</summary>
      <div class="tblwrap"><table class="tbl"><thead><tr><th>Concept</th><th class="n">Floor area</th><th class="n">Used</th><th class="n">Storeys</th><th class="n">Height</th><th class="n">Ground</th></tr></thead><tbody>
      ${cs.map((x) => `<tr${x.id === state.concept ? ' class="on"' : ''}><td><b>${x.id}</b> ${esc(x.name)}</td>${x.floors.length ? `<td class="n">${fmt(x.gfa)} m²</td><td class="n">${fmt((100 * x.gfa) / p.permitted, 0)} %</td><td class="n">${x.storeys}</td><td class="n">${fmt(x.height, 1)} m</td><td class="n">${fmt(x.coverage)} m²</td>` : '<td colspan="5" class="dim">does not fit on this plot</td>'}</tr>`).join('')}
      </tbody></table></div>
      ${cs.map((x) => `<p><b>${x.id}</b> ${esc(x.floors.length ? whyShare(x, p.permitted) : x.notes[0])}</p>`).join('')}
    </details>
    ${!c.floors.length ? '' : `<h3 class="sec">Checklist${helpBtn('checklist')} <span class="sec-sub">select an item for what it means and what to verify</span></h3>
    <div class="legend-row">${(['pass', 'fail', 'assumed', 'unverified'] as CheckStatus[]).map((s) => `${checkChip(s)}<span>${{ pass: 'checked and met', fail: 'checked and not met', assumed: 'met only if the stated assumption holds', unverified: 'outside what PlotWise can check' }[s]}</span>`).join('')}</div>
    <div class="checklist">
      ${items.map((x) => { const e = CHECK_EXPLAIN[x.id]; return `<details class="ck ck-${x.status}" data-ck="${x.id}"${openItems.has(x.id) ? ' open' : ''}>
        <summary>${checkChip(x.status)}<span class="ck-l"><b>${esc(x.label)}</b><span class="ck-d">${esc(x.detail)}</span></span><code>${esc(x.ruleId)}</code></summary>
        ${e ? `<div class="ck-body"><p><b>What this means.</b> ${esc(e.means)}</p><p><b>Why it matters.</b> ${esc(e.why)}</p>${e.verify ? `<p class="ck-verify"><b>To verify.</b> ${esc(e.verify)}</p>` : ''}</div>` : ''}
      </details>`; }).join('')}
    </div>
    <details class="more"><summary>Floor-by-floor areas</summary>${floorTable(c)}
      <p class="dim small">Floor area = gross plate area (A-GFA); legal exclusions such as parking are not applied. PlotWise tries tower floors from ${CONCEPT_PARAMS.towerPlates.reduce((a, b) => (a[0] * a[1] < b[0] * b[1] ? a : b)).join(' × ')} to ${CONCEPT_PARAMS.towerPlates[0].join(' × ')} m and slabs ${Math.min(...CONCEPT_PARAMS.slabDepths)}–${Math.max(...CONCEPT_PARAMS.slabDepths)} m deep, at least ${CONCEPT_PARAMS.slabGap} m apart. These are design choices, not legal values.</p></details>`}
    <p class="dim small">Massing studies, not designs: no cores, units, structure or parking. Every floor is cut from the envelope floor at the same level, then re-checked independently.</p>`;
}

function renderLimits() {
  const m = model;
  const flags = m ? allFlags(m) : [];
  const siteFlags: string[] = siteFeat()?.properties.flags ?? [];
  $('limOut').innerHTML = `
    <div class="stage-h"><div class="stage-n">${icon('alert')}</div><div><h2>Caveats</h2><p>Read this before using any figure. These limits apply to every result in PlotWise.</p></div></div>
    <div class="callout co-risk"><div class="co-h">${icon('alert')}<b>Plot boundaries are not legal parcels</b></div><div class="co-b">The example plots are OpenStreetMap land-use outlines, not surveyed title-deed (โฉนด) boundaries. Areas and frontages are measured from those outlines.</div></div>
    <ul class="cav">
      <li><b>Data snapshot 2026-12-09.</b> BMA road widths (ROAD_BMA), BMA zoning (only sub-zone P.3-27 is loaded), OpenStreetMap plots, buildings and stations.</li>
      <li><b>Zoning.</b> Plots outside the loaded P.3-27 data are evaluated as P.3 by assumption; PlotWise says so on the Site step.</li>
      <li><b>Roads inside the plot.</b> Overlap is checked only against roads with an official BMA width. Smaller sois and private lanes without one are not checked.</li>
      <li><b>Station distance.</b> Measured to the mapped station point, not the platform edge the law uses (A-PLATFORM).</li>
      <li><b>Connecting roads.</b> Widths of the roads the access road connects to are unknown; the road tests pass only by assumption (A-CONNECT).</li>
      <li><b>Surroundings.</b> About 96 % of surrounding buildings have no height data; their heights are estimates shown for context only.</li>
      <li><b>Scope.</b> Condominium only. Parking, unit mix, cores, structure, building separation, fire-code details, EIA thresholds and airport or other height controls are not checked.</li>
      <li><b>Legal text.</b> Read from consolidations (the Royal Gazette site refused automated access). Rules marked "Sourced — verify" were seen in one copy only.</li>
    </ul>
    ${siteFlags.length ? `<h3 class="sec">About this example plot</h3>${siteFlags.map((f) => `<div class="note-row n-assumed"><span>${esc(f)}</span></div>`).join('')}` : ''}
    <h3 class="sec">Assumptions in the current result (${flags.length})</h3>
    ${flags.map(flagHtml).join('') || '<p class="dim">—</p>'}
    <h3 class="sec">Terms</h3>
    <dl class="gloss">${Object.values(GLOSSARY).map((g) => `<dt>${esc(g.term)}</dt><dd>${esc(g.text)}</dd>`).join('')}</dl>`;
}

// ---------------------------------------------------------------- site cards
function renderSiteCards() {
  const host = $('siteCards');
  const html = Object.entries(SITE_META).map(([id, s]) => `<button type="button" class="scard${state.site === id ? ' on' : ''}" data-site="${id}" aria-pressed="${state.site === id}">
      <span class="scard-i">${id}</span><span class="scard-t"><b>${esc(s.name)}</b><small>${esc(s.sub)}</small></span></button>`).join('');
  if (host.dataset.html !== html) { host.innerHTML = html; host.dataset.html = html; }
  const mine = state.site === 'draw', drawing = isDrawing();
  $('ownPlot').classList.toggle('on', mine);
  $('bDraw').innerHTML = `${icon('pen')}${drawing ? 'Start again' : mine || own ? 'Draw a new outline' : 'Draw my plot'}`;
  const lead = drawing ? 'Follow the steps on the map. Your figures appear when you close the outline.'
    : mine ? 'This is your plot. Drag its corners on the map to adjust it; every figure follows.'
    : own ? 'Your plot is kept while you look at the examples. <button type="button" class="linkbtn strong" id="bMine">Back to my plot</button>'
    : 'Trace your land on the map, corner by corner, or load its boundary from a file.';
  if ($('ownLead').dataset.html !== lead) { $('ownLead').innerHTML = lead; $('ownLead').dataset.html = lead; }
}

// ---------------------------------------------------------------- map highlight for a rule
/** The station highlight zooms out to a flat map. Afterwards return to the plot in the view the 2D/3D switch shows. */
let flown = false;
function flyBack() {
  if (!flown) return;
  flown = false;
  const r = currentRing();
  if (r && !isDrawing()) frameSite(r);
}
function highlightRule(id: string | null, fly = true) {
  state.highlight = id;
  for (const d of document.querySelectorAll<HTMLElement>('#rulesOut details.rule')) d.classList.toggle('is-hl', d.dataset.rule === id);
  const m = model;
  const h = id ? RULE_HIGHLIGHT[id] : null;
  if (h?.kind !== 'station') flyBack();
  vis('stn-ring', !!(h && h.kind === 'station') || ($<HTMLInputElement>('lyStn')?.checked ?? false));
  applyEmphasis();
  if (!m || !h) { src('hl').setData(empty); $('mapHint').hidden = true; return; }
  const r = m.a.plot.utmRing;
  let feats: Feat[] = [];
  const poly = (rings: Vec2[][]) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings.map(ringLL) } }) as Feat;
  const line = (pts: Vec2[]) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(utmToLonLat) } }) as Feat;
  if (h.kind === 'plot') feats = [poly([r])];
  if (h.kind === 'setback' && m.env) feats = [poly([r, ...m.env.footprint.polygons.flatMap((pp) => pp.map((x) => [...x].reverse() as Vec2[]))])];
  if (h.kind === 'openspace' && m.concepts) { const c = m.concepts.find((x) => x.id === state.concept)!; const g = c.floors.filter((f) => f.index === 0).flatMap((f) => f.polygons.map((pp) => [...pp[0]].reverse() as Vec2[])); const courts = c.floors.filter((f) => f.index === 0).flatMap((f) => f.polygons.flatMap((pp) => pp.slice(1).map((x) => [...x].reverse() as Vec2[]))); feats = [poly([r, ...g]), ...courts.map((x) => poly([x]))]; }
  if (h.kind === 'access') {
    const road = ctx.bma.find((x) => x.id === m.roadId);
    feats = rowBands().filter((f) => f.properties.roadId === m.roadId);
    for (const s of m.a.frontage.sides.filter((s) => s.roadId === m.roadId)) feats.push(line(s.path));
    if (!road) feats = [];
  }
  if (h.kind === 'station') { const st = m.a.stations[0]; const sp = st && ctx.stations.find((s) => s.name === st.name); if (sp) feats = [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: circle(sp.utm, USE_TIERS.stationRadius) } }]; }
  if (h.kind === 'height' && m.env) feats = m.env.farEdges.flatMap((f) => f.segments.map((sg) => line([sg[0], sg[1]])));
  src('hl').setData(fcOf(feats));
  $('mapHint').hidden = false;
  $('mapHint').innerHTML = `<span class="sw" style="background:${C.hl}"></span>${esc(RULE_SHORT[id!] ?? id!)}: ${esc(h.caption)} <button type="button" class="linkbtn" id="hlClear">Clear</button>`;
  $('hlClear').onclick = () => highlightRule(null);
  if (fly && h.kind === 'station') { const pts = (feats[0]?.geometry.coordinates ?? []) as LonLat[]; if (pts.length) { frameBounds(pts, false); flown = true; } }
}

// ---------------------------------------------------------------- report
function openReport() {
  if (!model || !model.env || !model.concepts) { toast('Results are still computing'); return; }
  $('report').innerHTML = renderReport({
    model, siteName: state.site === 'draw' ? 'Your own plot' : `${SITE_META[state.site].name} — ${SITE_META[state.site].sub}`, siteFeat: siteFeat(),
    settings: { gapMode: state.gapMode, stationBoundary: state.stationBoundary, floorHeight: state.floorHeight, road: state.road, rowSource: model.rowSource },
    conceptAxo, envelopeAxo, ruleApplied, whyShare, roadShort, flags: allFlags(model),
  });
  $('report').hidden = false;
  document.body.classList.add('report-open');
  $('report').scrollTop = 0;
  $('rpClose')?.addEventListener('click', closeReport);
  $('rpPrint')?.addEventListener('click', () => window.print());
  ($('rpClose') as HTMLButtonElement | null)?.focus();
}
function closeReport() { $('report').hidden = true; document.body.classList.remove('report-open'); }

// ---------------------------------------------------------------- controls
let framePad = 0; // the tour card covers the right of the map: frame the plot beside it
function frameBounds(ll: LonLat[], tilt = state.is3d) {
  const xs = ll.map((p) => p[0]), ys = ll.map((p) => p[1]);
  const cam = map.cameraForBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 90, bottom: 60, left: 60, right: 60 + framePad } });
  if (cam) map.easeTo({ center: cam.center, zoom: (cam.zoom ?? 16) - (tilt ? (framePad ? 0.6 : 1.2) : 0), pitch: tilt ? 55 : 0, bearing: tilt ? -25 : 0, duration: 650 });
}
const frameSite = (ring: LonLat[]) => frameBounds(ring);
// ---------------------------------------------------------------- the outline: draw, edit, import
/** The user's plot, kept while an example is on the map. `base` is the outline as first drawn or imported. */
let own: { ring: LonLat[]; base: LonLat[] } | null = null;
let base: LonLat[] = []; // what "Reset outline" returns to
let past: LonLat[][] = []; // earlier outlines, for Undo
let shown: LonLat[] = []; // the outline after the last completed edit
let removing = false;
/** What was on the map before drawing started, so Cancel can bring it back. */
let before: { site: string; road: string; ring: LonLat[]; base: LonLat[]; past: LonLat[][] } | null = null;
const same = (a: LonLat[], b: LonLat[]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
const keepOwn = () => { const r = currentRing(); if (state.site === 'draw' && !isDrawing() && r) own = { ring: r, base }; };
function isDrawing() { return draw.enabled && draw.getMode() === 'polygon'; }

function loadSite(id: string) {
  if (id === 'draw') { startDrawing(); return; }
  keepOwn();
  state.site = id;
  state.road = 'auto';
  highlightRule(null);
  placeRing(sites[id].geometry.coordinates[0]);
}
/** Put an outline on the map, ready to edit, and analyse it. */
function placeRing(ring: LonLat[], o: { frame?: boolean; base?: LonLat[]; past?: LonLat[][] } = {}) {
  before = null; removing = false;
  base = o.base ?? ring; past = o.past ?? []; shown = ring;
  draw.setMode('select');
  draw.clear();
  const fid = draw.getFeatureId();
  draw.addFeatures([{ id: fid, type: 'Feature', properties: { mode: 'polygon' }, geometry: { type: 'Polygon', coordinates: [ring] } } as any]);
  draw.selectFeature(fid);
  if (o.frame !== false) frameSite(ring);
  if (state.site === 'draw') own = { ring, base };
  onEdit(true);
  renderBars();
}
function startDrawing() {
  const r = currentRing();
  if (!isDrawing()) { keepOwn(); before = r ? { site: state.site, road: state.road, ring: r, base, past } : null; }
  importMsg('');
  state.site = 'draw'; state.road = 'auto'; removing = false;
  highlightRule(null);
  draw.clear();
  draw.setMode('polygon');
  if (state.tab !== 'site') goTab('site');
  clearTimeout(heavyTimer); gen++; // nothing half-calculated may land on the empty plot
  model = null; plotNow = null; plotProblem = null; renderFast();
  setStale(false);
  document.querySelector('.mapwrap')!.scrollIntoView({ block: 'nearest' }); // on a phone the panel sits below the map
  // corners are placed on a flat map: in the tilted view a click lands metres away from where it seems to
  map.easeTo({ pitch: 0, bearing: 0, zoom: Math.max(map.getZoom(), 16.6), duration: 500 });
  renderBars();
}
function cancelDrawing() {
  const b = before;
  if (!b) { loadSite('M'); return; }
  state.site = b.site; state.road = b.road;
  placeRing(b.ring, { base: b.base, past: b.past });
  toast('Drawing cancelled. Your previous plot is back');
}
const drawn = () => draw.getSnapshot().find((x) => x.geometry.type === 'Polygon' && (x.properties as any).currentlyDrawing);
const cornersPlaced = () => Number((drawn()?.properties as any)?.committedCoordinateCount ?? 0);
/** Close the outline from the Finish button or Enter: exactly the corners placed, without the moving pointer. */
function finishDrawing() {
  const n = cornersPlaced(), f = drawn();
  if (!f || n < 3) return;
  const pts = (f.geometry.coordinates as LonLat[][])[0].slice(0, n);
  placeRing([...pts, pts[0]]);
  toast('Outline closed. Calculating your plot');
}
function undo() {
  if (isDrawing()) { if (cornersPlaced() > 1) draw.undo(); else if (cornersPlaced()) { draw.clear(); draw.setMode('polygon'); } renderBars(); return; }
  const r = past[past.length - 1];
  if (r) placeRing(r, { frame: false, base, past: past.slice(0, -1) });
}
function resetOutline() {
  placeRing(base, { frame: false, base, past: [...past, currentRing() ?? base] });
  toast(state.site === 'draw' ? 'Back to your outline as you first made it' : 'Back to the example outline');
}
/** A finished edit (corner moved or added) becomes one Undo step. */
function edited() {
  const r = currentRing();
  if (!r || same(r, shown)) return;
  past = [...past.slice(-49), shown]; shown = r;
  if (state.site === 'draw') own = { ring: r, base };
  renderBars();
}
function removeCorner(x: number, y: number) {
  const pts = (currentRing() ?? []).slice(0, -1);
  if (pts.length <= 3) { toast('A plot needs at least three corners'); return; }
  const d = pts.map((p) => { const q = map.project(p); return Math.hypot(q.x - x, q.y - y); });
  const i = d.indexOf(Math.min(...d));
  if (d[i] > 18) return;
  const left = pts.filter((_, k) => k !== i);
  const keep = removing && left.length > 3;
  placeRing([...left, left[0]], { frame: false, base, past: [...past, shown] });
  removing = keep; renderBars();
}

/** Instructions while drawing, and the small edit toolbar the rest of the time. */
function renderBars() {
  const drawing = isDrawing(), n = drawing ? cornersPlaced() : 0;
  document.body.classList.toggle('is-drawing', drawing);
  $('drawBar').hidden = !drawing;
  $('editBar').hidden = drawing || state.tab !== 'site' || !currentRing();
  if (drawing) {
    const [title, text] = [
      ['Click the first corner of your land', 'Zoom and drag the map to find it first. Where your land meets a road, follow the edge of the yellow band, not the middle of the road.'],
      ['Now click the next corner', 'Go round the boundary in order, one click per corner.'],
      ['Keep going round the boundary', 'You need at least three corners.'],
      [`${n} corners placed`, 'Add more corners, or click a green dot or Finish to close the outline.'],
    ][Math.min(n, 3)];
    const html = `<div class="db-n">${n ? n : icon('pen')}</div><div class="db-t"><b>${title}</b><span>${text}</span></div>
      <div class="db-b"><button type="button" class="btn sm" data-plot="undo"${n ? '' : ' disabled'}>Undo</button><button type="button" class="btn sm" data-plot="cancel">Cancel</button><button type="button" class="btn sm accent" data-plot="finish"${n >= 3 ? '' : ' disabled'}>Finish</button></div>`;
    if ($('drawBar').dataset.html !== html) { $('drawBar').innerHTML = html; $('drawBar').dataset.html = html; }
    return;
  }
  const r = currentRing();
  const html = `<span class="eb-t">${removing ? 'Click a corner to remove it' : 'Drag a white corner to move it. Click a green dot to add one.'}</span>
    <button type="button" class="btn sm${removing ? ' primary' : ''}" data-plot="remove" aria-pressed="${removing}" title="Then click the corner to delete. Right-click also works.">${removing ? 'Done' : 'Remove corner'}</button>
    <button type="button" class="btn sm" data-plot="undo"${past.length ? '' : ' disabled'} title="Undo the last change to the outline">Undo</button>
    <button type="button" class="btn sm" data-plot="reset" id="bReset"${r && !same(r, base) ? '' : ' disabled'} title="Return to the outline you started from">Reset outline</button>`;
  if ($('editBar').dataset.html !== html) { $('editBar').innerHTML = html; $('editBar').dataset.html = html; }
}
for (const id of ['drawBar', 'editBar']) $(id).addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-plot]')?.dataset.plot;
  if (a === 'undo') undo();
  if (a === 'cancel') cancelDrawing();
  if (a === 'finish') finishDrawing();
  if (a === 'reset') resetOutline();
  if (a === 'remove') { removing = !removing; renderBars(); }
});
map.on('click', (e) => { if (removing && !isDrawing()) removeCorner(e.point.x, e.point.y); });
document.addEventListener('keydown', (e) => {
  const on = e.target as HTMLElement;
  if (!isDrawing() || !$('report').hidden || on.closest('input, select, textarea')) return;
  if (e.key === 'Escape') cancelDrawing();
  if (e.key === 'Enter' && !on.closest('button, a, summary')) finishDrawing(); // Enter on a button presses that button
  if (e.key === 'Backspace') { e.preventDefault(); undo(); }
});
draw.on('change', () => {
  if (isDrawing()) { renderBars(); return; }
  onEdit();
});
draw.on('finish', (_id, c) => {
  if (c.action === 'draw') { // closed by clicking the first corner: the same path as the Finish button
    const r = currentRing();
    if (r) setTimeout(() => { placeRing(r); toast('Outline closed. Calculating your plot'); }, 0);
  } else edited();
});
// the handles are the only way to edit: a click beside the plot must not take them away
draw.on('deselect', () => setTimeout(() => {
  if (isDrawing()) return;
  const f = draw.getSnapshot().find((x) => x.geometry.type === 'Polygon');
  if (f && !(f.properties as any).selected) draw.selectFeature(f.id!);
}, 0));

function importMsg(html: string, ok = false) { const m = $('importMsg'); m.hidden = !html; m.classList.toggle('ok', ok); m.innerHTML = html; }
async function importFile(file: File) {
  if (file.size > 2_000_000) { importMsg(`${icon('alert')}<span><b>${esc(file.name)} was not imported.</b> The file is too large. Export just the one plot boundary.</span>`); return; }
  const res = parseBoundary(await file.text(), dataArea);
  if (!res.ok) { importMsg(`${icon('alert')}<span><b>${esc(file.name)} was not imported.</b> ${esc(res.error)} Your current plot is unchanged.</span>`); return; }
  keepOwn();
  state.site = 'draw'; state.road = 'auto';
  highlightRule(null);
  placeRing(res.ring);
  importMsg(`${icon('check')}<span><b>${esc(file.name)} imported</b> with ${res.ring.length - 1} corners. Check on the map that it sits where your land is. ${res.notes.map(esc).join(' ')}</span>`, true);
}
$('bImport').onclick = () => $('importFile').click();
$<HTMLInputElement>('importFile').onchange = async (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) await importFile(f); };
$('siteCards').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-site]'); if (b) { importMsg(''); loadSite(b.dataset.site!); } });
$('bDraw').onclick = startDrawing;
$('ownLead').addEventListener('click', (e) => { if ((e.target as HTMLElement).id === 'bMine' && own) { const o = own; state.site = 'draw'; state.road = 'auto'; highlightRule(null); placeRing(o.ring, { base: o.base }); } });
$<HTMLSelectElement>('roadSel').onchange = (e) => { state.road = (e.target as HTMLSelectElement).value; onEdit(); };
$<HTMLInputElement>('rowIn').onchange = (e) => {
  const v = Number((e.target as HTMLInputElement).value);
  if (model?.roadId && v > 0) { if (v === model.bmaWidth) state.rowOverride.delete(model.roadId); else { state.rowOverride.set(model.roadId, v); toast(`Using your road width: ${v} m`); } onEdit(); }
};
$<HTMLSelectElement>('gapSel').onchange = (e) => { state.gapMode = (e.target as HTMLSelectElement).value as GapMode; onEdit(true); };
$<HTMLSelectElement>('stnSel').onchange = (e) => { state.stationBoundary = (e.target as HTMLSelectElement).value as StationBoundary; onEdit(true); };
$<HTMLSelectElement>('fhSel').onchange = (e) => { state.floorHeight = Number((e.target as HTMLSelectElement).value); onEdit(true); };

const TABS = ['site', 'rules', 'envelope', 'concepts', 'limits'];
function goTab(t: string, push = true) {
  if (!TABS.includes(t)) return;
  state.tab = t;
  for (const x of document.querySelectorAll<HTMLElement>('[data-tab]')) { x.classList.toggle('on', x.dataset.tab === t); x.setAttribute('aria-selected', String(x.dataset.tab === t)); }
  const idx = STAGES.findIndex((s) => s.id === t);
  for (const x of document.querySelectorAll<HTMLElement>('.steps [data-tab]')) { const i = STAGES.findIndex((s) => s.id === x.dataset.tab); x.classList.toggle('done', idx >= 0 && i < idx); }
  for (const s of document.querySelectorAll<HTMLElement>('.pane')) s.classList.toggle('on', s.dataset.pane === t);
  $('panelScroll').scrollTop = 0;
  $('rowWarn').classList.toggle('compact', t !== 'site'); // full text where the outline is edited
  if (t !== 'site') removing = false;
  if (t === 'envelope' || t === 'concepts') flyBack();
  renderBars();
  const prev = idx > 0 ? STAGES[idx - 1] : null, next = idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
  $('navPrev').hidden = !prev; $('navNext').hidden = !next && t !== 'concepts' && t !== 'limits';
  if (prev) { $('navPrev').dataset.goto = prev.id; $('navPrev').innerHTML = `${icon('left')}${prev.title}`; }
  if (next) { $('navNext').dataset.goto = next.id; $('navNext').innerHTML = `Next: ${next.title}${icon('right')}`; $('navNext').classList.remove('to-report'); }
  else if (t === 'concepts') { $('navNext').dataset.goto = 'report'; $('navNext').innerHTML = `Open the report${icon('doc')}`; $('navNext').classList.add('to-report'); }
  else if (t === 'limits') { $('navNext').dataset.goto = 'site'; $('navNext').innerHTML = `Back to the analysis${icon('right')}`; $('navNext').classList.remove('to-report'); }
  if (t !== 'rules' && state.highlight) highlightRule(null);
  applyEmphasis();
  if (push) history.replaceState(null, '', `${location.pathname}${location.search}#${t}`);
}
document.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const g = el.closest<HTMLElement>('[data-goto]');
  if (g) { e.preventDefault(); if (g.dataset.goto === 'report') openReport(); else goTab(g.dataset.goto!); return; }
  const t = el.closest<HTMLElement>('[data-tab]');
  if (t) { goTab(t.dataset.tab!); return; }
  const cc = el.closest<HTMLElement>('[data-concept]');
  if (cc) { state.concept = cc.dataset.concept as ConceptId; flyBack(); renderHeavy(); toast(model?.concepts?.find((c) => c.id === state.concept)?.floors.length ? `Concept ${state.concept} shown on the map` : `Concept ${state.concept} does not fit on this plot`); return; }
  const hl = el.closest<HTMLElement>('[data-hl]');
  if (hl) { highlightRule(state.highlight === hl.dataset.hl ? null : hl.dataset.hl!); return; }
  const tm = el.closest<HTMLElement>('[data-term]');
  if (tm) { e.preventDefault(); const t = GLOSSARY[tm.dataset.term!]; showPop(tm, { title: t.term, what: t.text }); return; }
  const hp = el.closest<HTMLElement>('[data-help]');
  if (hp) { e.preventDefault(); if (popFor === hp && !$('termPop').hidden) closePop(); else showPop(hp, HELP[hp.dataset.help as HelpKey]); return; }
  if (!el.closest('.termpop')) closePop();
});
// selecting (opening) a rule highlights it on the map
$('rulesOut').addEventListener('click', (e) => {
  const sm = (e.target as HTMLElement).closest('summary');
  const d = sm?.parentElement as HTMLDetailsElement | undefined;
  if (d?.dataset.rule && !d.open && RULE_HIGHLIGHT[d.dataset.rule]) highlightRule(d.dataset.rule);
});
$('bReport').onclick = openReport;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('report').hidden) closeReport(); closePop(); } });

/** One popover for glossary terms and "?" buttons: explains a single control, without the tour. */
let popFor: HTMLElement | null = null;
function closePop() { $('termPop').hidden = true; popFor?.removeAttribute('aria-describedby'); if (popFor?.hasAttribute('aria-expanded')) popFor.setAttribute('aria-expanded', 'false'); popFor = null; }
function showPop(btn: HTMLElement, g: Pick<Info, 'title' | 'what'> & Partial<Info>) {
  closePop();
  const pop = $('termPop');
  const part = (label: string, text?: string) => (text ? `<span class="tp-k">${label}</span><p>${esc(text)}</p>` : '');
  pop.innerHTML = `<b>${esc(g.title)}</b><p>${esc(g.what)}</p>${part('Why it matters', g.why)}${part('What happens', g.effect)}${part('Example', g.example)}`;
  pop.hidden = false;
  popFor = btn;
  btn.setAttribute('aria-describedby', 'termPop');
  if (btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 140))}px`;
  pop.style.top = `${r.bottom + 8 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8}px`;
}
$('panelScroll').addEventListener('scroll', () => { if (popFor?.closest('#panelScroll')) closePop(); }, { passive: true });

let toastTimer: number | undefined;
function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2200);
}

function set3d(on: boolean) {
  state.is3d = on;
  for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) { b.classList.toggle('on', (b.dataset.view === '3d') === on); b.setAttribute('aria-pressed', String((b.dataset.view === '3d') === on)); }
  const r = currentRing();
  if (r) { frameSite(r); return; }
  map.easeTo({ pitch: on ? 55 : 0, bearing: on ? -25 : 0, duration: 600 });
}
for (const b of document.querySelectorAll<HTMLElement>('[data-view]')) b.onclick = () => set3d(b.dataset.view === '3d');
$('bFit').onclick = () => { const r = currentRing(); if (r) frameSite(r); };
const vis = (layer: string, on: boolean) => map.getLayer(layer) && map.setLayoutProperty(layer, 'visibility', on ? 'visible' : 'none');
const LAYERS: Record<string, string[]> = { lyEnv: ['envelope-3d'], lyConcept: ['concept-3d'], lyRoads: ['row-fill', 'row-sel', 'bma-label'], lySetback: ['setback-line'], lyZone: ['zone-line', 'zone-label'], lyStn: ['stn-ring'] };
for (const [id, layers] of Object.entries(LAYERS)) $<HTMLInputElement>(id).onchange = (e) => { for (const l of layers) vis(l, (e.target as HTMLInputElement).checked); };
$<HTMLInputElement>('lyCtx').onchange = (e) => {
  const on = (e.target as HTMLInputElement).checked;
  vis('ctx-3d', on);
  for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion' && !['ctx-3d', 'envelope-3d', 'concept-3d'].includes(l.id)) vis(l.id, !on);
};
$('layersToggle').onclick = () => { const p = $('layers'); const open = p.classList.toggle('open'); $('layersToggle').setAttribute('aria-expanded', String(open)); };
for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion' && !['ctx-3d', 'envelope-3d', 'concept-3d'].includes(l.id)) vis(l.id, false);

if (window.innerWidth < 900) { $('layers').classList.remove('open'); $('layersToggle').setAttribute('aria-expanded', 'false'); }

// ---------------------------------------------------------------- guided tour and Help menu
// The tour runs on the sample plot; snapshot/restore keep the user's own plot, settings and camera safe.
const layerBoxes = () => [...document.querySelectorAll<HTMLInputElement>('#layers input[type=checkbox]')];
const adv = document.querySelector<HTMLDetailsElement>('details.adv')!;
function snapshot(): Snapshot {
  const c = map.getCenter();
  return {
    work: { site: state.site, ring: currentRing(), road: state.road, rows: [...state.rowOverride], gapMode: state.gapMode, stationBoundary: state.stationBoundary, floorHeight: state.floorHeight, concept: state.concept },
    view: {
      tab: state.tab, is3d: state.is3d, layers: Object.fromEntries(layerBoxes().map((b) => [b.id, b.checked])), layersOpen: $('layers').classList.contains('open'), advOpen: adv.open,
      camera: map.isMoving() ? null : { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, // mid-flight: frame the plot instead
    },
  };
}
const sampleState = (): Snapshot => ({
  work: { site: 'M', ring: sites.M.geometry.coordinates[0], road: 'auto', rows: [], gapMode: 'assume-zero', stationBoundary: 'inclusive', floorHeight: 3.2, concept: 'A' },
  view: { tab: 'site', is3d: true, layers: Object.fromEntries(layerBoxes().map((b) => [b.id, b.defaultChecked])), layersOpen: window.innerWidth >= 900, advOpen: false, camera: null },
});
function setLayersOpen(open: boolean) { $('layers').classList.toggle('open', open); $('layersToggle').setAttribute('aria-expanded', String(open)); }
function restore({ work: w, view: v }: Snapshot) {
  const now = snapshot().work;
  const only = (k: keyof Work) => JSON.stringify({ ...now, [k]: null }) === JSON.stringify({ ...w, [k]: null });
  const changed = JSON.stringify(now) !== JSON.stringify(w);
  if (changed) {
    const conceptOnly = only('concept');
    state.concept = w.concept as ConceptId;
    if (conceptOnly) renderHeavy();
    else {
      state.rowOverride = new Map(w.rows); state.gapMode = w.gapMode as GapMode; state.stationBoundary = w.stationBoundary as StationBoundary; state.floorHeight = w.floorHeight;
      $<HTMLSelectElement>('gapSel').value = w.gapMode; $<HTMLSelectElement>('stnSel').value = w.stationBoundary; $<HTMLSelectElement>('fhSel').value = String(w.floorHeight);
      highlightRule(null);
      if (w.ring) { state.site = w.site; state.road = w.road; placeRing(w.ring as LonLat[], { base: w.site === 'draw' ? own?.base : sites[w.site].geometry.coordinates[0] }); } else loadSite('draw');
    }
  }
  for (const b of layerBoxes()) if (b.checked !== v.layers[b.id]) { b.checked = v.layers[b.id]; b.dispatchEvent(new Event('change')); }
  setLayersOpen(v.layersOpen);
  adv.open = v.advOpen;
  if (state.is3d !== v.is3d) set3d(v.is3d);
  if (v.camera) map.jumpTo(v.camera); else { const r = currentRing(); if (r) frameSite(r); }
  if (state.tab !== v.tab) goTab(v.tab);
}
const tour = createTour({
  sample: sampleState, snapshot, restore,
  drawing: () => isDrawing(),
  headline: () => (model?.env && model.concepts && !stale ? { permitted: permittedText(model.permit), limitedBy: esc(model.permit.binding.map((b) => LIMIT_NAME[b] ?? b).join(' and ')), floors: `envelope ${model.env.floors.length} floors` } : null),
  goTab, highlight: (id) => highlightRule(id, false), openReport, closeReport,
  fit: () => { const r = currentRing(); if (r) frameSite(r); },
  makeRoom: (px) => { framePad = px; },
  setLayersOpen, drawOwn: () => loadSite('draw'), toast,
});
function helpMenu(open: boolean) {
  const m = $('helpMenu');
  if (open) {
    const r = resumeStep();
    m.innerHTML = `
      ${r ? `<button type="button" class="hm-main" data-tour-from="${r.id}">Continue the tour <small>step ${r.n} of ${STEPS.length}</small></button>` : ''}
      <button type="button" class="${r ? '' : 'hm-main'}" data-tour-from="">${r ? 'Start the tour again' : 'Take the guided tour'} <small>${STEPS.length} steps</small></button>
      <div class="hm-h">Tour one section</div>
      ${SECTIONS.map((s) => `<button type="button" data-tour-from="${STEPS.find((x) => x.section === s.id)!.id}">${s.title}</button>`).join('')}
      <hr /><button type="button" data-goto="limits">Caveats and terms</button>`;
  }
  m.hidden = !open;
  $('bHelp').setAttribute('aria-expanded', String(open));
}
$('bHelp').onclick = () => { helpMenu(!!$('helpMenu').hidden); if (!$('helpMenu').hidden) $('helpMenu').querySelector('button')!.focus(); };
$('helpMenu').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
  helpMenu(false);
  if (b.dataset.tourFrom !== undefined) { $('bHelp').focus(); tour.start(b.dataset.tourFrom || undefined); }
});
document.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('.helpwrap')) helpMenu(false); });
$('helpMenu').addEventListener('keydown', (e) => { if (e.key === 'Escape') { helpMenu(false); $('bHelp').focus(); } });

(window as any).__app = { map, draw, state, model: () => model, loadSite, onEdit, goTab, highlightRule, openReport, renderHeavy, set3d, tour, snapshot, importFile };
set3d(true);
const q = new URLSearchParams(location.search).get('site');
loadSite(q && (sites[q] || q === 'draw') ? q : 'M');
goTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'site', false);
document.body.classList.add('ready');
tour.startIfNew();
