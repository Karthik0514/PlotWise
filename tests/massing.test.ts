import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';
import { analyseSite, prepareContext, toPermitInput, envelopeRoadsFor } from '../src/engine/site';
import { computeEnvelope } from '../src/engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
import { conceptPodiumTower, conceptTwinSlabs, checklist, largestFloor, CONCEPT_PARAMS } from '../src/engine/concepts';
import { multiPolygonArea, Vec2 } from '../src/engine/geom';
import { utmToLonLat } from '../src/engine/geo';

const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));
const site = (id: string) => fc.features.find((f: any) => f.properties.siteId === id).geometry.coordinates[0];

// hand-drawn plots on the Ratchadaphisek road edge: s metres along the road, t metres into the land
const m = analyseSite(site('M'), ctx), side = m.frontage.sides[0], r = m.plot.utmRing;
const e = [...side.edges].sort((x, y) => m.plot.edges[y].length - m.plot.edges[x].length)[0];
const p = r[e], q = r[(e + 1) % r.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
const u: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len], n: Vec2 = [-u[1], u[0]];
const plot = (pts: number[][]) => { const ll = pts.map(([s, t]) => utmToLonLat([p[0] + u[0] * s + n[0] * (t - 3), p[1] + u[1] * s + n[1] * (t - 3)])); return [...ll, ll[0]]; };
const PLOTS: Record<string, any> = {
  M: site('M'), S2: site('S2'), A: site('A'), B: site('B'),
  rectangle: plot([[2, 1], [62, 1], [62, 95], [2, 95]]), trapezium: plot([[2, 1], [58, 1], [78, 70], [-12, 85]]), skewed: plot([[0, 1], [50, 1], [85, 60], [60, 100], [8, 75]]),
  'L-shape': plot([[0, 1], [40, 1], [40, 45], [90, 45], [90, 95], [0, 95]]), triangle: plot([[0, 1], [62, 1], [20, 95]]), small: plot([[2, 1], [38, 1], [40, 40], [4, 44]]), narrow: plot([[2, 1], [30, 1], [30, 110], [2, 110]]),
};

function run(ring: any) {
  const a = analyseSite(ring, ctx), permit = permittedGfa(toPermitInput(a, 'condo'));
  const cap = permit.heightCap?.ruleId === 'B-R1' ? permit.heightCap : null, R = a.plot.utmRing, setbacks = R.map(() => 6);
  const env = computeEnvelope({ plot: R, setbacks, roads: envelopeRoadsFor(a, ctx), heightCap: cap });
  const os = requiredOpenSpace({ gfa: permit.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const i = a.frontage.sides[0]?.edges[0] ?? a.plot.edges.reduce((x, y) => (y.length > x.length ? y : x)).index, P = R[i], Q = R[(i + 1) % R.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  const input = { plot: R, envelope: env, frontDir: [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L] as Vec2, targetGfa: permit.permittedInclusive ? permit.permitted : permit.permitted - 1, maxCoverage: os.maxCoveredFootprint };
  const concepts = [conceptPodiumTower(input), conceptTwinSlabs(input)];
  const checks = concepts.map((c) => checklist(c, {
    plot: R, setbacks, envelope: env, siteArea: a.plot.area, permitted: permit.permitted, permittedInclusive: permit.permittedInclusive, permittedBinding: permit.binding,
    requiredOpenSpace: (x) => requiredOpenSpace({ gfa: x.gfa, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: x.height >= 23 || x.gfa >= 10000, largestFloorArea: largestFloor(x) }),
    heightCap: cap, access: { status: 'assumed', detail: 'test' }, use: { status: 'pass', detail: 'test' },
  }));
  return { permit, env, os, concepts, checks };
}
const area = (g: any) => multiPolygonArea(g);

describe.each(Object.entries(PLOTS))('concept massing on plot %s', (id, ring) => {
  const x = run(ring), [A, B] = x.concepts, built = x.concepts.filter((c) => c.floors.length);

  it('breaks no check, the permitted area or the coverage limit', () => {
    x.concepts.forEach((c, k) => {
      if (!c.floors.length) return;
      expect(x.checks[k].filter((i) => i.status === 'fail')).toEqual([]);
      expect(c.gfa).toBeLessThanOrEqual(x.permit.permitted);
      expect(c.coverage).toBeLessThanOrEqual(x.os.maxCoveredFootprint);
      for (const f of c.floors) expect(area(polygonClipping.difference(f.polygons as any, x.env.floors[f.index].polygons as any))).toBeLessThan(0.05);
    });
  });
  it('floor areas, storeys and height add up', () => {
    for (const c of built) {
      expect(c.floors.reduce((t, f) => t + area(f.polygons), 0)).toBeCloseTo(c.gfa, 3);
      expect(c.storeys).toBe(c.floors.length);
      expect(c.height).toBe(c.floors[c.floors.length - 1].top);
    }
  });
  it('nothing floats: every floor stands on the floor below', () => {
    for (const c of built) for (let k = 1; k < c.floors.length; k++) expect(area(polygonClipping.difference(c.floors[k].polygons as any, c.floors[k - 1].polygons as any)), `${c.id} floor ${k}`).toBeLessThan(0.05);
  });
  it('A is a podium wider than its one tower', () => {
    if (!A.floors.length) return;
    const pod = A.floors.filter((f) => f.part === 'podium'), tower = A.floors.filter((f) => f.part === 'tower');
    expect(pod.length).toBeGreaterThan(0); expect(pod.length).toBeLessThanOrEqual(CONCEPT_PARAMS.podiumMaxStoreys);
    expect(tower.length).toBeGreaterThan(0);
    expect(tower[0].polygons).toHaveLength(1);
    expect(pod[0].area).toBeGreaterThan(tower[0].area);
  });
  it('B is two separate slabs with the legal spacing or more, or says it does not fit', () => {
    if (!B.floors.length) { expect(B.stop).toBe('no-fit'); expect(B.gfa).toBe(0); expect(B.notes[0]).toBeTruthy(); return; }
    expect(B.floors[0].polygons).toHaveLength(2);
    expect(B.gap!).toBeGreaterThanOrEqual(CONCEPT_PARAMS.slabGap - 1e-6);
  });
  it('uses most of the permitted area where the plot allows it', () => {
    if (['rectangle', 'trapezium', 'skewed', 'L-shape'].includes(id)) for (const c of x.concepts) expect(c.gfa / x.permit.permitted).toBeGreaterThan(0.9);
    if (['M', 'S2', 'A', 'B'].includes(id)) for (const c of x.concepts) expect(c.gfa / x.permit.permitted).toBeGreaterThan(0.7);
  });
});
