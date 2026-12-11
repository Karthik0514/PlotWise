// Concepts C to F: single slab, courtyard, stepped tower, multiple towers.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';
import { analyseSite, prepareContext, toPermitInput, envelopeRoadsFor } from '../src/engine/site';
import { computeEnvelope, allowedHeightAt } from '../src/engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
import { checklist, largestFloor, Concept, CONCEPT_PARAMS } from '../src/engine/concepts';
import { alternativeConcepts, STRATEGY_PARAMS } from '../src/engine/strategies';
import { distPointSegment, multiPolygonArea, Vec2 } from '../src/engine/geom';
import { intersectPolys } from '../src/engine/setback';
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
  'U-shape': plot([[0, 1], [90, 1], [90, 90], [62, 90], [62, 40], [28, 40], [28, 90], [0, 90]]), tiny: plot([[2, 1], [22, 1], [22, 22], [2, 22]]),
};
const area = (g: any) => multiPolygonArea(g);

/** `over` tightens the limits: a lower height cap, less floor area or less ground cover than the real plot has. */
function run(ring: any, over: { cap?: number; target?: number; cover?: number } = {}) {
  const a = analyseSite(ring, ctx), permit = permittedGfa(toPermitInput(a, 'condo')), R = a.plot.utmRing, setbacks = R.map(() => 6);
  const cap = over.cap ? { value: over.cap, inclusive: true, ruleId: 'TEST' } : permit.heightCap?.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: R, setbacks, roads: envelopeRoadsFor(a, ctx), heightCap: cap });
  const os = requiredOpenSpace({ gfa: permit.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const i = a.frontage.sides[0]?.edges[0] ?? a.plot.edges.reduce((x, y) => (y.length > x.length ? y : x)).index, P = R[i], Q = R[(i + 1) % R.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  const permitted = over.target ?? permit.permitted;
  const target = over.target ?? (permit.permittedInclusive ? permitted : permitted - 1), cover = over.cover ?? os.maxCoveredFootprint;
  const t0 = performance.now();
  const concepts = alternativeConcepts({ plot: R, envelope: env, frontDir: [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], targetGfa: target, maxCoverage: cover });
  const ms = performance.now() - t0;
  const checks = concepts.map((c) => checklist(c, {
    plot: R, setbacks, envelope: env, siteArea: a.plot.area, permitted, permittedInclusive: over.target ? true : permit.permittedInclusive, permittedBinding: permit.binding,
    requiredOpenSpace: (x) => requiredOpenSpace({ gfa: x.gfa, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: x.height >= 23 || x.gfa >= 10000, largestFloorArea: largestFloor(x) }),
    heightCap: cap, access: { status: 'assumed', detail: 'test' }, use: { status: 'pass', detail: 'test' },
  }));
  return { R, env, concepts, checks, target, cover, ms };
}
type Run = ReturnType<typeof run>;

/** Everything that must hold for any plot and any limits. */
function verify(x: Run) {
  expect(x.concepts.map((c) => c.id)).toEqual(['C', 'D', 'E', 'F']);
  x.concepts.forEach((c, k) => {
    if (!c.floors.length) { // unavailable: no figures, and a reason in words
      expect([c.stop, c.gfa, c.height, c.storeys, c.coverage]).toEqual(['no-fit', 0, 0, 0, 0]);
      expect(c.notes[0].length).toBeGreaterThan(30);
      return;
    }
    expect(x.checks[k].filter((i) => i.status === 'fail'), c.id).toEqual([]);
    expect(c.gfa).toBeLessThanOrEqual(x.target);
    expect(c.coverage).toBeLessThanOrEqual(x.cover);
    expect(c.floors.reduce((t, f) => t + area(f.polygons), 0)).toBeCloseTo(c.gfa, 3);
    expect(c.storeys).toBe(c.floors.length);
    expect(c.storeys).toBeGreaterThanOrEqual(STRATEGY_PARAMS.minStoreys);
    expect(c.height).toBe(c.floors[c.floors.length - 1].top);
    c.floors.forEach((f, j) => {
      expect(f.index).toBe(j);
      expect(area(polygonClipping.difference(f.polygons as any, x.env.floors[j].polygons as any)), `${c.id} inside the envelope, floor ${j}`).toBeLessThan(0.05);
      if (j) expect(area(polygonClipping.difference(f.polygons as any, c.floors[j - 1].polygons as any)), `${c.id} floor ${j} is supported`).toBeLessThan(0.05);
      for (const poly of f.polygons) for (const ring of poly) for (const v of ring) { // independent of the placement code
        for (let s = 0; s < x.R.length; s++) expect(distPointSegment(v, x.R[s], x.R[(s + 1) % x.R.length])).toBeGreaterThanOrEqual(6 - 1e-6);
        if (x.env.farEdges.length) expect(f.top).toBeLessThanOrEqual(allowedHeightAt(v, x.env.farEdges) + 1e-6);
      }
    });
  });
}
const by = (x: Run, id: string) => x.concepts.find((c) => c.id === id)! as Concept;
const gapBetween = (a: Vec2[], b: Vec2[]) => Math.min(...a.flatMap((v) => b.map((w, i) => distPointSegment(v, w, b[(i + 1) % b.length]))), ...b.flatMap((v) => a.map((w, i) => distPointSegment(v, w, a[(i + 1) % a.length]))));

describe.each(Object.entries(PLOTS))('strategies on plot %s', (id, ring) => {
  const x = run(ring);
  it('respects setbacks, road height, floor area and coverage; areas add up; nothing floats', () => verify(x));
  it('each strategy has its own form', () => {
    const C = by(x, 'C'), D = by(x, 'D'), E = by(x, 'E'), F = by(x, 'F');
    if (C.floors.length) for (const f of C.floors) { expect(f.polygons).toHaveLength(1); expect(f.polygons[0]).toHaveLength(1); expect(f.area).toBeCloseTo(C.floors[0].area, 1); }
    if (D.floors.length) {
      for (const f of D.floors) { expect(f.polygons).toHaveLength(1); expect(f.polygons[0], 'one court').toHaveLength(2); }
      expect(D.gfa).toBeCloseTo(D.storeys * (multiPolygonArea([[D.floors[0].polygons[0][0]]]) - multiPolygonArea([[[...D.floors[0].polygons[0][1]].reverse()]])), 0);
      expect(D.gap!).toBeGreaterThanOrEqual(STRATEGY_PARAMS.courtMin - 1e-6);
      expect(D.gap! / D.height).toBeGreaterThanOrEqual(STRATEGY_PARAMS.courtRatio - 1e-6);
    }
    if (E.floors.length) {
      const tiers = ['lower tier', 'middle tier', 'upper tier'].map((t) => E.floors.filter((f) => f.part === t));
      for (const t of tiers) expect(t.length).toBeGreaterThanOrEqual(STRATEGY_PARAMS.minTierStoreys);
      expect(tiers[0][0].area).toBeGreaterThan(1.3 * tiers[1][0].area); expect(tiers[1][0].area).toBeGreaterThan(1.3 * tiers[2][0].area);
    }
    if (F.floors.length) {
      const g = F.floors[0].polygons;
      expect(g.length).toBeGreaterThanOrEqual(2); expect(g.length).toBeLessThanOrEqual(STRATEGY_PARAMS.maxTowers);
      for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) expect(gapBetween(g[a][0], g[b][0])).toBeGreaterThanOrEqual(CONCEPT_PARAMS.slabGap - 0.01);
    }
  });
});

describe('cutting a shape with a court', () => {
  it('the court survives at every angle (clipper2-js used to lose it)', () => {
    for (let deg = 0; deg < 360; deg += 5) {
      const t = (deg * Math.PI) / 180, w = (x: number, y: number): Vec2 => [668000 + x * Math.cos(t) - y * Math.sin(t), 1518000 + x * Math.sin(t) + y * Math.cos(t)];
      const sq = (a: number, b: number): Vec2[] => [w(a, a), w(b, a), w(b, b), w(a, b)];
      const cut = intersectPolys([[sq(0, 60), sq(18, 42).reverse()]], [[sq(-20, 90)]]);
      expect(cut.map((p) => p.length), `${deg}°`).toEqual([2]);
      expect(multiPolygonArea(cut)).toBeCloseTo(3024, 0);
    }
  });
});

describe('availability', () => {
  it('a tiny plot: all four are unavailable for lack of room', () => {
    for (const c of run(PLOTS.tiny).concepts) { expect(c.floors).toEqual([]); expect(c.notes[0]).toMatch(/not fit|no room/); }
  });
  it('a narrow plot has no room for a courtyard, but takes a slab', () => {
    const x = run(PLOTS.narrow);
    expect(by(x, 'D').notes[0]).toMatch(/does not fit inside the setbacks/);
    expect(by(x, 'C').floors.length).toBeGreaterThan(0);
  });
  it('the main plot takes all four', () => { for (const c of run(PLOTS.M).concepts) expect(c.floors.length, c.id).toBeGreaterThan(0); });
});

describe('constrained envelopes', () => {
  it('a 7 m height cap leaves too few storeys for any of them, and they say so', () => {
    const x = run(PLOTS.M, { cap: 7 }); verify(x);
    for (const c of x.concepts) { expect(c.floors, c.id).toEqual([]); expect(c.notes[0]).toMatch(/height limits/); }
  });
  it('a 15 m cap allows low blocks but no stepped tower', () => {
    const x = run(PLOTS.M, { cap: 15 }); verify(x);
    expect(by(x, 'E').notes[0]).toMatch(/height limits/);
    for (const id of ['C', 'D', 'F']) { expect(by(x, id).height, id).toBeGreaterThan(9); expect(by(x, id).height).toBeLessThanOrEqual(15); }
  });
  it.each([1500, 4000, 12000])('only %d m² permitted: never exceeded', (target) => verify(run(PLOTS.M, { target })));
  it('too little floor area or ground cover is named as the reason', () => {
    for (const c of run(PLOTS.M, { target: 900 }).concepts) { expect(c.floors).toEqual([]); expect(c.notes[0]).toMatch(/permitted floor area/); }
    for (const c of run(PLOTS.M, { cover: 200 }).concepts) { expect(c.floors).toEqual([]); expect(c.notes[0]).toMatch(/open-space rules/); }
  });
  it('all four on the main plot in under a second', () => expect(run(PLOTS.M).ms).toBeLessThan(1000));
});
