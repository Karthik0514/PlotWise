// Candidate report: rules on measured inputs + SVG outline. npx tsx scripts/candidate-report.ts <wayId> <out.svg>
import { readFileSync, writeFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { LonLat, lonLatToUtm } from '../src/engine/geo';
import { analyseSite, prepareContext, toPermitInput } from '../src/engine/site';
import { permittedGfa } from '../src/engine/rules/calc';

const [id, outSvg] = process.argv.slice(2);
const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm', 'utf8')).osm;
const N = new Map<string, LonLat>(osm.node.map((n: any) => [String(n.id), [+n.lon, +n.lat]]));
const T = (e: any) => Object.fromEntries((e.tag ?? []).map((t: any) => [t.k, t.v]));
const C = (w: any) => w.nd.map((r: any) => N.get(String(r.ref))).filter(Boolean) as LonLat[];
const bma = JSON.parse(readFileSync('data/raw/bma_road_p3-27_20261209.geojson', 'utf8')).features.map((f: any) => ({ ...f, properties: { kind: 'bma-road', name: f.properties.ROAD_NAME, rowWidth: f.properties.ROAD_WIDTH ?? null } }));
const stations = osm.node.filter((n: any) => T(n).railway === 'station').map((n: any) => ({ type: 'Feature', properties: { kind: 'station', name: T(n).name, nameEn: T(n)['name:en'] }, geometry: { type: 'Point', coordinates: [+n.lon, +n.lat] } }));
const ctx = prepareContext(bma, stations as any);
const w = osm.way.find((x: any) => String(x.id) === id);
const ring = C(w);
const a = analyseSite(ring, ctx);
const best = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length)[0];
console.log(`way ${id}: area ${a.plot.area.toFixed(1)} m², edges ${a.plot.edges.map((e) => e.length.toFixed(1)).join(' ')}`);
console.log(`frontage ${best?.roadName} ROW ${best?.rowWidth}: ${best?.length.toFixed(1)} m (edges ${best?.edges})`);
const r = permittedGfa(toPermitInput(a, 'condo'));
console.log(`condo: theoretical ${r.theoreticalMax.toFixed(0)}; permitted ${r.permittedInclusive ? '≤' : '<'} ${r.permitted.toFixed(0)}; binding ${r.binding}; height ${r.heightCap ? r.heightCap.value : 'road-plane'}; station ${r.station.status}`);
console.log(`tiers: ${Object.entries(r.tiers).map(([k, t]: any) => `${k}m:${t.status}`).join(' ')}`);
console.log(`limits: ${r.limits.map((l) => `${l.ruleId}=${l.maxGfa ?? '∞'}`).join(' ')}`);
console.log(`flags: ${r.flags.map((f) => f.id).join(', ')}`);

// SVG (UTM metres, north up): plot, ROW band, frontage, nearby buildings, OSM carriageways
const U = a.plot.utmRing;
const cx = U.reduce((s, p) => s + p[0], 0) / U.length, cy = U.reduce((s, p) => s + p[1], 0) / U.length;
const R = 190, S = 800 / (2 * R);
const X = (p: number[]) => `${((p[0] - cx + R) * S).toFixed(1)},${((R - (p[1] - cy)) * S).toFixed(1)}`;
const inView = (g: number[][]) => g.some((p) => Math.abs(p[0] - cx) < R && Math.abs(p[1] - cy) < R);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="860" viewBox="0 0 800 860" font-family="system-ui,sans-serif" font-size="12"><rect width="800" height="800" fill="#f6f7f9"/>`;
for (const b of osm.way) { const t = T(b); if (!t.building) continue; const g = C(b).map(lonLatToUtm); if (g.length > 2 && inView(g)) svg += `<polygon points="${g.map(X).join(' ')}" fill="#d9dde4" stroke="#b9bfca" stroke-width="0.5"/>`; }
for (const rd of ctx.bma) { if (!rd.rowWidth) continue; for (const l of rd.lines) if (inView(l)) svg += `<polyline points="${l.map(X).join(' ')}" fill="none" stroke="#f2b133" stroke-opacity="0.45" stroke-width="${(rd.rowWidth * S).toFixed(1)}" stroke-linejoin="round"/><polyline points="${l.map(X).join(' ')}" fill="none" stroke="#a06d00" stroke-dasharray="6 4" stroke-width="1"/>`; }
for (const o of osm.way) { const t = T(o); if (!t.highway || ['footway', 'steps', 'path', 'corridor'].includes(t.highway) || t.tunnel) continue; const g = C(o).map(lonLatToUtm); if (inView(g)) svg += `<polyline points="${g.map(X).join(' ')}" fill="none" stroke="#7b8494" stroke-width="${t.highway === 'service' ? 0.8 : 1.4}"/>`; }
svg += `<polygon points="${U.map(X).join(' ')}" fill="#2f5bea" fill-opacity="0.22" stroke="#2f5bea" stroke-width="2.5"/>`;
for (const s of a.frontage.sides) svg += `<polyline points="${s.path.map(X).join(' ')}" fill="none" stroke="#1f7a4d" stroke-width="6"/>`;
for (const st of ctx.stations) if (Math.abs(st.utm[0] - cx) < R && Math.abs(st.utm[1] - cy) < R) svg += `<circle cx="${X(st.utm).split(',')[0]}" cy="${X(st.utm).split(',')[1]}" r="7" fill="#b42318" stroke="#fff" stroke-width="2"/><text x="${+X(st.utm).split(',')[0] + 10}" y="${+X(st.utm).split(',')[1] + 4}" fill="#b42318">MRT ${st.name} (station point)</text>`;
svg += `<line x1="20" y1="780" x2="${20 + 50 * S}" y2="780" stroke="#000" stroke-width="2"/><text x="20" y="772">50 m</text><text x="770" y="30" text-anchor="end">N ↑</text>`;
svg += `<text x="12" y="822" font-size="13">OSM way ${id} (land-use outline, NOT a surveyed parcel) · ${a.plot.area.toFixed(0)} m² · frontage ${best?.length.toFixed(1)} m on ${best?.roadName} (BMA ROW ${best?.rowWidth} m)</text>`;
svg += `<text x="12" y="842" fill="#5d6878">blue = plot · green = measured frontage · amber band = BMA centreline ± ROW/2 · grey = OSM buildings / carriageways · snapshot 2026-12-09</text></svg>`;
writeFileSync(outSvg, svg);
console.log('svg →', outSvg);
