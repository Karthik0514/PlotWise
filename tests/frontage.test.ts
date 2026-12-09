import { describe, it, expect } from 'vitest';
import { measureFrontage, RoadLine } from '../src/engine/frontage';
import { Ring, Vec2 } from '../src/engine/geom';

// Synthetic UTM-metre geometry. Road centreline y = 0, ROW 10 m → ROW edge at y = 5.
const road = (rowWidth: number | null, lines: Vec2[][] = [[[-100, 0], [200, 0]]], id = 'R', name = 'Main Rd'): RoadLine => ({ id, name, rowWidth, lines });
const STEP = 0.25;

describe('T1 frontage — basic', () => {
  it('rectangle abutting the ROW: frontage = full side (40 m)', () => {
    const plot: Ring = [[0, 5], [40, 5], [40, 35], [0, 35]];
    const r = measureFrontage(plot, [road(10)]);
    expect(r.sides).toHaveLength(1);
    expect(r.sides[0].length).toBeCloseTo(40, 6);
    expect(r.sides[0].edges).toEqual([0]);
    expect(r.sides[0].gapMax).toBeCloseTo(0, 6);
  });

  it('plot set back 10 m behind the ROW (another lot in between): no frontage; gap reported', () => {
    const plot: Ring = [[0, 15], [40, 15], [40, 45], [0, 45]];
    const r = measureFrontage(plot, [road(10)]);
    expect(r.sides).toHaveLength(0);
    expect(r.nearest[0].gap).toBeCloseTo(10, 6);
  });

  it('gap tolerance: 2.9 m counts, 3.1 m does not (default ±3 m)', () => {
    expect(measureFrontage([[0, 7.9], [40, 7.9], [40, 30], [0, 30]], [road(10)]).sides).toHaveLength(1);
    expect(measureFrontage([[0, 8.1], [40, 8.1], [40, 30], [0, 30]], [road(10)]).sides).toHaveLength(0);
  });

  it('unknown ROW width: frontage not measured, road still reported (width never invented)', () => {
    const r = measureFrontage([[0, 5], [40, 5], [40, 35], [0, 35]], [road(null)]);
    expect(r.sides).toHaveLength(0);
    expect(r.nearest[0]).toMatchObject({ rowWidth: null, gap: null });
    expect(r.nearest[0].centrelineDist).toBeCloseTo(5, 6);
  });

  it('clockwise input is rejected by contract? no — caller passes CCW; CW ring faces inward → no frontage', () => {
    // Documents the contract: measurePlot() returns a CCW utmRing; frontage expects CCW.
    const cw: Ring = [[0, 5], [0, 35], [40, 35], [40, 5]];
    expect(measureFrontage(cw, [road(10)]).sides).toHaveLength(0);
  });
});

describe('T1 frontage — irregular and concave plots', () => {
  it('corner plot: two roads, two separate sides', () => {
    const side = road(12, [[[-6, -100], [-6, 200]]], 'S', 'Side Soi'); // ROW edge x = 0
    const plot: Ring = [[0, 5], [40, 5], [40, 35], [0, 35]];
    const r = measureFrontage(plot, [road(10), side]);
    expect(r.bestByRoad.R.length).toBeCloseTo(40, 6);
    expect(r.bestByRoad.S.length).toBeCloseTo(30, 6);
  });

  it('notch in the road side (concave): the side is split; longest continuous piece reported', () => {
    // front boundary 0–15 and 25–40 on the ROW, notch 8 m deep between
    const plot: Ring = [[0, 5], [15, 5], [15, 13], [25, 13], [25, 5], [40, 5], [40, 35], [0, 35]];
    const r = measureFrontage(plot, [road(10)]);
    const lens = r.sides.map((s) => s.length).sort((a, b) => b - a);
    expect(lens).toHaveLength(2);
    expect(lens[0]).toBeCloseTo(15, 6);
    expect(lens[1]).toBeCloseTo(15, 6);
    expect(r.bestByRoad.R.length).toBeCloseTo(15, 6);
  });

  it('line of sight: an inner edge facing the road but blocked by the plot itself does not count', () => {
    // pocket open to the left; its lower-facing edge at y = 20 is 15 m from the ROW edge
    const plot: Ring = [[0, 5], [40, 5], [40, 30], [0, 30], [0, 20], [30, 20], [30, 12], [0, 12]];
    const r = measureFrontage(plot, [road(10)], { gapTol: 16 });
    expect(r.sides).toHaveLength(1);
    expect(r.sides[0].length).toBeCloseTo(40, 6);
    expect(r.sides[0].edges).toEqual([0]);
  });

  it('diagonal road (30°) and a plot side along it: frontage = that side', () => {
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const R = (x: number, y: number): Vec2 => [x * c - y * s, x * s + y * c];
    const plot: Ring = [R(0, 5), R(37.5, 5), R(37.5, 30), R(0, 30)];
    const r = measureFrontage(plot, [road(10, [[R(-100, 0), R(200, 0)]])]);
    expect(r.sides[0].length).toBeCloseTo(37.5, 6);
  });

  it('road side made of several edges (bent frontage, ≤ 20° turns) merges into one side', () => {
    // road bends 10° at x = 20; plot boundary follows it
    const t = (10 * Math.PI) / 180;
    const bend = (d: number): Vec2 => [20 + d * Math.cos(t), d * Math.sin(t)];
    // boundary = road centreline offset 5 m to the left (exactly on the ROW edge)
    const v1: Vec2 = [20 - 5 * Math.tan(t / 2), 5]; // mitre point of the two offset lines
    const b20 = bend(20);
    const v2: Vec2 = [b20[0] - 5 * Math.sin(t), b20[1] + 5 * Math.cos(t)];
    const plot: Ring = [[0, 5], v1, v2, [v2[0], 40], [0, 40]];
    const expected = v1[0] + Math.hypot(v2[0] - v1[0], v2[1] - v1[1]);
    const r = measureFrontage(plot, [road(10, [[[-50, 0], [20, 0], bend(80)]])]);
    expect(r.sides).toHaveLength(1);
    expect(r.sides[0].edges).toEqual([0, 1]);
    expect(r.sides[0].length).toBeCloseTo(expected, 6);
  });

  it('edge not parallel to the road (> 20°) is not frontage even if close', () => {
    // triangle touching the ROW edge at one vertex only
    const plot: Ring = [[0, 5.5], [30, 25], [-30, 25]];
    expect(measureFrontage(plot, [road(10)]).sides).toHaveLength(0);
  });

  it(`sampling step ${STEP} m: lengths exact for edges fully on the ROW, error ≤ one step at partial edges`, () => {
    // plot extends past the road end at x = 30: only 0–30 fronts
    const plot: Ring = [[0, 5], [50, 5], [50, 35], [0, 35]];
    const r = measureFrontage(plot, [road(10, [[[-100, 0], [30, 0]]])]);
    // past the road end (x > 30) the boundary is not frontage, even though it is within 3 m of the end point
    expect(r.sides[0].length).toBeGreaterThan(30 - STEP);
    expect(r.sides[0].length).toBeLessThanOrEqual(30 + STEP);
  });
});

describe('T1 frontage — performance', () => {
  it('50-vertex plot, 10 roads: < 30 ms', () => {
    const plot: Ring = Array.from({ length: 50 }, (_, i) => { const a = (2 * Math.PI * i) / 50; const rr = 60 + 15 * Math.sin(5 * a); return [rr * Math.cos(a), rr * Math.sin(a) + 100] as Vec2; });
    const roads = Array.from({ length: 10 }, (_, i) => road(10 + i, [[[-200, 20 * i], [-100, 20 * i + 5], [0, 20 * i], [200, 20 * i + 3]]], 'r' + i));
    measureFrontage(plot, roads);
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) measureFrontage(plot, roads);
    const ms = (performance.now() - t0) / 5;
    console.log(`T1 frontage perf: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(30);
  });
});
