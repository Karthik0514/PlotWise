/**
 * Does the drawn plot include mapped public road land? (pure; UTM metres in, metres out)
 *
 * The road corridor is the BMA centreline widened by half its official right-of-way width on each
 * side: straight edges, mitred at bends, cut square where the mapped line ends. Roads without an
 * official width cannot be tested (a width is never invented).
 *
 * A plot and a road are in one of three relations, which are never merged:
 *   overlap — part of the plot's AREA lies inside the corridor (more than drawing noise, see below)
 *   touch   — no overlap, and the boundary is within TOUCH_TOL of the corridor edge
 *   gap     — no overlap, and the boundary is further away
 *
 * Neither side of the comparison is a surveyed legal boundary, so an overlap is a question to
 * verify, not a finding about ownership. The input ring is never modified: `usable` is a separate
 * ring that callers may calculate on.
 */
import { MultiPolygon, Polygon, Ring, Vec2, multiPolygonArea, perimeter, polygonArea, ringArea, signedArea } from './geom';
import type { RoadLine } from './frontage';
import { polyBoolean } from './setback';

/** Pieces smaller than this are drawing noise: an outline snapped by hand to the road edge is a touch. */
export const OVERLAP_MIN_AREA = 1; // m²
/** Mean thickness (2 × area / perimeter) below which a long sliver is drawing noise. */
export const OVERLAP_MIN_THICKNESS = 0.05; // m
export const TOUCH_TOL = 0.1; // m

export interface RowOverlap {
  /** Parts of the plot inside any mapped corridor; corridors are merged first, so nothing is counted twice. */
  polygons: MultiPolygon;
  /** Area of `polygons`, UTM m². null = the result failed its own check; do not report a number. */
  area: number | null;
  /** Overlapped roads, largest share first. Shares can add up to more than `area` where corridors cross. */
  roads: { roadId: string; roadName: string; rowWidth: number; area: number }[];
  /** Largest connected part of the plot outside every corridor; null = none left, or not reliable. */
  usable: Ring | null;
  /** Number of parts the corridors leave (2+ = a road divides the plot). */
  parts: number;
  /** Area of the smaller parts, not included in `usable`, UTM m². */
  cutOffArea: number;
}

const mm = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
const ccw = (r: Ring): Ring => (signedArea(r) < 0 ? r.slice().reverse() : r);

/** Corridor pieces (simple CCW polygons, may overlap each other) near the box [x0, y0, x1, y1]. */
export function corridorPieces(road: RoadLine, box: [number, number, number, number]): Ring[] {
  if (road.rowWidth == null) return [];
  const h = road.rowWidth / 2;
  const near = (a: Vec2, b: Vec2, m: number) =>
    Math.max(a[0], b[0]) >= box[0] - m && Math.min(a[0], b[0]) <= box[2] + m && Math.max(a[1], b[1]) >= box[1] - m && Math.min(a[1], b[1]) <= box[3] + m;
  const out: Ring[] = [];
  for (const raw of road.lines) {
    // millimetre grid, and pieces that meet share their corner points exactly: no hairline gaps between them
    const l = raw.map(mm).filter((p, i) => i === 0 || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 1e-6);
    let prev: Vec2 | null = null; // left normal of the previous segment
    for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n: Vec2 = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      if (near(a, b, h * 2)) {
        out.push(ccw(([[a[0] + n[0] * h, a[1] + n[1] * h], a, [a[0] - n[0] * h, a[1] - n[1] * h], [b[0] - n[0] * h, b[1] - n[1] * h], b, [b[0] + n[0] * h, b[1] + n[1] * h]] as Ring).map(mm)));
        if (prev) {
          // fill the wedge on the outside of the bend: mitred, or bevelled if the turn is sharper than 90°
          const turn = prev[0] * n[1] - prev[1] * n[0], dot = prev[0] * n[0] + prev[1] * n[1];
          const s = turn > 0 ? -h : h;
          const p1: Vec2 = [a[0] + prev[0] * s, a[1] + prev[1] * s], p2: Vec2 = [a[0] + n[0] * s, a[1] + n[1] * s];
          const tip: Vec2 = [a[0] + ((prev[0] + n[0]) * s) / (1 + dot), a[1] + ((prev[1] + n[1]) * s) / (1 + dot)];
          if (Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) > 1e-3) out.push(ccw((dot >= 0 ? [a, p1, tip, p2] : [a, p1, p2]).map(mm)));
        }
      }
      prev = n;
    }
  }
  return out;
}

const counts = (p: Polygon) => { const a = polygonArea(p); return a >= OVERLAP_MIN_AREA && (2 * a) / p.reduce((s, r) => s + perimeter(r), 0) >= OVERLAP_MIN_THICKNESS; };

const crosses = (p: Vec2, q: Vec2, a: Vec2, b: Vec2) => {
  const o = (u: Vec2, v: Vec2, w: Vec2) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  return o(a, b, p) * o(a, b, q) < 0 && o(p, q, a) * o(p, q, b) < 0;
};

/** Joins holes (a road ending or looping inside the plot) to the outer ring by a zero-width cut: the
 *  area is exact, and setbacks also apply along the cut, which can only make the result smaller. */
function asSingleRing(poly: Polygon): Ring | null {
  let ring = ccw(poly[0]);
  for (const hole of poly.slice(1)) {
    const h = ccw(hole).slice().reverse();
    const pairs: [number, number, number][] = [];
    ring.forEach((p, i) => h.forEach((q, j) => pairs.push([Math.hypot(p[0] - q[0], p[1] - q[1]), i, j])));
    pairs.sort((x, y) => x[0] - y[0]);
    const edges = [ring, ...poly.slice(1)].flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as const));
    const hit = pairs.find(([, i, j]) => !edges.some(([a, b]) => crosses(ring[i], h[j], a, b)));
    if (!hit) return null;
    const [, i, j] = hit;
    ring = [...ring.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...ring.slice(i)];
  }
  return ring;
}

/** null = the plot does not overlap any mapped right-of-way (it may touch one, or leave a gap). */
export function rowOverlap(plot: Ring, roads: RoadLine[]): RowOverlap | null {
  if (plot.length < 3) return null;
  const ring = ccw(plot);
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const near = roads.map((road) => ({ road, pieces: corridorPieces(road, box).map((p): Polygon => [p]) })).filter((x) => x.pieces.length);
  if (!near.length) return null;
  const corridors = near.flatMap((x) => x.pieces);

  // Either polygon engine can misplace a vertex in rare cases (DECISIONS D11), so each result must
  // balance (inside + outside = plot) and stay clear of the corridors; otherwise the other engine is tried.
  const tol = 0.1 + 0.002 * perimeter(ring);
  const within = (p: Vec2, [r]: Polygon) => r.every((v, i) => { const w = r[(i + 1) % r.length], L = Math.hypot(w[0] - v[0], w[1] - v[1]); return L < 1e-9 || ((w[0] - v[0]) * (p[1] - v[1]) - (w[1] - v[1]) * (p[0] - v[0])) / L > 0.01; });
  for (const engine of ['polygon-clipping', 'clipper'] as const) {
    let inside: MultiPolygon, rest: MultiPolygon, shares: number[];
    try {
      inside = polyBoolean('intersection', [[ring]], corridors, engine);
      rest = polyBoolean('difference', [[ring]], corridors, engine);
      shares = near.map((x) => multiPolygonArea(polyBoolean('intersection', [[ring]], x.pieces, engine).filter(counts)));
    } catch { continue; } // polygon-clipping throws on some degenerate input
    const bad = Math.abs(ringArea(ring) - multiPolygonArea(inside) - multiPolygonArea(rest)) > tol
      || rest.some((p) => p.some((r) => r.some((v) => corridors.some((c) => within(v, c)))));
    if (bad) continue;
    const polygons = inside.filter(counts);
    if (!polygons.length) return null;
    const parts = rest.filter(counts).sort((a, b) => polygonArea(b) - polygonArea(a));
    return {
      polygons, area: multiPolygonArea(polygons),
      roads: near.map((x, i) => ({ roadId: x.road.id, roadName: x.road.name, rowWidth: x.road.rowWidth!, area: shares[i] })).filter((r) => r.area > 0).sort((a, b) => b.area - a.area),
      usable: parts.length ? asSingleRing(parts[0]) : null, parts: parts.length, cutOffArea: multiPolygonArea(parts.slice(1)),
    };
  }
  // Neither engine gave a checked result (typically an outline that crosses itself). Only report an
  // overlap that can be confirmed directly: a point of the outline (every ~1 m) inside a corridor, or a road
  // point inside the outline.
  const inPlot = (p: Vec2) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > p[1]) !== (ring[j][1] > p[1]) && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };
  const outline = ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length], n = Math.max(1, Math.min(500, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])))); return Array.from({ length: n }, (_, k): Vec2 => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });
  const hit = near.filter((x) => x.pieces.some((c) => outline.some((v) => within(v, c)) || c[0].some(inPlot)));
  return hit.length ? { polygons: [], area: null, roads: hit.map((x) => ({ roadId: x.road.id, roadName: x.road.name, rowWidth: x.road.rowWidth!, area: 0 })), usable: null, parts: 0, cutOffArea: 0 } : null;
}

export type RoadRelation = 'overlap' | 'touch' | 'gap';
/** Relation of the drawn plot to one road. `gap` = measured distance plot boundary → right-of-way edge. */
export function roadRelation(roadId: string, gap: number, overlap: RowOverlap | null): RoadRelation {
  if (overlap?.roads.some((r) => r.roadId === roadId)) return 'overlap';
  return gap <= TOUCH_TOL ? 'touch' : 'gap';
}
