// Candidate search for the main demo plot (reproducible): npx tsx scripts/find-candidates.ts
// Closed OSM ways inside zone พ.3-27, measured with the T1 engine against BMA roads with official ROW width.
import { readFileSync, writeFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { measurePlot, lonLatToUtm, LonLat } from '../src/engine/geo';
import { measureFrontage, RoadLine } from '../src/engine/frontage';

const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag', 'relation', 'member'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm', 'utf8')).osm;
const N = new Map<string, LonLat>(osm.node.map((n: any) => [String(n.id), [+n.lon, +n.lat]]));
const T = (e: any) => Object.fromEntries((e.tag ?? []).map((t: any) => [t.k, t.v]));
const zone = JSON.parse(readFileSync('data/raw/bma_zone_p3-27_wgs84_20261209.geojson', 'utf8')).features[0].geometry.coordinates[0] as LonLat[];
const inZone = (p: LonLat) => { let ins = false; for (let i = 0, j = zone.length - 1; i < zone.length; j = i++) { const [xi, yi] = zone[i], [xj, yj] = zone[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins; } return ins; };
const bmaFc = JSON.parse(readFileSync('data/raw/bma_road_p3-27_20261209.geojson', 'utf8'));
const roads: RoadLine[] = bmaFc.features.map((f: any, i: number) => ({ id: 'bma' + i, name: f.properties.ROAD_NAME, rowWidth: f.properties.ROAD_WIDTH ?? null, lines: (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map((l: LonLat[]) => l.map(lonLatToUtm)) }));

const KEEP = (t: Record<string, string>) => t.amenity === 'parking' || ['brownfield', 'construction', 'greenfield', 'grass', 'commercial', 'retail', 'residential', 'railway'].includes(t.landuse) || t.leisure === 'park' || !!t.building;
const rows: any[] = [];
for (const w of osm.way) {
  const nd = w.nd.map((r: any) => String(r.ref));
  if (nd.length < 4 || nd[0] !== nd[nd.length - 1]) continue;
  const t = T(w);
  if (!KEEP(t)) continue;
  const ring = nd.map((id: string) => N.get(id)).filter(Boolean) as LonLat[];
  if (ring.length !== nd.length) continue; // incomplete
  if (!ring.every(inZone)) continue; // wholly inside พ.3-27
  const m = measurePlot(ring);
  if (m.area < 3000 || m.area > 40000) continue;
  const fr = measureFrontage(m.utmRing, roads);
  const best = Object.values(fr.bestByRoad).sort((a, b) => b.length - a.length)[0];
  if (!best) continue;
  rows.push({ way: +w.id, version: w.version, ts: w.timestamp, tags: Object.entries(t).filter(([k]) => !k.startsWith('addr') && k !== 'source').map(([k, v]) => `${k}=${v}`).join(' '), area: +m.area.toFixed(1), vertices: m.vertexCount, road: best.roadName, row: best.rowWidth, frontage: +best.length.toFixed(1), gap: `${best.gapMin.toFixed(1)}..${best.gapMax.toFixed(1)}`, edges: best.edges.join(',') });
}
rows.sort((a, b) => b.frontage * Math.min(b.row, 30) - a.frontage * Math.min(a.row, 30));
writeFileSync('data/candidates_p3-27.json', JSON.stringify(rows, null, 1));
console.log(`${rows.length} candidates with measured frontage on a BMA road`);
for (const r of rows.slice(0, 25)) console.log(`${r.way}\t${r.area}\t${r.road} ROW${r.row}\tfront ${r.frontage}\tgap ${r.gap}\t${r.tags.slice(0, 90)}`);
