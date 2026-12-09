// T4 worked results for all four sites: npx tsx scripts/envelope-report.ts
import { readFileSync } from 'node:fs';
import { analyseSite, prepareContext, toPermitInput, envelopeRoadsFor } from '../src/engine/site';
import { computeEnvelope, allowedHeightAt } from '../src/engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));
for (const id of ['M', 'S2', 'A', 'B']) {
  const s = fc.features.find((f: any) => f.properties.kind === 'site' && f.properties.siteId === id);
  const a = analyseSite(s.geometry.coordinates[0], ctx);
  const permit = permittedGfa(toPermitInput(a, 'condo'));
  const roads = envelopeRoadsFor(a, ctx);
  const cap = permit.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads, heightCap: cap });
  const os = requiredOpenSpace({ gfa: Math.min(permit.permitted, env.capacity), siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  // allowed height 6 m inside the midpoint of the main frontage edge
  let front = '';
  const side = a.frontage.sides[0];
  if (side) { const e = side.edges[0]; const r = a.plot.utmRing; const p = r[e], q = r[(e + 1) % r.length]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); const m = [(p[0] + q[0]) / 2 - ((q[1] - p[1]) / L) * 6, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / L) * 6] as [number, number]; front = `allowed height 6 m behind mid-frontage (${side.roadName}): ${allowedHeightAt(m, env.farEdges).toFixed(1)} m`; }
  console.log(`\n== ${id} ${s.properties.label}`);
  console.log(`site ${a.plot.area.toFixed(1)} m² | H1 roads: ${roads.map((r) => `${r.name} ROW ${r.rowWidth} gap ${r.gap?.toFixed(1)}`).join('; ')}`);
  console.log(`footprint (6 m) ${env.footprint.area.toFixed(1)} m² | floors ${env.floors.length} | max top ${env.maxTop.toFixed(1)} m | stopped by ${env.stoppedBy} | ${env.ms.toFixed(1)} ms | verified ${env.verified}`);
  console.log(front);
  console.log(`envelope capacity ${env.capacity.toFixed(0)} m² vs permitted ${permit.permittedInclusive ? '≤' : '<'} ${permit.permitted.toFixed(0)} (${permit.binding}) → achievable ${Math.min(env.capacity, permit.permitted).toFixed(0)} m²`);
  console.log(`ground plate ${env.groundPlateArea.toFixed(0)} m² vs max covered footprint ${os.maxCoveredFootprint.toFixed(0)} m² (open space ${os.required.toFixed(0)} m², ${os.binding})`);
  console.log(`flags: ${env.flags.map((f) => f.id).join(', ')}`);
}
