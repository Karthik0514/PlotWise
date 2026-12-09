// Tag statistics for buildings in the saved OSM snapshot. Usage: node scripts/osm-stats.mjs
import { readFileSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
const osm = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['node', 'way', 'nd', 'tag', 'relation', 'member'].includes(n) }).parse(readFileSync('data/raw/osm_p3-27_20261209.osm', 'utf8')).osm;
const T = (e) => Object.fromEntries((e.tag ?? []).map((t) => [t.k, t.v]));
const ways = osm.way.map((w) => ({ w, t: T(w) }));
const b = ways.filter((x) => x.t.building);
const parts = ways.filter((x) => x.t['building:part']);
const rel = (osm.relation ?? []).map((r) => ({ r, t: T(r) })).filter((x) => x.t.building || x.t['building:part']);
const c = (f) => b.filter(f).length;
console.log({ buildingWays: b.length, withHeight: c((x) => x.t.height), withLevels: c((x) => x.t['building:levels']), withMinHeight: c((x) => x.t.min_height), withName: c((x) => x.t.name), buildingParts: parts.length, buildingRelations: rel.length, relTypes: [...new Set(rel.map((x) => x.t.type))] });
const types = {}; for (const x of b) types[x.t.building] = (types[x.t.building] ?? 0) + 1;
console.log('building=*', Object.entries(types).sort((a, z) => z[1] - a[1]).slice(0, 12));
console.log('height samples', b.filter((x) => x.t.height).slice(0, 12).map((x) => x.t.height));
console.log('levels range', Math.min(...b.filter((x) => x.t['building:levels']).map((x) => +x.t['building:levels'])), Math.max(...b.filter((x) => x.t['building:levels']).map((x) => +x.t['building:levels'])));
console.log('relations sample', rel.slice(0, 3).map((x) => ({ id: x.r.id, t: x.t, members: x.r.member.length })));
