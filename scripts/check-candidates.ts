// Detail check of candidate plots: npx tsx scripts/check-candidates.ts <wayId> ...
import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { measurePlot, lonLatToUtm, utmToLonLat, LonLat } from '../src/engine/geo';
import { measureFrontage, RoadLine } from '../src/engine/frontage';
import { Vec2, distPointSegment } from '../src/engine/geom';

const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag', 'relation', 'member'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm', 'utf8')).osm;
const N = new Map<string, LonLat>(osm.node.map((n: any) => [String(n.id), [+n.lon, +n.lat]]));
const T = (e: any) => Object.fromEntries((e.tag ?? []).map((t: any) => [t.k, t.v]));
const C = (w: any) => w.nd.map((r: any) => N.get(String(r.ref))).filter(Boolean) as LonLat[];
const bma = JSON.parse(readFileSync('data/raw/bma_road_p3-27_20261209.geojson', 'utf8'));
const roads: RoadLine[] = bma.features.map((f: any, i: number) => ({ id: 'bma' + i, name: f.properties.ROAD_NAME, rowWidth: f.properties.ROAD_WIDTH ?? null, lines: (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map((l: LonLat[]) => l.map(lonLatToUtm)) }));
const stations = osm.node.filter((n: any) => T(n).railway === 'station').map((n: any) => ({ name: T(n)['name:en'] ?? T(n).name, p: lonLatToUtm([+n.lon, +n.lat]) }));
const pip = (p: Vec2, r: Vec2[]) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) ins = !ins; } return ins; };
const cross = (p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2) => { const o = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return o(q1, q2, p1) * o(q1, q2, p2) < 0 && o(p1, p2, q1) * o(p1, p2, q2) < 0; };

for (const id of process.argv.slice(2)) {
  const w = osm.way.find((x: any) => String(x.id) === id);
  const m = measurePlot(C(w));
  const fr = measureFrontage(m.utmRing, roads);
  const best = Object.values(fr.bestByRoad).sort((a, b) => b.length - a.length)[0];
  const ring = m.utmRing;
  // buildings with centroid inside the plot
  const inside: string[] = [];
  for (const b of osm.way) { const t = T(b); if (!t.building || String(b.id) === id) continue; const g = C(b).map(lonLatToUtm); if (g.length < 3) continue; const c: Vec2 = [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length]; if (pip(c, ring)) inside.push(`${b.id}${t.name ? ' ' + (t['name:en'] ?? t.name) : ''}${t['building:levels'] ? ' L' + t['building:levels'] : ''}`); }
  // what lies between frontage midpoint and the road centreline (perpendicular probe)
  const mid = best.path[Math.floor(best.path.length / 2)];
  const road = roads.find((r) => r.id === best.roadId)!;
  let q: Vec2 = mid, dmin = Infinity;
  for (const l of road.lines) for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1]; const dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((mid[0] - a[0]) * dx + (mid[1] - a[1]) * dy) / (dx * dx + dy * dy))); const qq: Vec2 = [a[0] + t * dx, a[1] + t * dy]; const d = Math.hypot(mid[0] - qq[0], mid[1] - qq[1]); if (d < dmin) { dmin = d; q = qq; } }
  const between: string[] = [];
  for (const o of osm.way) { if (String(o.id) === id) continue; const g = C(o).map(lonLatToUtm); for (let i = 0; i + 1 < g.length; i++) if (cross(mid, q, g[i], g[i + 1])) { const t = T(o); const k = Object.entries(t).filter(([k]) => /^(building|landuse|highway|amenity|barrier|name:en|leisure|railway|tunnel|layer)$/.test(k)).map(([k, v]) => `${k}=${v}`).join(' '); between.push(`${o.id} ${k || '(untagged)'}`); break; } }
  const st = stations.map((s: any) => ({ name: s.name, d: Math.min(...ring.map((_, i) => distPointSegment(s.p, ring[i], ring[(i + 1) % ring.length]))) })).sort((a: any, b: any) => a.d - b.d);
  const c = utmToLonLat([ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]);
  console.log(`\n== way ${id} v${w.version} ${w.timestamp} ${JSON.stringify(T(w))}`);
  console.log(`centre ${c[1].toFixed(5)},${c[0].toFixed(5)} | area ${m.area.toFixed(1)} m² | ${m.vertexCount} vertices | perimeter ${m.perimeter.toFixed(1)}`);
  console.log(`frontage: ${best.roadName} ROW ${best.rowWidth} m — ${best.length.toFixed(1)} m on edges ${best.edges} (gap ${best.gapMin.toFixed(2)}..${best.gapMax.toFixed(2)}); centreline ${dmin.toFixed(1)} m from mid-frontage`);
  console.log(`all sides: ${fr.sides.map((s) => `${s.roadName}/${s.length.toFixed(1)}`).join('; ')}`);
  console.log(`stations (boundary→point): ${st.map((s: any) => `${s.name} ${s.d.toFixed(0)}`).join(', ')}`);
  console.log(`buildings inside (${inside.length}): ${inside.slice(0, 8).join(' | ')}`);
  console.log(`crossed between mid-frontage and centreline: ${between.join(' | ') || 'nothing'}`);
}
