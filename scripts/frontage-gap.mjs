// Diagnostic: which mapped OSM features lie between each site outline and its arterial (T1).
// Usage: node scripts/frontage-gap.mjs
import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node','way','nd','tag'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm','utf8')).osm;
const N = new Map(osm.node.map((n) => [String(n.id), [+n.lon, +n.lat]]));
const T = (e) => Object.fromEntries((e.tag ?? []).map((t) => [t.k, t.v]));
const C = (w) => w.nd.map((r) => N.get(String(r.ref))).filter(Boolean);
const k = [111320 * Math.cos(13.72 * Math.PI / 180), 110574];
const xy = (p, o) => [(p[0] - o[0]) * k[0], (p[1] - o[1]) * k[1]];
const cross = (p1, p2, q1, q2) => { const o = (a, b, c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); return o(q1,q2,p1)*o(q1,q2,p2) < 0 && o(p1,p2,q1)*o(p1,p2,q2) < 0; };
function closest(ring, line, o) { let best = null; for (const p of ring) { const P = xy(p, o); for (let i = 0; i + 1 < line.length; i++) { const a = xy(line[i], o), b = xy(line[i+1], o); const dx = b[0]-a[0], dy = b[1]-a[1]; const t = Math.max(0, Math.min(1, ((P[0]-a[0])*dx+(P[1]-a[1])*dy)/(dx*dx+dy*dy))); const Q = [a[0]+t*dx, a[1]+t*dy]; const d = Math.hypot(P[0]-Q[0], P[1]-Q[1]); if (!best || d < best.d) best = { d, P, Q }; } } return best; }
for (const [site, road] of [[500230825, 820345538], [1186804687, 481971013]]) {
  const sw = osm.way.find((w) => +w.id === site), rw = osm.way.find((w) => +w.id === road);
  const ring = C(sw), o = ring[0];
  const c = closest(ring, C(rw), o);
  console.log(`site ${site} → road ${road}: ${c.d.toFixed(1)} m`);
  for (const w of osm.way) { if (+w.id === site || +w.id === road) continue; const g = C(w).map((p) => xy(p, o)); let hit = false; for (let i = 0; i + 1 < g.length && !hit; i++) hit = cross(c.P, c.Q, g[i], g[i+1]); if (hit) { const t = T(w); console.log('  crosses', w.id, JSON.stringify(Object.fromEntries(Object.entries(t).filter(([k]) => /building|landuse|highway|amenity|name|barrier|leisure|parking|service|levels/.test(k))))); } }
}
