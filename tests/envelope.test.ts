import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import polygonClipping from 'polygon-clipping';
import { computeEnvelope, allowedHeightAt, EnvelopeRoad } from '../src/engine/envelope';
import { Ring, Vec2, distPointSegment, multiPolygonArea } from '../src/engine/geom';

// Synthetic UTM geometry. Plot 60 × 40, road along the south side.
const PLOT: Ring = [[0, 0], [60, 0], [60, 40], [0, 40]];
const S6 = [6, 6, 6, 6];
const F = 3.2;
// road centreline y = −W/2 − g (near ROW edge at y = −g, far edge at y = −W − g)
const southRoad = (W: number, g = 0): EnvelopeRoad => ({ name: `S${W}`, rowWidth: W, centreline: [[[-1000, -W / 2 - g], [1000, -W / 2 - g]]], gap: g });
const westRoad = (W: number): EnvelopeRoad => ({ name: `W${W}`, rowWidth: W, centreline: [[[-W / 2, -1000], [-W / 2, 1000]]], gap: 0 });
// capsules are circumscribed: ≤ 12 mm over-removal along a 48 m edge ≈ 0.6 m² per floor
const AREA_TOL = 0.8;

describe('T4 analytic: one road (W = 20 m), 6 m setbacks, floors of 3.2 m', () => {
  // plate_k = {6 ≤ x ≤ 54, max(6, top/2 − 20) ≤ y ≤ 34}
  const expected = (top: number) => 48 * Math.max(0, 34 - Math.max(6, top / 2 - 20));
  const r = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20)] });
  it('every floor area matches the closed form', () => {
    for (const fl of r.floors) expect(Math.abs(fl.area - expected(fl.top)), `floor ${fl.index} top ${fl.top}`).toBeLessThan(AREA_TOL);
  });
  it('floors below the break height (52 m) are the full footprint (1,344 m²)', () => {
    for (const fl of r.floors.filter((x) => x.top <= 52)) expect(fl.area).toBeCloseTo(1344, 0);
    expect(r.groundPlateArea).toBeCloseTo(1344, 0);
  });
  it('stack stops where the road plane leaves no plate: last top 105.6 m (33 floors); 108.8 m would be empty', () => {
    expect(r.floors).toHaveLength(33);
    expect(r.maxTop).toBeCloseTo(105.6, 6);
    expect(r.stoppedBy).toBe('road-plane');
  });
  it('capacity = Σ plate areas = closed-form sum', () => {
    const sum = r.floors.reduce((s, x) => s + expected(x.top), 0);
    expect(Math.abs(r.capacity - sum)).toBeLessThan(AREA_TOL * r.floors.length);
    expect(r.capacity).toBeCloseTo(r.floors.reduce((s, x) => s + x.area, 0), 6);
  });
  it('allowed height at the front setback line = 2 × (W + 6) = 52 m', () => {
    expect(allowedHeightAt([30, 6], r.farEdges)).toBeCloseTo(52, 6);
  });
  it('verified; assumption flags present', () => {
    expect(r.verified).toBe(true);
    const ids = r.flags.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['A-FLOORH', 'A-HROAD', 'A-PUBLICROAD', 'A-S2', 'A-FLAT', 'U-ABSHEIGHT']));
    expect(ids).not.toContain('U-H3'); // one road only
  });
});

describe('T4 gap handling (A-GAP-H)', () => {
  // plot 2 m behind the ROW: as mapped, far edge is 2 m further away → +4 m allowed height
  const asMapped = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20, 2)], gapMode: 'as-mapped' });
  const assumeZero = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20, 2)] });
  it('as-mapped: plate_k uses y ≥ top/2 − 22', () => {
    for (const fl of asMapped.floors) expect(Math.abs(fl.area - 48 * Math.max(0, 34 - Math.max(6, fl.top / 2 - 22)))).toBeLessThan(AREA_TOL);
    expect(allowedHeightAt([30, 6], asMapped.farEdges)).toBeCloseTo(56, 6);
  });
  it('assume-zero (default): identical to a plot on the ROW edge — conservative', () => {
    for (const fl of assumeZero.floors) expect(Math.abs(fl.area - 48 * Math.max(0, 34 - Math.max(6, fl.top / 2 - 20)))).toBeLessThan(AREA_TOL);
    expect(allowedHeightAt([30, 6], assumeZero.farEdges)).toBeCloseTo(52, 6);
    expect(assumeZero.flags.map((f) => f.id)).toContain('A-GAP-H');
    expect(assumeZero.capacity).toBeLessThan(asMapped.capacity);
  });
  it('a large gap (> 5 m: real land in between) is never treated as mapping error', () => {
    const r = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20, 25)] });
    expect(r.flags.map((f) => f.id)).not.toContain('A-GAP-H');
    expect(allowedHeightAt([30, 6], r.farEdges)).toBeCloseTo(2 * (20 + 25 + 6), 6);
  });
});

describe('T4 height cap (B-R1 < 23 m) and boundaries', () => {
  it('< 23 m (exclusive): tops 3.2 … 22.4 → 7 floors; A-LOWRISE flagged', () => {
    const r = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20)], heightCap: { value: 23, inclusive: false, ruleId: 'B-R1' } });
    expect(r.floors).toHaveLength(7);
    expect(r.maxTop).toBeCloseTo(22.4, 6);
    expect(r.stoppedBy).toBe('height-cap');
    expect(r.flags.map((f) => f.id)).toContain('A-LOWRISE');
  });
  it('cap exactly on a floor top: 22.4 inclusive → 7 floors, 22.4 exclusive → 6 floors', () => {
    expect(computeEnvelope({ plot: PLOT, setbacks: S6, roads: [], heightCap: { value: 22.4, inclusive: true, ruleId: 'X' } }).floors).toHaveLength(7);
    expect(computeEnvelope({ plot: PLOT, setbacks: S6, roads: [], heightCap: { value: 22.4, inclusive: false, ruleId: 'X' } }).floors).toHaveLength(6);
  });
  it('no road and no cap → stops at the safety height (reported, not silently unlimited)', () => {
    const r = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [], maxHeight: 50 });
    expect(r.stoppedBy).toBe('max-height');
    expect(r.maxTop).toBeLessThanOrEqual(50);
  });
  it('setbacks larger than the plot → empty footprint, no floors', () => {
    const r = computeEnvelope({ plot: [[0, 0], [10, 0], [10, 40], [0, 40]], setbacks: S6, roads: [southRoad(20)] });
    expect(r.floors).toHaveLength(0);
    expect(r.stoppedBy).toBe('empty-footprint');
  });
});

describe('T4 analytic: corner plot, two roads (most restrictive wins; U-H3 flagged)', () => {
  // south road W 20 (far edge y = −20), west road W 10 (far edge x = −10)
  const r = computeEnvelope({ plot: PLOT, setbacks: S6, roads: [southRoad(20), westRoad(10)] });
  const expected = (t: number) => Math.max(0, 54 - Math.max(6, t / 2 - 10)) * Math.max(0, 34 - Math.max(6, t / 2 - 20));
  it('every floor area = (54 − max(6, t/2 − 10)) × (34 − max(6, t/2 − 20))', () => {
    for (const fl of r.floors) expect(Math.abs(fl.area - expected(fl.top)), `top ${fl.top}`).toBeLessThan(AREA_TOL * 1.5);
    expect(r.flags.map((f) => f.id)).toContain('U-H3');
  });
});

describe('T4 properties: random plots and roads — the 3D volume obeys every constraint', () => {
  const arbPlot = fc.integer({ min: 5, max: 12 }).chain((n) => fc.array(fc.double({ min: 25, max: 70, noNaN: true }), { minLength: n, maxLength: n })).map((rs) => rs.map((r, i) => { const a = (2 * Math.PI * i) / rs.length; return [r * Math.cos(a), r * Math.sin(a)] as Vec2; }));
  const arbRoad = fc.record({ angle: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), dist: fc.double({ min: 75, max: 120, noNaN: true }), W: fc.constantFrom(10, 13, 16, 20, 30, 40) });
  it('plate vertices ≥ 6 m from every edge and top ≤ allowedHeightAt(vertex); plates nested; capacity = Σ', () => {
    fc.assert(fc.property(arbPlot, arbRoad, (plot, rd) => {
      const ux = Math.cos(rd.angle), uy = Math.sin(rd.angle);
      const c: Vec2 = [ux * rd.dist, uy * rd.dist];
      const road: EnvelopeRoad = { name: 'R', rowWidth: rd.W, centreline: [[[c[0] - uy * 800, c[1] + ux * 800], [c[0] + uy * 800, c[1] - ux * 800]]], gap: 0 };
      const r = computeEnvelope({ plot, setbacks: plot.map(() => 6), roads: [road], maxHeight: 200 });
      for (const fl of r.floors) for (const poly of fl.polygons) for (const ring of poly) for (const v of ring) {
        for (let i = 0; i < plot.length; i++) expect(distPointSegment(v, plot[i], plot[(i + 1) % plot.length])).toBeGreaterThanOrEqual(6 - 1e-6);
        expect(fl.top).toBeLessThanOrEqual(allowedHeightAt(v, r.farEdges) + 1e-6);
      }
      for (let k = 1; k < r.floors.length; k++) {
        const outside = polygonClipping.difference(r.floors[k].polygons as any, r.floors[k - 1].polygons as any);
        // nested by construction; mm-grid rounding lets vertices sit ≤ 0.71 mm outside → sliver ≤ perimeter × 0.71 mm
        const per = r.floors[k].polygons.flat().reduce((s, ring) => s + ring.reduce((t, p, i) => t + Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), 0), 0);
        expect(multiPolygonArea(outside as any)).toBeLessThan(per * 0.00071 + 1e-9);
        expect(r.floors[k].area).toBeLessThanOrEqual(r.floors[k - 1].area + per * 0.00071 + 1e-9);
      }
      expect(r.capacity).toBeCloseTo(r.floors.reduce((s, x) => s + x.area, 0), 6);
      expect(r.verified).toBe(true);
    }), { numRuns: 60 });
  }, 60_000);
});

// ---------- real sites (saved snapshot) ----------
import { readFileSync } from 'node:fs';
import { analyseSite, prepareContext, envelopeRoadsFor, toPermitInput } from '../src/engine/site';
import { permittedGfa } from '../src/engine/rules/calc';
import { envelopeSlabs } from '../src/engine/envelope-geo';
import { measurePlot, utmScaleFactor } from '../src/engine/geo';

const sitesFc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const sctx = prepareContext(sitesFc.features.filter((f: any) => f.properties.kind.endsWith('road')), sitesFc.features.filter((f: any) => f.properties.kind === 'station'));
const siteEnv = (id: string) => {
  const a = analyseSite(sitesFc.features.find((f: any) => f.properties.siteId === id).geometry.coordinates[0], sctx);
  const permit = permittedGfa(toPermitInput(a, 'condo'));
  const cap = permit.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const roads = envelopeRoadsFor(a, sctx);
  return { a, permit, roads, env: computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads, heightCap: cap }) };
};

describe('T4 real site M (main plot)', () => {
  const { a, env, roads, permit } = siteEnv('M');
  it('H1 applied to the 3 roads within ~3 m (Ratchadaphisek, Rama IV, Sunthon Kosa) and Rama III; gaps ≤ 5 m treated as mapping error', () => {
    expect(roads.map((r) => r.rowWidth).sort((x, y) => x - y)).toEqual([30, 31.25, 40, 50]);
    expect(env.flags.map((f) => f.id)).toEqual(expect.arrayContaining(['A-HROAD', 'U-H3', 'A-GAP-H', 'A-PUBLICROAD']));
    expect(env.verified).toBe(true);
  });
  it('allowed height 6 m behind the middle of the Ratchadaphisek frontage = 2 × (40 + 6) = 92 m (± simplification 0.4 m)', () => {
    const side = a.frontage.sides[0];
    const e = side.edges[0], r = a.plot.utmRing, p = r[e], q = r[(e + 1) % r.length];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const m: Vec2 = [(p[0] + q[0]) / 2 - ((q[1] - p[1]) / L) * 6, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / L) * 6];
    const h = allowedHeightAt(m, env.farEdges);
    expect(h).toBeLessThanOrEqual(92 + 0.2);
    expect(h).toBeGreaterThan(92 - 0.6);
  });
  it('independent exact check (unsimplified far edges, no chords): sound at every plate vertex, and tight within one floor on a 1 m grid', () => {
    // exact far edge: each centreline segment offset by ROW/2 away from the plot centroid
    const ring = a.plot.utmRing;
    const c: Vec2 = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    const exact = roads.map((r) => {
      const g = r.gap ?? 0, extra = g > 0 && g <= 5 ? g : 0;
      const segs: [Vec2, Vec2][] = [];
      for (const l of r.centreline) for (let i = 0; i + 1 < l.length; i++) {
        const [p, q] = [l[i], l[i + 1]]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!L) continue;
        if (distPointSegment(c, p, q) > 600) continue;
        const side = Math.sign((q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0])) || 1;
        const nx = (-(q[1] - p[1]) / L) * (r.rowWidth / 2) * -side, ny = ((q[0] - p[0]) / L) * (r.rowWidth / 2) * -side;
        segs.push([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny]]);
      }
      return { extra, segs };
    });
    const H = (p: Vec2) => 2 * Math.min(...exact.map((e) => e.segs.reduce((m, [u, v]) => Math.min(m, distPointSegment(p, u, v)), Infinity) - e.extra));
    // soundness: every vertex of every plate is within the exact limit
    for (const fl of env.floors) for (const poly of fl.polygons) for (const r2 of poly) for (const v of r2) expect(fl.top).toBeLessThanOrEqual(H(v) + 1e-6);
    // tightness: exact max over the footprint (1 m grid) is < maxTop + one floor + grid error (2 × √2 × 0.5 m)
    const pip = (p: Vec2, r2: Vec2[]) => { let ins = false; for (let i = 0, j = r2.length - 1; i < r2.length; j = i++) if ((r2[i][1] > p[1]) !== (r2[j][1] > p[1]) && p[0] < ((r2[j][0] - r2[i][0]) * (p[1] - r2[i][1])) / (r2[j][1] - r2[i][1]) + r2[i][0]) ins = !ins; return ins; };
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    let best = 0;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 1) {
      const p: Vec2 = [x, y];
      if (env.footprint.polygons.some((poly) => pip(p, poly[0]) && !poly.slice(1).some((h) => pip(p, h)))) best = Math.max(best, H(p));
    }
    expect(env.maxTop).toBeLessThanOrEqual(best + 1e-6);
    expect(best - env.maxTop).toBeLessThan(env.floorHeight + 2 * Math.SQRT2 * 0.5 + 0.4);
    // pinned values (snapshot 2026-12-09)
    expect(env.maxTop).toBeCloseTo(265.6, 6);
    expect(env.floors).toHaveLength(83);
    expect(env.stoppedBy).toBe('road-plane');
  }, 60_000);
  it('capacity exceeds permitted GFA → FAR binds; ground plate exceeds max coverage → design must leave open space', () => {
    expect(env.capacity).toBeGreaterThan(permit.permitted);
    expect(env.groundPlateArea).toBeCloseTo(env.footprint.area, 0);
  });
  it('rendered slabs carry exactly the computed plates (count, base/top, area within UTM scale factor)', () => {
    const slabs = envelopeSlabs(env);
    expect(slabs.features.length).toBe(env.floors.reduce((s, f) => s + f.polygons.length, 0));
    const k = utmScaleFactor([100.558, 13.7214]);
    for (const fl of env.floors) {
      const fs = slabs.features.filter((x) => x.properties.floor === fl.index);
      expect(fs.every((x) => x.properties.base === fl.base && x.properties.top === fl.top)).toBe(true);
      const geo = fs.reduce((s, x) => s + measurePlot(x.geometry.coordinates[0]).area - x.geometry.coordinates.slice(1).reduce((t, h) => t + measurePlot(h).area, 0), 0);
      expect(Math.abs(geo * k * k - fl.area) / fl.area).toBeLessThan(1e-4);
    }
  });
});

describe('T4 real sites: S2 (B-R1 binds by GFA), A and B (B-R1 height cap < 23 m)', () => {
  it('S2: envelope capacity far above 30,000 m² → GFA cap binds, not geometry', () => {
    const { env, permit } = siteEnv('S2');
    expect(permit.binding).toEqual(['B-R1']);
    expect(env.capacity).toBeGreaterThan(30000);
    expect(env.verified).toBe(true);
  });
  it('A and B: 7 floors, top 22.4 m, stopped by the height cap; A-LOWRISE flagged', () => {
    for (const id of ['A', 'B']) {
      const { env } = siteEnv(id);
      expect(env.floors).toHaveLength(7);
      expect(env.maxTop).toBeCloseTo(22.4, 6);
      expect(env.stoppedBy).toBe('height-cap');
      expect(env.flags.map((f) => f.id)).toContain('A-LOWRISE');
    }
  });
});

describe('T4 performance (real site M, full height)', () => {
  it('full 83-floor envelope < 1 s (computed on drop, not per frame — see DECISIONS)', () => {
    const t0 = performance.now();
    siteEnv('M');
    const ms = performance.now() - t0;
    console.log(`T4 envelope M: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});
