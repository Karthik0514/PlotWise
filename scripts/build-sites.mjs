// Reproducible extraction: data/raw/* (dated snapshots) → data/sites.geojson.
// Usage: node scripts/build-sites.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';

const RAW = 'data/raw/';
// role: 'main' = adopted demo plot (provisional, 2026-12-09); 'secondary' = different binding rule;
// 'historical' = research examples kept unchanged (no arterial frontage on the mapped outline).
const SITES = [
  { id: 'M', osmWay: 1186828132, role: 'main', label: 'Main demo plot — Ratchadaphisek frontage, near MRT QSNCC',
    flags: ['GAP-2.2: boundary runs 2.2–2.3 m behind the BMA ROW edge (centreline ± 20 m); counted as frontage within ±3 m tolerance — not verified on site', 'A-CONNECT', 'A-STRIP', 'A-PLATFORM', 'EXISTING: 3 mapped buildings (one 16 storeys) — demo assumes hypothetical redevelopment'] },
  { id: 'S2', osmWay: 1186804678, role: 'secondary', label: 'Secondary example — construction site on Duang Phithak (ROW 13 m)',
    flags: ['A-CONNECT', 'A-STRIP', 'A-PLATFORM', 'Demonstrates Reg. 33 (B-R1) as the binding rule: ≤ 30,000 m²'] },
  { id: 'A', osmWay: 500230825, role: 'historical', label: 'Site A (historical) — car park behind Rama IV',
    flags: ['NO-FRONTAGE: mapped outline is 25.7 m from Rama IV ROW edge (A Square between)'] },
  { id: 'B', osmWay: 1186804687, role: 'historical', label: 'Site B (historical) — vacant land near MRT',
    flags: ['NO-FRONTAGE: mapped outline is 12.7 m from Ratchadaphisek ROW edge'] },
];
const NEAR_M = 250; // roads within this distance of a site are kept

const xml = readFileSync(RAW + 'osm_p3-27_20261209.osm', 'utf8');
const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag', 'relation', 'member'].includes(n) }).parse(xml).osm;
const nodes = new Map(osm.node.map((n) => [String(n.id), [+n.lon, +n.lat]]));
const tags = (e) => Object.fromEntries((e.tag ?? []).map((t) => [t.k, t.v]));
const coords = (w) => w.nd.map((r) => nodes.get(String(r.ref))).filter(Boolean);

const mPerDeg = (lat) => [111320 * Math.cos((lat * Math.PI) / 180), 110574];
function minDist(a, b) { // crude planar min vertex/segment distance, metres (selection only)
  const [kx, ky] = mPerDeg(a[0][1]);
  let m = Infinity;
  for (const p of a) for (let i = 0; i + 1 < b.length; i++) {
    const [x, y] = [(p[0] - b[i][0]) * kx, (p[1] - b[i][1]) * ky];
    const [dx, dy] = [(b[i + 1][0] - b[i][0]) * kx, (b[i + 1][1] - b[i][1]) * ky];
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(x - t * dx, y - t * dy));
  }
  return m;
}

const features = [];
for (const s of SITES) {
  const way = osm.way.find((w) => +w.id === s.osmWay);
  if (!way) throw new Error('missing way ' + s.osmWay);
  const ring = coords(way);
  features.push({ type: 'Feature', properties: { kind: 'site', siteId: s.id, role: s.role, label: s.label, flags: s.flags, source: `OSM way ${s.osmWay} v${way.version} (${way.timestamp})`, osmTags: tags(way), boundaryStatus: 'OSM land-use outline — NOT a surveyed title-deed parcel' }, geometry: { type: 'Polygon', coordinates: [ring] } });
  s.ring = ring;
}
// OSM highways near either site (carriageway centrelines, no official width)
for (const w of osm.way) {
  const t = tags(w);
  if (!t.highway || ['footway', 'steps', 'path', 'cycleway', 'corridor', 'elevator', 'platform', 'pedestrian'].includes(t.highway)) continue;
  const line = coords(w);
  if (line.length < 2) continue;
  const near = SITES.filter((s) => minDist(s.ring, line) <= NEAR_M).map((s) => s.id);
  if (!near.length) continue;
  features.push({ type: 'Feature', properties: { kind: 'osm-road', osmWay: +w.id, name: t.name ?? null, nameEn: t['name:en'] ?? null, highway: t.highway, lanes: t.lanes ?? null, width: t.width ?? null, oneway: t.oneway ?? null, nearSites: near, source: 'OSM 2026-12-09' }, geometry: { type: 'LineString', coordinates: line } });
}
// BMA road centrelines with official ROW width
const bma = JSON.parse(readFileSync(RAW + 'bma_road_p3-27_20261209.geojson', 'utf8'));
for (const f of bma.features) {
  const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
  const near = SITES.filter((s) => lines.some((l) => minDist(s.ring, l) <= NEAR_M)).map((s) => s.id);
  if (!near.length) continue;
  const p = f.properties;
  features.push({ type: 'Feature', properties: { kind: 'bma-road', name: p.ROAD_NAME, rowWidth: p.ROAD_WIDTH ?? null, roadClass: p.ROAD_TYPE_1 ?? null, nearSites: near, source: 'BMA ROAD/ROAD_BMA layer 0, queried 2026-12-09' }, geometry: f.geometry });
}
// Stations: OSM nodes/ways tagged railway=station / public_transport=station (proxy only)
for (const n of osm.node) {
  const t = tags(n);
  if (t.railway === 'station' || (t.public_transport === 'station' && t.subway === 'yes') || t.railway === 'subway_entrance') {
    features.push({ type: 'Feature', properties: { kind: t.railway === 'subway_entrance' ? 'station-entrance' : 'station', osmNode: +n.id, name: t.name ?? null, nameEn: t['name:en'] ?? null, note: 'station point/entrance — NOT the platform edge required by CP56 clause 37' }, geometry: { type: 'Point', coordinates: [+n.lon, +n.lat] } });
  }
}
const fc = { type: 'FeatureCollection', name: 'GM T1 sites', crs_note: 'WGS84 lon/lat (EPSG:4326); measurements use geodesic + UTM 47N (EPSG:32647)', generated: 'scripts/build-sites.mjs from data/raw/*_20261209', license: 'OSM features © OpenStreetMap contributors, ODbL; BMA features © Bangkok Metropolitan Administration', features };
writeFileSync('data/sites.geojson', JSON.stringify(fc));
const count = (k) => features.filter((f) => f.properties.kind === k).length;
console.log({ sites: count('site'), osmRoads: count('osm-road'), bmaRoads: count('bma-road'), stations: count('station'), entrances: count('station-entrance') });
for (const f of features.filter((f) => f.properties.kind === 'bma-road')) console.log('BMA', f.properties.nearSites.join(''), f.properties.name, f.properties.rowWidth);
for (const f of features.filter((f) => f.properties.kind === 'osm-road' && ['primary', 'secondary', 'tertiary', 'trunk', 'residential', 'unclassified', 'service'].includes(f.properties.highway) && f.properties.name)) console.log('OSM', f.properties.nearSites.join(''), f.properties.highway, f.properties.name, f.properties.nameEn ?? '', f.properties.lanes ?? '');
for (const f of features.filter((f) => f.properties.kind.startsWith('station'))) console.log('STN', f.properties.kind, f.properties.nameEn ?? f.properties.name);
