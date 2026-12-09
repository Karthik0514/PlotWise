// T5 bake: saved snapshots → static context layers around the main demo plot.
// Usage: npx tsx scripts/bake-context.ts
// Inputs: data/raw/osm_p3-27_20261209.osm, data/raw/bma_road_p3-27_20261209.geojson,
//         data/raw/bma_zone_p3-27_wgs84_20261209.geojson, data/sites.geojson
// Output: data/context/{buildings,roads,rail,zone}.geojson + manifest.json
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { XMLParser } from 'fast-xml-parser';
import { LonLat, lonLatToUtm } from '../src/engine/geo';
import { Vec2, distPointSegment } from '../src/engine/geom';
import { DEFAULT_LEVELS, LEVEL_HEIGHT_M, foldName, heightOf, parseHeight } from '../src/engine/osm';

export const RADIUS_M = 500; // around the main plot's centroid (clipped by the snapshot bbox)
const Q = 1e7; // quantize lon/lat to 7 decimals (≈ 1.1 cm)
const q = (p: LonLat): LonLat => [Math.round(p[0] * Q) / Q, Math.round(p[1] * Q) / Q];

const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag', 'relation', 'member'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm', 'utf8')).osm;
const bounds = osm.bounds;
const N = new Map<string, LonLat>(osm.node.map((n: any) => [String(n.id), [+n.lon, +n.lat]]));
const T = (e: any): Record<string, string> => Object.fromEntries((e.tag ?? []).map((t: any) => [t.k, t.v]));
const W = new Map<string, any>(osm.way.map((w: any) => [String(w.id), w]));
const coords = (w: any) => w.nd.map((r: any) => N.get(String(r.ref))).filter(Boolean) as LonLat[];

const sites = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const main = sites.features.find((f: any) => f.properties.kind === 'site' && f.properties.role === 'main');
const mainRing: LonLat[] = main.geometry.coordinates[0];
const mainUtm = mainRing.map(lonLatToUtm);
const C: Vec2 = [mainUtm.reduce((s, p) => s + p[0], 0) / mainUtm.length, mainUtm.reduce((s, p) => s + p[1], 0) / mainUtm.length];
// Coverage = 500 m around the main plot's centroid ∪ 150 m around every other site's boundary.
export const SITE_MARGIN_M = 150;
const otherSites: Vec2[][] = sites.features.filter((f: any) => f.properties.kind === 'site' && f.properties.role !== 'main').map((f: any) => f.geometry.coordinates[0].map(lonLatToUtm));
const nearSite = (u: Vec2) => otherSites.some((r) => r.some((p, i) => distPointSegment(u, p, r[(i + 1) % r.length]) <= SITE_MARGIN_M));
const withinU = (u: Vec2) => Math.hypot(u[0] - C[0], u[1] - C[1]) <= RADIUS_M || nearSite(u);
const within = (p: LonLat) => withinU(lonLatToUtm(p));
const lineWithin = (l: LonLat[]) => {
  const u = l.map(lonLatToUtm);
  if (u.some((p, i) => i + 1 < u.length && distPointSegment(C, p, u[i + 1]) <= RADIUS_M)) return true;
  // near another site: sample each segment every 5 m
  for (let i = 0; i + 1 < u.length; i++) { const L = Math.hypot(u[i + 1][0] - u[i][0], u[i + 1][1] - u[i][1]); const k = Math.max(1, Math.ceil(L / 5)); for (let j = 0; j <= k; j++) { const t = j / k; if (nearSite([u[i][0] + t * (u[i + 1][0] - u[i][0]), u[i][1] + t * (u[i + 1][1] - u[i][1])])) return true; } }
  return false;
};

// ---------- buildings (ways + multipolygon relations) ----------
const buildings: any[] = [];
const skipped = { unclosed: 0, incomplete: 0, outside: 0, parts: 0, unparsedHeight: 0 };
const relationWayIds = new Set<string>();
const centroidLL = (r: LonLat[]) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length] as LonLat;
function pushBuilding(id: string, t: Record<string, string>, rings: LonLat[][]) {
  if (!within(centroidLL(rings[0]))) { skipped.outside++; return; }
  if (t.height && parseHeight(t.height) == null) skipped.unparsedHeight++;
  const h = heightOf(t);
  const isMain = mainRing.length && (() => { // building centroid inside the main plot → flagged
    const c = centroidLL(rings[0]); let ins = false;
    for (let i = 0, j = mainRing.length - 1; i < mainRing.length; j = i++) { const [xi, yi] = mainRing[i], [xj, yj] = mainRing[j]; if ((yi > c[1]) !== (yj > c[1]) && c[0] < ((xj - xi) * (c[1] - yi)) / (yj - yi) + xi) ins = !ins; }
    return ins; })();
  buildings.push({ type: 'Feature', id, properties: { osm: id, building: t.building, name: t['name:en'] ?? t.name ?? null, height: Math.round(h.height * 10) / 10, heightSource: h.source, levels: h.levels, onMainPlot: isMain }, geometry: { type: 'Polygon', coordinates: rings.map((r) => r.map(q)) } });
}
for (const r of osm.relation ?? []) {
  const t = T(r);
  if (!(t.building && t.type === 'multipolygon')) continue;
  const outers = r.member.filter((m: any) => m.type === 'way' && m.role === 'outer').map((m: any) => W.get(String(m.ref)));
  const inners = r.member.filter((m: any) => m.type === 'way' && m.role === 'inner').map((m: any) => W.get(String(m.ref)));
  r.member.forEach((m: any) => relationWayIds.add(String(m.ref)));
  if (outers.some((w: any) => !w) || outers.length !== 1) { skipped.incomplete++; continue; } // only single-outer relations handled
  const outer = coords(outers[0]);
  const holes = inners.filter(Boolean).map(coords).filter((h: LonLat[]) => h.length >= 4);
  pushBuilding(`r${r.id}`, t, [outer, ...holes]);
}
for (const w of osm.way) {
  const t = T(w);
  if (t['building:part']) { skipped.parts++; continue; }
  if (!t.building || relationWayIds.has(String(w.id))) continue;
  const nd = w.nd.map((x: any) => String(x.ref));
  if (nd[0] !== nd[nd.length - 1] || nd.length < 4) { skipped.unclosed++; continue; }
  const ring = coords(w);
  if (ring.length !== nd.length) { skipped.incomplete++; continue; }
  pushBuilding(`w${w.id}`, t, [ring]);
}

// ---------- roads with BMA ROW join ----------
const bmaRaw = JSON.parse(readFileSync('data/raw/bma_road_p3-27_20261209.geojson', 'utf8'));
const bma = bmaRaw.features.map((f: any) => ({ name: f.properties.ROAD_NAME as string, key: foldName(f.properties.ROAD_NAME), row: f.properties.ROAD_WIDTH as number | null, lines: (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map((l: LonLat[]) => l.map(lonLatToUtm)) as Vec2[][] }));
const meanDist = (pts: Vec2[], lines: Vec2[][]) => pts.reduce((s, p) => { let m = Infinity; for (const l of lines) for (let i = 0; i + 1 < l.length; i++) m = Math.min(m, distPointSegment(p, l[i], l[i + 1])); return s + m; }, 0) / pts.length;
export const JOIN_MAX_MEAN_DIST_M = 30;
const roads: any[] = [];
const joinStats = { joined: 0, nameNoBma: 0, nameTooFar: 0, unnamed: 0, bmaWidthNull: 0 };
const SKIP_HW = new Set(['footway', 'steps', 'path', 'cycleway', 'corridor', 'elevator', 'platform', 'pedestrian', 'proposed', 'construction']);
for (const w of osm.way) {
  const t = T(w);
  if (!t.highway || SKIP_HW.has(t.highway)) continue;
  const line = coords(w);
  if (line.length < 2 || !lineWithin(line)) continue;
  let rowWidth: number | null = null, rowSource: string | null = null, bmaName: string | null = null, joinDist: number | null = null;
  const key = foldName(t.name);
  if (!key) joinStats.unnamed++;
  else {
    const cands = bma.filter((b: any) => b.key === key);
    if (!cands.length) joinStats.nameNoBma++;
    else {
      const u = line.map(lonLatToUtm);
      const best = cands.map((b: any) => ({ b, d: meanDist(u, b.lines) })).sort((a: any, z: any) => a.d - z.d)[0];
      if (best.d > JOIN_MAX_MEAN_DIST_M) joinStats.nameTooFar++;
      else if (best.b.row == null) { joinStats.bmaWidthNull++; bmaName = best.b.name; joinDist = best.d; }
      else { rowWidth = best.b.row; rowSource = 'BMA ROAD_BMA ROAD_WIDTH (name + proximity join)'; bmaName = best.b.name; joinDist = best.d; joinStats.joined++; }
    }
  }
  roads.push({ type: 'Feature', id: `w${w.id}`, properties: { osm: `w${w.id}`, highway: t.highway, name: t.name ?? null, nameEn: t['name:en'] ?? null, lanes: t.lanes ?? null, oneway: t.oneway ?? null, layer: t.layer ? +t.layer : 0, bridge: !!t.bridge, tunnel: !!t.tunnel, rowWidth, rowSource, bmaName, joinMeanDist: joinDist == null ? null : Math.round(joinDist * 10) / 10 }, geometry: { type: 'LineString', coordinates: line.map(q) } });
}

// ---------- rail ----------
const rail: any[] = [];
for (const n of osm.node) {
  const t = T(n);
  const kind = t.railway === 'station' ? 'station' : t.railway === 'subway_entrance' ? 'entrance' : null;
  if (!kind) continue;
  const p: LonLat = [+n.lon, +n.lat];
  rail.push({ type: 'Feature', id: `n${n.id}`, properties: { osm: `n${n.id}`, kind, name: t.name ?? null, nameEn: t['name:en'] ?? null, ref: t.ref ?? null, note: kind === 'station' ? 'station point — NOT the platform edge (CP56 ข้อ ๓๗)' : null }, geometry: { type: 'Point', coordinates: q(p) } });
}
for (const w of osm.way) {
  const t = T(w);
  if (!['subway', 'rail', 'light_rail', 'monorail'].includes(t.railway)) continue;
  const line = coords(w);
  if (!lineWithin(line)) continue;
  rail.push({ type: 'Feature', id: `w${w.id}`, properties: { osm: `w${w.id}`, kind: 'line', railway: t.railway, name: t['name:en'] ?? t.name ?? null, tunnel: !!t.tunnel, layer: t.layer ? +t.layer : 0 }, geometry: { type: 'LineString', coordinates: line.map(q) } });
}

// ---------- zone ----------
const zoneRaw = JSON.parse(readFileSync('data/raw/bma_zone_p3-27_wgs84_20261209.geojson', 'utf8'));
const zone = { type: 'FeatureCollection', features: zoneRaw.features.map((f: any) => ({ type: 'Feature', properties: { ...f.properties, source: 'BMA GI_Platform/BMAGI_Planing/MapServer/1, 2026-12-09' }, geometry: { type: f.geometry.type, coordinates: f.geometry.coordinates.map((r: LonLat[]) => r.map(q)) } })) };

// ---------- write ----------
mkdirSync('data/context', { recursive: true });
const meta = { generated: 'scripts/bake-context.ts', snapshot: '2026-12-09', center: 'centroid of main demo plot (OSM way 1186828132)', radiusM: RADIUS_M, otherSitesMarginM: SITE_MARGIN_M, snapshotBounds: bounds, crs: 'EPSG:4326 lon/lat, 7 decimals', license: 'OSM © OpenStreetMap contributors (ODbL); BMA © Bangkok Metropolitan Administration', assumptions: { 'A-LEVELH': `storey height ${LEVEL_HEIGHT_M} m for building:levels`, 'A-HEIGHT-EST': `untagged buildings: ${DEFAULT_LEVELS} storeys × ${LEVEL_HEIGHT_M} m = ${DEFAULT_LEVELS * LEVEL_HEIGHT_M} m (estimate, not data)` } };
const files: Record<string, any> = {
  buildings: { type: 'FeatureCollection', meta, features: buildings },
  roads: { type: 'FeatureCollection', meta, features: roads },
  rail: { type: 'FeatureCollection', meta, features: rail },
  zone,
};
const manifest: any = { ...meta, files: {}, counts: {}, heightSources: {}, skipped, joinStats };
let totalGz = 0;
for (const [k, v] of Object.entries(files)) {
  const s = JSON.stringify(v);
  writeFileSync(`data/context/${k}.geojson`, s);
  const gz = gzipSync(s).length;
  totalGz += gz;
  manifest.files[k] = { bytes: statSync(`data/context/${k}.geojson`).size, gzipBytes: gz, features: v.features.length };
}
manifest.totalGzipBytes = totalGz;
for (const b of buildings) manifest.heightSources[b.properties.heightSource] = (manifest.heightSources[b.properties.heightSource] ?? 0) + 1;
manifest.counts = { buildings: buildings.length, roads: roads.length, roadsWithRow: roads.filter((r) => r.properties.rowWidth != null).length, stations: rail.filter((r) => r.properties.kind === 'station').length, entrances: rail.filter((r) => r.properties.kind === 'entrance').length, railLines: rail.filter((r) => r.properties.kind === 'line').length, buildingsOnMainPlot: buildings.filter((b) => b.properties.onMainPlot).length };
writeFileSync('data/context/manifest.json', JSON.stringify(manifest, null, 1));
console.log(JSON.stringify({ counts: manifest.counts, heightSources: manifest.heightSources, skipped, joinStats, files: manifest.files, totalGzipKB: +(totalGz / 1024).toFixed(1) }, null, 1));
const joined = new Map<string, Set<string>>();
for (const r of roads) if (r.properties.rowWidth != null) { const k = `${r.properties.bmaName} → ROW ${r.properties.rowWidth}`; joined.set(k, (joined.get(k) ?? new Set()).add(r.properties.highway)); }
console.log([...joined.entries()].map(([k, v]) => `${k} [${[...v].join(',')}]`).join('\n'));
