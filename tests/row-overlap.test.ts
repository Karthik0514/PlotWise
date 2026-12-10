import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { corridorPieces, roadRelation, rowOverlap } from '../src/engine/row-overlap';
import { measureFrontage, RoadLine } from '../src/engine/frontage';
import { analysePlot, analyseSite, envelopeRoadsFor, prepareContext, toPermitInput, RoadFeature, StationFeature } from '../src/engine/site';
import { permittedGfa } from '../src/engine/rules/calc';
import { computeEnvelope } from '../src/engine/envelope';
import { LonLat, utmToLonLat } from '../src/engine/geo';
import { Ring, Vec2, distPointSegment, ringArea, validateRing } from '../src/engine/geom';

// Synthetic metres: road centreline y = 0, right-of-way 10 m → corridor −5 ≤ y ≤ 5.
const road = (rowWidth: number | null, lines: Vec2[][] = [[[-100, 0], [200, 0]]], id = 'R'): RoadLine => ({ id, name: id, rowWidth, lines });
const plotFrom = (y: number): Ring => [[0, y], [40, y], [40, 45], [0, 45]];
const relation = (plot: Ring, roads = [road(10)]) => roadRelation('R', measureFrontage(plot, roads).nearest[0].gap!, rowOverlap(plot, roads));

describe('plot vs road right-of-way: gap, touch and overlap stay distinct', () => {
  it('no overlap: a plot well away from the road', () => {
    expect(rowOverlap(plotFrom(30), [road(10)])).toBeNull();
    expect(relation(plotFrom(30))).toBe('gap');
  });
  it('exact touch is not an overlap and keeps its full frontage', () => {
    expect(rowOverlap(plotFrom(5), [road(10)])).toBeNull();
    expect(relation(plotFrom(5))).toBe('touch');
    expect(measureFrontage(plotFrom(5), [road(10)]).sides[0].length).toBeCloseTo(40, 6);
  });
  it('small gap (2 m) is a gap, not a touch', () => {
    expect(rowOverlap(plotFrom(7), [road(10)])).toBeNull();
    expect(relation(plotFrom(7))).toBe('gap');
  });
  it('drawing noise (1 cm, or a 1 m² nick) is a touch, not an overlap', () => {
    expect(rowOverlap(plotFrom(4.99), [road(10)])).toBeNull();
    expect(relation(plotFrom(4.99))).toBe('touch');
  });
  it('a road without an official width is never tested', () => {
    expect(rowOverlap(plotFrom(-20), [road(null)])).toBeNull();
  });
});

describe('overlap area and the part outside the road', () => {
  it('small overlap: 0.5 m × 40 m = 20 m²; the rest starts at the road edge', () => {
    const o = rowOverlap(plotFrom(4.5), [road(10)])!;
    expect(o.area).toBeCloseTo(20, 3);
    expect(ringArea(o.usable!)).toBeCloseTo(1600, 3);
    expect(Math.min(...o.usable!.map((p) => p[1]))).toBeCloseTo(5, 3);
    expect(relation(plotFrom(4.5))).toBe('overlap');
  });
  it('large overlap across the whole road: the far side is reported, not counted', () => {
    const o = rowOverlap(plotFrom(-12), [road(10)])!;
    expect(o.area).toBeCloseTo(400, 3);
    expect(o.parts).toBe(2);
    expect(o.cutOffArea).toBeCloseTo(7 * 40, 3);
    expect(ringArea(o.usable!)).toBeCloseTo(1600, 3);
  });
  it('plot entirely inside the road: nothing usable is left', () => {
    const o = rowOverlap([[0, -4], [40, -4], [40, 4], [0, 4]], [road(10)])!;
    expect(o.area).toBeCloseTo(320, 3);
    expect(o.usable).toBeNull();
  });
  it('concave plot: two prongs in the road, the notch between them is not counted', () => {
    const plot: Ring = [[0, 2], [15, 2], [15, 12], [25, 12], [25, 2], [40, 2], [40, 35], [0, 35]];
    const o = rowOverlap(plot, [road(10)])!;
    expect(o.polygons).toHaveLength(2);
    expect(o.area).toBeCloseTo(2 * 15 * 3, 3);
    expect(ringArea(o.usable!)).toBeCloseTo(ringArea(plot) - 90, 3);
    expect(measureFrontage(o.usable!, [road(10)]).sides.map((s) => s.length)).toEqual([expect.closeTo(15, 2), expect.closeTo(15, 2)]);
  });
  it('irregular plot with one corner in the road: triangle area by hand', () => {
    // corner at y = 1; sides rise at 45°, so the part below y = 5 is a triangle 8 m wide and 4 m high
    const o = rowOverlap([[20, 1], [50, 31], [20, 50], [-10, 31]], [road(10)])!;
    expect(o.area).toBeCloseTo(16, 3);
  });
  it('several roads: crossing corridors are merged, so the shared square is subtracted once', () => {
    const cross = road(10, [[[0, -100], [0, 200]]], 'S'); // corridor −5 ≤ x ≤ 5
    const o = rowOverlap([[-3, -3], [40, -3], [40, 40], [-3, 40]], [road(10), cross])!;
    const R = 43 * 8, S = 8 * 43, both = 8 * 8;
    expect(o.roads.map((r) => r.roadId).sort()).toEqual(['R', 'S']);
    expect(o.area).toBeCloseTo(R + S - both, 3);
    expect(ringArea(o.usable!)).toBeCloseTo(35 * 35, 3);
  });
  it('road ending inside the plot: the hole is taken out of the area', () => {
    const plot: Ring = [[0, -40], [100, -40], [100, 40], [0, 40]];
    const o = rowOverlap(plot, [road(10, [[[30, 0], [70, 0]]])])!;
    expect(o.area).toBeCloseTo(400, 3);
    expect(ringArea(o.usable!)).toBeCloseTo(8000 - 400, 3);
  });
  it('bend: the corridor is continuous, with a mitred outer corner', () => {
    const l: RoadLine = road(10, [[[-50, 0], [0, 0], [0, 50]]]);
    const o = rowOverlap([[-60, -60], [60, -60], [60, 60], [-60, 60]], [l])!;
    expect(o.area).toBeCloseTo(50 * 10 + 50 * 10, 3); // two 50 m arms: the mitre adds exactly what the inner corner shares
  });
  it('never changes the ring it is given', () => {
    const plot = plotFrom(1), copy = JSON.parse(JSON.stringify(plot));
    rowOverlap(plot, [road(10)]);
    expect(plot).toEqual(copy);
  });
  it('a self-crossing outline over a road is reported without an area or a usable part', () => {
    const o = rowOverlap([[0, -20], [60, 40], [60, -20], [0, 41]], [road(10)]);
    expect(o).toMatchObject({ area: null, usable: null });
    expect(o!.roads.map((r) => r.roadId)).toEqual(['R']);
  });
});

// ---------------------------------------------------------------- real roads
type F = { properties: { kind: string; siteId?: string }; geometry: { coordinates: LonLat[][] } };
const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8')) as { features: F[] };
const ctx = prepareContext(
  fc.features.filter((f) => f.properties.kind.endsWith('road')) as unknown as RoadFeature[],
  fc.features.filter((f) => f.properties.kind === 'station') as unknown as StationFeature[],
);
const site = (id: string) => fc.features.find((f) => f.properties.siteId === id)!.geometry.coordinates[0];
const base = analyseSite(site('M'), ctx);
const front = base.frontage.sides[0].edges[0];
/** The main plot with its front edge moved d metres towards (and into) Ratchadaphisek, as a user would drag it. */
function pushed(d: number): LonLat[] {
  const r = base.plot.utmRing, j = (front + 1) % r.length, [p, q] = [r[front], r[j]], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ll = r.map((v, i): Vec2 => (i === front || i === j ? [v[0] + ((q[1] - p[1]) / L) * d, v[1] - ((q[0] - p[0]) / L) * d] : v)).map(utmToLonLat);
  return [...ll, ll[0]];
}
const permitted = (ring: LonLat[]) => permittedGfa(toPermitInput(analysePlot(ring, ctx).used!, 'condo'));

describe('overlap on the real BMA roads', () => {
  it('sample plots M, A and B do not overlap: their analysis is exactly the previous one', () => {
    for (const id of ['M', 'A', 'B']) {
      const x = analysePlot(site(id), ctx);
      expect(x.overlap, id).toBeNull();
      expect(x.used).toEqual(analyseSite(site(id), ctx));
      expect(x.drawn).toEqual(x.used!.plot);
    }
  });
  it('sample plot S2 overlaps Duang Phithak by about 50 m²; its permitted area is unchanged', () => {
    const x = analysePlot(site('S2'), ctx);
    expect(x.overlap!.roads[0].roadName).toContain('ดวงพิทักษ์');
    expect(x.overlap!.area).toBeCloseTo(50, -1);
    expect(permitted(site('S2')).permitted).toBe(30000);
  });
  it('pushing the plot into the road adds no floor area and loses no frontage', () => {
    // at the road edge (2.3 m) and beyond: before this check, 5 m gave 157,152 m² and 8 m fell to 10,000 m²
    const atEdge = permitted(pushed(2.3)).permitted;
    for (const d of [5, 8, 15, 25, 40, 50]) {
      const x = analysePlot(pushed(d), ctx), p = permitted(pushed(d));
      expect(x.overlap, `${d} m`).not.toBeNull();
      expect(p.binding, `${d} m`).toEqual(['P-FAR']);
      expect(p.permitted / atEdge - 1, `${d} m`).toBeLessThan(0.0015); // the plot's own sides fan out slightly
      expect(x.used!.frontage.sides[0].length).toBeGreaterThan(85);
    }
  });
  it('areas add up: drawn = used + road land + land beyond the road', () => {
    for (const d of [5, 25, 50, 70]) {
      const x = analysePlot(pushed(d), ctx);
      expect(x.used!.plot.area + x.overlap!.area! + x.overlap!.cutOffArea).toBeCloseTo(x.drawn.area, 0);
    }
  });
  it('editing from valid to overlapping and back returns the original result', () => {
    const before = analysePlot(pushed(0), ctx);
    expect(before.overlap).toBeNull();
    expect(analysePlot(pushed(12), ctx).overlap).not.toBeNull();
    const after = analysePlot(pushed(0), ctx);
    expect(after).toEqual(before);
  });
  it('the envelope stays off the road and 6 m back from its edge', () => {
    const a = analysePlot(pushed(15), ctx).used!, r = a.plot.utmRing;
    const env = computeEnvelope({ plot: r, setbacks: r.map(() => 6), roads: envelopeRoadsFor(a, ctx) });
    expect(env.verified).toBe(true);
    const rd = ctx.bma.find((x) => x.id === a.frontage.sides[0].roadId)!;
    let min = Infinity;
    for (const poly of env.footprint.polygons) for (const p of poly[0]) for (const l of rd.lines) for (let i = 0; i + 1 < l.length; i++) min = Math.min(min, distPointSegment(p, l[i], l[i + 1]));
    expect(min - rd.rowWidth! / 2).toBeGreaterThan(5.98);
  });
  it('random plots near real roads: area matches independent point sampling; usable part is clear of every road', () => {
    let seed = 11; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const inR = (p: Vec2, r: Ring) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
    const pts = ctx.bma.filter((r) => r.rowWidth).flatMap((r) => r.lines.flat());
    let found = 0;
    for (let k = 0; k < 150; k++) {
      const c = pts[Math.floor(rnd() * pts.length)], cx = c[0] + (rnd() - 0.5) * 160, cy = c[1] + (rnd() - 0.5) * 160, rad = 20 + rnd() * 100, m = 4 + Math.floor(rnd() * 12);
      const ring: Ring = Array.from({ length: m }, (_, i) => { const t = (2 * Math.PI * (i + rnd() * 0.7)) / m, q = rad * (0.35 + 0.65 * rnd()); return [cx + q * Math.cos(t), cy + q * Math.sin(t)]; });
      if (validateRing(ring).length) continue;
      const o = rowOverlap(ring, ctx.bma);
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      const pieces = ctx.bma.flatMap((r) => corridorPieces(r, box));
      let hits = 0, wrong = 0; const N = 2000;
      for (let i = 0; i < N; i++) { const p: Vec2 = [box[0] + rnd() * (box[2] - box[0]), box[1] + rnd() * (box[3] - box[1])]; if (inR(p, ring) && pieces.some((r) => inR(p, r))) { hits++; if (o?.usable && inR(p, o.usable)) wrong++; } }
      const A = (box[2] - box[0]) * (box[3] - box[1]);
      if (o) { found++; expect(o.area, `plot ${k}`).not.toBeNull(); }
      expect(Math.abs((o?.area ?? 0) - (hits / N) * A), `plot ${k}`).toBeLessThan((6 * Math.sqrt(Math.max(hits, 9)) * A) / N);
      expect(wrong, `plot ${k}`).toBe(0);
    }
    expect(found).toBeGreaterThan(80);
  });
});
