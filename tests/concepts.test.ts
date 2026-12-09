import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';
import { analyseSite, prepareContext, toPermitInput, envelopeRoadsFor } from '../src/engine/site';
import { computeEnvelope, allowedHeightAt } from '../src/engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../src/engine/rules/calc';
import { conceptPodiumTower, conceptTwinSlabs, checklist, largestFloor, Concept, ChecklistContext } from '../src/engine/concepts';
import { distPointSegment, multiPolygonArea, Vec2 } from '../src/engine/geom';

const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));

function setup(id: string) {
  const a = analyseSite(fc.features.find((f: any) => f.properties.siteId === id).geometry.coordinates[0], ctx);
  const permit = permittedGfa(toPermitInput(a, 'condo'));
  const cap = permit.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads: envelopeRoadsFor(a, ctx), heightCap: cap });
  const os = requiredOpenSpace({ gfa: permit.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  let u: Vec2 = [1, 0];
  const side = a.frontage.sides[0];
  if (side) { const r = a.plot.utmRing, e = side.edges[0], p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; }
  const input = { plot: a.plot.utmRing, envelope: env, frontDir: u, targetGfa: permit.permittedInclusive ? permit.permitted : permit.permitted - 1, maxCoverage: os.maxCoveredFootprint };
  const cctx: ChecklistContext = {
    plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), envelope: env, siteArea: a.plot.area,
    permitted: permit.permitted, permittedInclusive: permit.permittedInclusive, permittedBinding: permit.binding,
    requiredOpenSpace: (c) => requiredOpenSpace({ gfa: c.gfa, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: c.height >= 23 || c.gfa >= 10000, largestFloorArea: largestFloor(c) }),
    heightCap: cap, access: { status: 'assumed', detail: 'test' }, use: { status: 'pass', detail: 'test' },
  };
  return { a, permit, env, os, input, cctx, A: conceptPodiumTower(input), B: conceptTwinSlabs(input) };
}

const inside = (c: Concept, env: ReturnType<typeof setup>['env']) => {
  // every concept floor lies within the envelope plate of the same floor (≤ mm-rounding sliver)
  for (const fl of c.floors) {
    const plate = env.floors[fl.index];
    expect(plate, `floor ${fl.index} exists in envelope`).toBeDefined();
    expect(plate.top).toBe(fl.top);
    const out = polygonClipping.difference(fl.polygons as any, plate.polygons as any);
    expect(multiPolygonArea(out as any)).toBeLessThan(0.05);
  }
};

describe('Concepts on the main plot M', () => {
  const s = setup('M');
  it('two distinct concepts (different massing, height and coverage)', () => {
    expect(s.A.name).not.toBe(s.B.name);
    expect(Math.abs(s.A.height - s.B.height)).toBeGreaterThan(10);
    expect(Math.abs(s.A.coverage - s.B.coverage)).toBeGreaterThan(1000);
  });
  it('both within the permitted floor area (153,872 m², P-FAR) and the coverage limit', () => {
    for (const c of [s.A, s.B]) {
      expect(c.gfa).toBeLessThanOrEqual(s.permit.permitted);
      expect(c.coverage).toBeLessThanOrEqual(s.os.maxCoveredFootprint);
      expect(c.gfa).toBeCloseTo(c.floors.reduce((t, f) => t + f.area, 0), 6);
    }
  });
  it('every concept floor lies inside the envelope plate of that floor', () => { inside(s.A, s.env); inside(s.B, s.env); });
  it('independent vertex check: ≥ 6 m from every edge, top ≤ allowed height', () => {
    const r = s.a.plot.utmRing;
    for (const c of [s.A, s.B]) for (const fl of c.floors) for (const poly of fl.polygons) for (const ring of poly) for (const v of ring) {
      for (let i = 0; i < r.length; i++) expect(distPointSegment(v, r[i], r[(i + 1) % r.length])).toBeGreaterThanOrEqual(6 - 1e-6);
      expect(fl.top).toBeLessThanOrEqual(allowedHeightAt(v, s.env.farEdges) + 1e-6);
    }
  });
  it('checklist: GFA, S1, open space pass; H1 "assumed" (rests on assumptions); permeable, parking "unverified"', () => {
    for (const c of [s.A, s.B]) {
      const st = Object.fromEntries(checklist(c, s.cctx).map((x) => [x.id, x.status]));
      expect(st.gfa).toBe('pass');
      expect(st.s1).toBe('pass');
      expect(st.os).toBe('pass');
      expect(st.h1).toBe('assumed');
      expect(st.perm).toBe('unverified');
      expect(st.park).toBe('unverified');
      expect(st.s2).toBe('assumed');
    }
    expect(checklist(s.B, s.cctx).find((x) => x.id === 'sep')?.status).toBe('unverified');
  });
  it('checklist fails when the floor area exceeds the permitted (synthetic)', () => {
    const big = { ...s.A, gfa: s.permit.permitted + 1 };
    expect(checklist(big, s.cctx).find((x) => x.id === 'gfa')?.status).toBe('fail');
  });
});

describe('Concepts respect each site\'s binding rule', () => {
  it('S2 (B-R1 30,000 m²) and A (P-USE 5,000 m², B-R1 < 23 m): both concepts within GFA, cap and coverage', () => {
    for (const id of ['S2', 'A']) {
      const s = setup(id);
      for (const c of [s.A, s.B]) {
        expect(c.gfa, `${id} ${c.name}`).toBeLessThanOrEqual(s.permit.permitted);
        expect(c.coverage).toBeLessThanOrEqual(s.os.maxCoveredFootprint);
        if (s.env.stoppedBy === 'height-cap') expect(c.height).toBeLessThan(23);
        inside(c, s.env);
        const st = checklist(c, s.cctx);
        expect(st.filter((x) => x.status === 'fail')).toEqual([]);
      }
    }
  });
});

describe('Concept performance', () => {
  it('both concepts on M < 1 s', () => {
    const s = setup('M');
    const t0 = performance.now();
    conceptPodiumTower(s.input); conceptTwinSlabs(s.input);
    const ms = performance.now() - t0;
    console.log(`concepts M: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});
