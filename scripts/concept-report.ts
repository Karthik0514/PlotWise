// Concepts for all sites: npx tsx scripts/concept-report.ts
import { readFileSync } from 'node:fs';
import { analyseSite, prepareContext, toPermitInput, envelopeRoadsFor } from '../src/engine/site';
import { computeEnvelope } from '../src/engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
import { conceptPodiumTower, conceptTwinSlabs } from '../src/engine/concepts';
const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));
for (const id of ['M', 'S2', 'A']) {
  const a = analyseSite(fc.features.find((f: any) => f.properties.siteId === id).geometry.coordinates[0], ctx);
  const permit = permittedGfa(toPermitInput(a, 'condo'));
  const cap = permit.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads: envelopeRoadsFor(a, ctx), heightCap: cap });
  const os = requiredOpenSpace({ gfa: permit.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const side = a.frontage.sides[0] ?? null;
  let u: [number, number] = [1, 0];
  if (side) { const r = a.plot.utmRing, e = side.edges[0], p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; }
  const target = permit.permittedInclusive ? permit.permitted : permit.permitted - 1;
  for (const gen of [conceptPodiumTower, conceptTwinSlabs]) {
    const t0 = performance.now();
    const c = gen({ plot: a.plot.utmRing, envelope: env, frontDir: u, targetGfa: target, maxCoverage: os.maxCoveredFootprint });
    console.log(`${id} ${c.name}: GFA ${c.gfa.toFixed(0)} / ${permit.permitted.toFixed(0)}, storeys ${c.storeys}, height ${c.height.toFixed(1)}, coverage ${c.coverage.toFixed(0)} (max ${os.maxCoveredFootprint.toFixed(0)}), ${(performance.now() - t0).toFixed(0)} ms | ${c.notes.join(' ')}`);
  }
}
