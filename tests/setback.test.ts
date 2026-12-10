import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildableFootprint, ScanlineSet, setbackShortfall } from '../src/engine/setback';
import { Clipper64 } from 'clipper2-js';
import { Ring, Vec2, distPointSegment, perimeter, ringArea, validateRing } from '../src/engine/geom';

/** Tolerance for "at least d from edge": mm integer rounding only (arcs are padded to be conservative). */
const TOL = 1e-6; // results are padded (arc + rounding), so never closer than d_i
/** Plot vertices and computed intersections are each rounded to mm (≤ 0.71 mm), so a result vertex may sit ≤ 1.42 mm outside the plot. Found by property test (input with d = 5e-324). */
const INSIDE_TOL = 0.0015;
/**
 * Area tolerance for analytic cases: buffers are padded by 2 mm (ARC_TOLERANCE_MM),
 * buffers are padded by 10 mm (ARC_TOLERANCE_MM): results shrink by ≈ perimeter × 0.01 m.
 */
const near = (actual: number, expected: number, tol = 2) =>
  expect(Math.abs(actual - expected), `area ${actual} vs ${expected}`).toBeLessThan(tol);

function pointInRing(p: Vec2, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function minDistToRing(p: Vec2, ring: Ring): number {
  let m = Infinity;
  for (let i = 0; i < ring.length; i++) m = Math.min(m, distPointSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return m;
}

const square = (s: number): Ring => [[0, 0], [s, 0], [s, s], [0, s]];

describe('T2 analytic cases', () => {
  it('square 40×40, 6 m all round → 28×28 = 784 m²', () => {
    const r = buildableFootprint(square(40), [6, 6, 6, 6]);
    expect(r.partCount).toBe(1);
    near(r.area, 784);
  });

  it('rectangle 50×30, front 6 m / others 3 m → 44×21 = 924 m²', () => {
    const rect: Ring = [[0, 0], [50, 0], [50, 30], [0, 30]];
    const r = buildableFootprint(rect, [6, 3, 3, 3]);
    near(r.area, 924);
  });

  it('same rectangle given clockwise → same answer (edge mapping survives reversal)', () => {
    // CW: v0(0,0) v1(0,30) v2(50,30) v3(50,0); front edge (y=0) is edge 3 here
    const cw: Ring = [[0, 0], [0, 30], [50, 30], [50, 0]];
    const r = buildableFootprint(cw, [3, 3, 3, 6]);
    near(r.area, 924);
  });

  it('concave L-shape, 6 m all round → 420 − 9π m² (rounded reflex corner)', () => {
    const L: Ring = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 40], [0, 40]];
    const r = buildableFootprint(L, [6, 6, 6, 6, 6, 6]);
    // mitred offset = 384 m²; the reflex corner adds a 6×6 square minus a quarter disc of r=6
    const expected = 384 + 36 - 9 * Math.PI; // 391.726
    expect(r.partCount).toBe(1);
    near(r.area, expected);
  });

  it('10 m-wide strip with 6 m setbacks → nothing buildable', () => {
    const strip: Ring = [[0, 0], [100, 0], [100, 10], [0, 10]];
    const r = buildableFootprint(strip, [6, 6, 6, 6]);
    expect(r.isEmpty).toBe(true);
    expect(r.area).toBe(0);
  });

  it('dumbbell plot → splits into two buildable parts', () => {
    const db: Ring = [
      [0, 0], [30, 0], [30, 11], [60, 11], [60, 0], [90, 0],
      [90, 30], [60, 30], [60, 19], [30, 19], [30, 30], [0, 30],
    ];
    const r = buildableFootprint(db, new Array(12).fill(6));
    expect(r.partCount).toBe(2);
  });

  it('zero setbacks return the plot itself', () => {
    const L: Ring = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 40], [0, 40]];
    expect(buildableFootprint(L, [0, 0, 0, 0, 0, 0]).area).toBeCloseTo(1200, 3);
  });

  it('setback on a single edge only moves that edge', () => {
    const r = buildableFootprint(square(40), [0, 10, 0, 0]);
    near(r.area, 30 * 40);
  });
});

describe('T2 regression: degenerate input where both engines put a vertex 2.5 cm inside a capsule (D11)', () => {
  it('is detected, repaired by a ≤ 20 mm outward perturbation, and verified', () => {
    const ring: Ring = [[23.6625044505555,0],[54.120706139330316,34.78126589254211],[29.419494061582196,64.41970619255373],[-2.205658565588803,15.340692286040882],[-14.11999974941178,16.295348380731877],[-41.952660787629256,12.318412656504515],[-16.071886813607787,-4.71913175998203],[-10.144150263425457,-11.706973477524109],[-8.799978692081499,-61.20519619177811],[23.954509301948672,-52.45305877756281],[20.958203026748578,-13.469019236862511]];
    const d = [9.99945137704551,0,0,9.776161514150585,0,0,0,0,0,0,9.999276378122497];
    // drawing both round caps at every corner is what provokes the defect: kept as a reference method
    const r = buildableFootprint(ring, d, 'direct-full');
    expect(r.verified).toBe(true);
    expect(r.worstShortfall).toBeLessThanOrEqual(1e-6);
    expect(r.perturbation).toBeGreaterThan(0); // the repair path was exercised
    expect(r.perturbation).toBeLessThanOrEqual(0.02);
    // the method in use draws one cap per corner and is right first time, without the extra distance
    const now = buildableFootprint(ring, d);
    expect(now).toMatchObject({ engine: 'clipper', verified: true, perturbation: 0 });
    expect(setbackShortfall(now.polygons, ring, d)).toBeLessThanOrEqual(1e-6);
  });
});

describe('T2 validation', () => {
  it('flags a bow-tie (self-intersecting) ring', () => {
    const bow: Ring = [[0, 0], [10, 10], [10, 0], [0, 10]];
    expect(validateRing(bow).some((i) => i.kind === 'self-intersection')).toBe(true);
  });
  it('accepts a concave simple ring', () => {
    const L: Ring = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 40], [0, 40]];
    expect(validateRing(L)).toEqual([]);
  });
});

/** Random star-shaped polygons are always simple, and include concave cases. */
const starPolygon = fc
  .array(fc.double({ min: 15, max: 80, noNaN: true }), { minLength: 3, maxLength: 24 })
  .map((radii) =>
    radii.map((r, i) => {
      const a = (2 * Math.PI * i) / radii.length;
      return [r * Math.cos(a), r * Math.sin(a)] as Vec2;
    }),
  );

const withSetbacks = starPolygon.chain((ring) =>
  fc.tuple(
    fc.constant(ring),
    fc.array(fc.double({ min: 0, max: 10, noNaN: true }), { minLength: ring.length, maxLength: ring.length }),
  ),
);

describe('T2 properties (random concave/convex plots, random per-edge distances)', () => {
  it('every result vertex lies inside the plot and ≥ d_i from edge i', () => {
    fc.assert(
      fc.property(withSetbacks, ([ring, d]) => {
        const r = buildableFootprint(ring, d);
        for (const poly of r.polygons)
          for (const part of poly)
            for (const p of part) {
              if (!pointInRing(p, ring) && minDistToRing(p, ring) > INSIDE_TOL) return false;
              for (let i = 0; i < ring.length; i++) {
                if (distPointSegment(p, ring[i], ring[(i + 1) % ring.length]) < d[i] - TOL) return false;
              }
            }
        return r.verified && r.area <= ringArea(ring) + 1e-3;
      }),
      { numRuns: 3000 },
    );
  });

  it('area never increases when any one setback grows', () => {
    fc.assert(
      fc.property(withSetbacks, fc.nat(), fc.double({ min: 0.1, max: 5, noNaN: true }), ([ring, d], k, extra) => {
        const i = k % ring.length;
        const a0 = buildableFootprint(ring, d).area;
        const d2 = d.slice();
        d2[i] += extra;
        // tiny slack: mm rounding of different arc vertex sets
        return buildableFootprint(ring, d2).area <= a0 + 1e-3;
      }),
      { numRuns: 300 },
    );
  });

  it('zero setbacks reproduce the plot area', () => {
    fc.assert(
      fc.property(starPolygon, (ring) => {
        const a = buildableFootprint(ring, new Array(ring.length).fill(0)).area;
        // only mm rounding of vertices: ≤ perimeter × 0.5 mm
        return Math.abs(a - ringArea(ring)) <= perimeter(ring) * 0.0005;
      }),
      { numRuns: 200 },
    );
  });
});

describe('T2 cross-check: direct capsules vs ClipperOffset reference', () => {
  it("both methods agree within perimeter × 12 mm on random plots", () => {
    fc.assert(
      fc.property(withSetbacks, ([ring, d]) => {
        const a = buildableFootprint(ring, d, 'direct').area;
        const b = buildableFootprint(ring, d, 'clipper-offset').area;
        // both are conservative but pad differently (≤ 12 mm): allow perimeter × 12 mm
        if (Math.abs(a - b) > perimeter(ring) * 0.012) throw new Error(`direct ${a} vs offset ${b}, perimeter ${perimeter(ring)}`);
        return true;
      }),
      { numRuns: 300 },
    );
  });
});

describe('T2 performance', () => {
  it('50-vertex plot with mixed setbacks: mean < 5 ms', () => {
    const ring: Ring = Array.from({ length: 50 }, (_, i) => {
      const a = (2 * Math.PI * i) / 50;
      const r = 60 + 25 * Math.sin(5 * a);
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    const d = ring.map((_, i) => (i % 7 === 0 ? 6 : 3));
    for (let i = 0; i < 20; i++) buildableFootprint(ring, d); // warm-up
    const N = 200;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) buildableFootprint(ring, d);
    const mean = (performance.now() - t0) / N;
    console.log(`T2 perf: 50 vertices, mean ${mean.toFixed(3)} ms`);
    expect(mean).toBeLessThan(5);
  });
});

describe('T1/T2: legal setback vs numerical safety margin are reported separately', () => {
  it('legal setbacks are returned unchanged; margin is separate and small', () => {
    const plot: Ring = [[0, 0], [40, 0], [40, 30], [0, 30]];
    const legal = [6, 3, 6, 0];
    const r = buildableFootprint(plot, legal);
    expect(r.legalSetbacks).toEqual([6, 3, 6, 0]);
    expect(r.numericalMargin.perturbation).toBe(0);
    expect(r.numericalMargin.maxTotal).toBeLessThan(0.013);
  });
  it('actual clearance lies in [legal, legal + maxTotal] for every set-back edge', () => {
    const plot: Ring = [[0, 0], [40, 0], [40, 30], [20, 30], [20, 15], [0, 15]];
    const legal = [6, 3, 2, 4, 5, 1];
    const r = buildableFootprint(plot, legal);
    legal.forEach((d, i) => {
      let m = Infinity;
      for (const poly of r.polygons) for (const ring of poly) for (const p of ring) m = Math.min(m, distPointSegment(p, plot[i], plot[(i + 1) % plot.length]));
      expect(m).toBeGreaterThanOrEqual(d - 1e-9);
      expect(m).toBeLessThanOrEqual(d + r.numericalMargin.maxTotal + 1e-9);
    });
  });
});

describe('ScanlineSet: faster stand-in for the library list, same behaviour', () => {
  const library = () => (new Clipper64() as unknown as { _scanlineList: ScanlineSet })._scanlineList;
  it('the library still has the list it replaces (otherwise the speed-up is silently lost)', () => {
    expect(typeof library().add).toBe('function');
    expect(typeof library().pollLast).toBe('function');
  });
  it('gives the same values in the same order as the library for any mix of inserts and removals', () => {
    fc.assert(fc.property(fc.array(fc.option(fc.integer({ min: -50, max: 50 }), { nil: null })), (ops) => {
      const a = library(), b = new ScanlineSet();
      for (const y of ops) { if (y === null) expect(b.pollLast()).toBe(a.pollLast()); else { a.add(y); b.add(y); } expect(b.isEmpty()).toBe(a.isEmpty()); }
      expect(b.items).toEqual(a.items);
    }), { numRuns: 300 });
  });
});

describe('one round cap per corner vs two', () => {
  it('same parts, never closer than the legal setback, areas within the 13 mm computation margin', () => {
    fc.assert(
      fc.property(withSetbacks, ([ring, d]) => {
        const one = buildableFootprint(ring, d), two = buildableFootprint(ring, d, 'direct-full');
        expect(one.verified).toBe(true);
        expect(setbackShortfall(one.polygons, ring, d)).toBeLessThanOrEqual(1e-6);
        // a repaired reference stands back further, so it is not a fair comparison
        if (two.perturbation === 0 && two.verified) {
          expect(one.partCount).toBe(two.partCount);
          expect(Math.abs(one.area - two.area)).toBeLessThanOrEqual(perimeter(ring) * 0.013);
        }
      }),
      { numRuns: 1000 },
    );
  });
});

describe('corner shared by two different setbacks', () => {
  it('reflex corner: the larger setback keeps its full disc, whichever edge comes first (area by hand)', () => {
    const L: Ring = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 40], [0, 40]];
    // bands 20 × 2 and 20 × 4; quarter disc r = 4; and the part of the next quarter disc deeper than the 2 m band
    const quarter = (Math.PI * 16) / 4, shallow = Math.sqrt(12) + 8 * Math.asin(0.5);
    const expected = 1200 - 40 - 80 - quarter - (quarter - shallow);
    for (const d of [[0, 0, 2, 4, 0, 0], [0, 0, 4, 2, 0, 0]]) {
      const r = buildableFootprint(L, d);
      expect(r.verified).toBe(true);
      expect(r.area).toBeLessThanOrEqual(expected + 1e-3); // never less strict than the law
      expect(r.area).toBeGreaterThan(expected - 46 * 0.013);
    }
  });
});
