/**
 * Per-edge setbacks.
 *
 * Legal reading (RESEARCH.md §2): the building must stay at least d_i metres
 * from boundary edge i, for every i. The set of points satisfying that is
 *
 *     buildable = plot − ⋃_i capsule(edge_i, d_i)
 *
 * where capsule(edge, d) is the segment buffered by d with round ends
 * (all points within d of the segment). This is exact for concave plots,
 * reflex corners and mixed distances, and can be empty or multi-part.
 *
 * Implementation: Clipper2 integer geometry in millimetres.
 */
import {
  Clipper,
  Clipper64,
  ClipperOffset,
  ClipType,
  EndType,
  FillRule,
  JoinType,
  Path64,
  Paths64,
  Point64,
} from 'clipper2-js';
import polygonClipping from 'polygon-clipping';
import { MultiPolygon, Polygon, Ring, distPointSegment, multiPolygonArea, normalizeRing, signedArea } from './geom';

const SCALE = 1000; // metres → millimetres
/**
 * Max chord deviation of buffer arcs, in mm. Clipper's arcs are inscribed (chords lie
 * inside the true circle), so every buffer is padded by this amount: results are
 * conservative — never closer than d_i, at most ~12 mm farther.
 */
export const ARC_TOLERANCE_MM = 10;
/** Extra pad for integer (mm) rounding of input and output vertices. */
export const ROUNDING_PAD_MM = 2;

export interface SetbackResult {
  /** Buildable area as polygons (outer ring CCW, holes CW), metres. */
  polygons: MultiPolygon;
  area: number;
  isEmpty: boolean;
  partCount: number;
  /** Boolean engine that produced the result. */
  engine: 'clipper' | 'polygon-clipping';
  /** Every result vertex was checked to be ≥ d_i from edge i. */
  verified: boolean;
  /** Largest shortfall found by the check, metres (0 when verified). */
  worstShortfall: number;
  /** Extra distance (m) added to every setback to escape a degenerate case; 0 normally. */
  perturbation: number;
  /** The legal setbacks exactly as given, per input edge (metres). Never altered. */
  legalSetbacks: number[];
  /**
   * Numerical safety margin of the computation, metres — NOT part of any legal rule.
   * The buildable area may stand back from an edge by up to legal + maxTotal, never less than legal.
   */
  numericalMargin: NumericalMargin;
}

export interface NumericalMargin {
  /** Added to every capsule radius to absorb integer (mm) rounding. */
  roundingPad: number;
  /** Max outward bulge of the circumscribed arc polygon. */
  arcTolerance: number;
  /** Rounding of plot coordinates to the mm grid (half-diagonal). */
  coordinateRounding: number;
  /** Degenerate-case repair (D11); 0 normally. */
  perturbation: number;
  /** Upper bound of all of the above. */
  maxTotal: number;
}

/** Outward perturbations tried, in metres, when verification fails (D11). */
const PERTURBATIONS_M = [0.001, 0.005, 0.01, 0.02];

/** Largest amount by which any result vertex is closer to edge i than d_i (0 = none). */
export function setbackShortfall(polygons: MultiPolygon, ring: Ring, d: number[]): number {
  let worst = 0;
  const n = ring.length;
  // Most vertices are clearly outside most setbacks: compare squared distances first and take the exact
  // distance only when the vertex could be short. The 1e-9 margin far exceeds rounding, so no shortfall is
  // skipped and the returned value is the same as without this shortcut.
  const clear = d.map((x) => x * x * (1 + 1e-9));
  for (const poly of polygons)
    for (const part of poly)
      for (const p of part)
        for (let i = 0; i < n; i++) {
          if (!(d[i] > 0)) continue;
          const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
          const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
          const ex = p[0] - (a[0] + t * dx), ey = p[1] - (a[1] + t * dy);
          if (ex * ex + ey * ey > clear[i]) continue;
          const s = d[i] - distPointSegment(p, ring[i], ring[(i + 1) % n]);
          if (s > worst) worst = s;
        }
  return worst;
}

/** Shortfall above this is treated as an engine error (mm rounding is covered by the pads). */
const VERIFY_TOL = 1e-6;

/**
 * Same behaviour as clipper2-js's internal scanline list (ascending, no duplicates, take the largest),
 * but inserts by binary search. The library searches and re-sorts the whole list on every insert, which
 * took about a fifth of each setback computation. Only speed changes: the sweep sees the same values.
 */
export class ScanlineSet {
  items: number[] = [];
  clear() { this.items.length = 0; }
  isEmpty() { return this.items.length === 0; }
  pollLast() { return this.items.pop(); }
  add(y: number) {
    const a = this.items;
    let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < y) lo = m + 1; else hi = m; }
    if (a[lo] !== y) a.splice(lo, 0, y);
  }
}
function newClipper(): Clipper64 {
  const c = new Clipper64();
  const own = c as unknown as { _scanlineList?: { add?: unknown; pollLast?: unknown } };
  // private field: if a later library version drops it, keep the library's own list
  if (own._scanlineList?.add && own._scanlineList.pollLast) own._scanlineList = new ScanlineSet();
  return c;
}

function toPath(ring: Ring): Path64 {
  const p = new Path64();
  for (const [x, y] of ring) p.push(new Point64(Math.round(x * SCALE), Math.round(y * SCALE)));
  return p;
}

function toRing(path: Path64): Ring {
  return path.map((pt) => [pt.x / SCALE, pt.y / SCALE] as [number, number]);
}

/**
 * 1 inside, -1 outside, 0 on the edge. Exact on the mm grid. Replaces Clipper.pointInPolygon, which in clipper2-js 1.2.4
 * reports some interior points as on the edge; a hole was then left without an owner and dropped (DECISIONS.md D91).
 */
function sideOf(p: Point64, path: Path64): number {
  let inn = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const a = path[j], b = path[i];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)) return 0;
    if ((a.y > p.y) !== (b.y > p.y) && (cross > 0) === (b.y > a.y)) inn = !inn;
  }
  return inn ? 1 : -1;
}

/**
 * Groups Clipper's flat output into polygons. Positive-area paths are outer rings,
 * negative are holes; each hole goes to the smallest outer ring containing it.
 * (clipper2-js 1.2.4's executePolyTree returns nothing — see DECISIONS.md D6.)
 */
function group(paths: Paths64): MultiPolygon {
  const outers = paths.filter((p) => Clipper.area(p) > 0).sort((a, b) => Clipper.area(a) - Clipper.area(b));
  const holes = paths.filter((p) => Clipper.area(p) < 0);
  const polys: { outer: Path64; holes: Path64[] }[] = outers.map((o) => ({ outer: o, holes: [] }));
  for (const h of holes) {
    const owner = polys.find(({ outer }) => {
      for (const pt of h) {
        const r = sideOf(pt as Point64, outer);
        if (r !== 0) return r > 0;
      }
      return false;
    });
    owner?.holes.push(h);
  }
  return polys.map(({ outer, holes: hs }): Polygon => [toRing(outer), ...hs.map(toRing)]);
}

/**
 * Capsule polygon (CCW, mm) that fully CONTAINS the true capsule of radius r around a→b:
 * arc vertices are placed at r / cos(θ/2) so every chord stays ≥ r from the segment,
 * plus ROUNDING_PAD_MM for integer rounding. Built directly — avoids ClipperOffset's
 * internal union pass, roughly halving the cost.
 * `roundA` / `roundB` = false cuts that end square at the end point instead of adding the half-disc
 * (only for a caller that covers the disc there with another capsule).
 */
export function capsulePath(a: Ring[number], b: Ring[number], r: number, roundA = true, roundB = true): Path64 {
  const R = r * SCALE + ROUNDING_PAD_MM;
  const ax = a[0] * SCALE, ay = a[1] * SCALE, bx = b[0] * SCALE, by = b[1] * SCALE;
  const len = Math.hypot(bx - ax, by - ay);
  // half-circle split so chord sagitta ≤ ARC_TOLERANCE_MM
  const step = 2 * Math.acos(Math.max(-1, 1 - ARC_TOLERANCE_MM / R));
  const k = Math.max(2, Math.ceil(Math.PI / step));
  const theta = Math.PI / k;
  const Rv = R / Math.cos(theta / 2); // circumscribed: chords lie outside radius R
  const ux = len > 0 ? (bx - ax) / len : 1;
  const uy = len > 0 ? (by - ay) / len : 0;
  const base = Math.atan2(uy, ux);
  const p = new Path64();
  // around b: from base − π/2 to base + π/2; around a: from base + π/2 to base + 3π/2.
  const push = (cx: number, cy: number, ang: number, rad: number) =>
    p.push(new Point64(Math.round(cx + rad * Math.cos(ang)), Math.round(cy + rad * Math.sin(ang))));
  for (const [cx, cy, start, round] of [[bx, by, base - Math.PI / 2, roundB], [ax, ay, base + Math.PI / 2, roundA]] as const) {
    // (start, R) → mid-vertices at Rv → (start + π, R): each edge is tangent to the
    // radius-R circle, so the polygon circumscribes the half-disc.
    push(cx, cy, start, R);
    if (round) for (let j = 0; j < k; j++) push(cx, cy, start + (j + 0.5) * theta, Rv);
    push(cx, cy, start + Math.PI, R);
  }
  return p;
}

/** 'direct' is used everywhere. The others are references for the tests: 'direct-full' draws the round cap of
 *  every edge (two per corner), which provokes the D11 defect; 'clipper-offset' uses the library's offsetting. */
export type SetbackMethod = 'direct' | 'direct-full' | 'clipper-offset';

/**
 * @param plot     plot ring in metres (any orientation, no closing vertex needed)
 * @param setbacks distance in metres for each edge; edge i runs from vertex i to vertex i+1
 */
export function buildableFootprint(plot: Ring, setbacks: number[], method: SetbackMethod = 'direct'): SetbackResult {
  let ring = normalizeRing(plot);
  let d = setbacks.slice(0, ring.length);
  if (d.length !== ring.length) {
    throw new Error(`setbacks length ${setbacks.length} ≠ edge count ${ring.length}`);
  }
  // Clipper wants a consistent orientation; reverse edges + distances together if CW.
  if (signedArea(ring) < 0) {
    ring = ring.slice().reverse();
    // edge i (v_i→v_{i+1}) becomes reversed edge n-2-i (mod n)
    const n = ring.length;
    d = ring.map((_, k) => setbacks[(n - 2 - k + n) % n]);
  }

  // Robustness: both boolean engines occasionally return a vertex a few cm inside a
  // capsule for specific degenerate inputs (DECISIONS.md D11). Every result is verified;
  // on failure the distances are perturbed outward (stays conservative) and recomputed.
  let res = computeOnce(ring, d, method);
  let perturbation = 0;
  for (const e of PERTURBATIONS_M) {
    if (res.verified) break;
    const dp = d.map((x) => (x > 0 ? x + e : 0));
    const r2 = computeOnce(ring, dp, method);
    // verify against the ORIGINAL distances (the legal requirement)
    const short = setbackShortfall(r2.polygons, ring, d);
    if (short <= VERIFY_TOL) {
      res = { ...r2, verified: true, worstShortfall: short };
      perturbation = e;
    }
  }
  const numericalMargin: NumericalMargin = {
    roundingPad: ROUNDING_PAD_MM / SCALE,
    arcTolerance: ARC_TOLERANCE_MM / SCALE,
    coordinateRounding: Math.SQRT1_2 / SCALE,
    perturbation,
    maxTotal: (ROUNDING_PAD_MM + ARC_TOLERANCE_MM + Math.SQRT1_2) / SCALE + perturbation,
  };
  return { ...res, perturbation, legalSetbacks: setbacks.slice(), numericalMargin };
}

function computeOnce(ring: Ring, d: number[], method: SetbackMethod): Omit<SetbackResult, 'perturbation' | 'legalSetbacks' | 'numericalMargin'> {
  const subject = new Paths64();
  subject.push(toPath(ring));

  const n = ring.length;
  const capsules = new Paths64();
  if (method !== 'clipper-offset') {
    const full = method === 'direct-full';
    // Two edges meet at every corner, and both capsules would contain a disc around it. The one with the
    // larger setback contains the other's, so only that one is drawn round (the later edge if equal): the
    // same union from about half the points, which is what the sweep's running time depends on.
    for (let i = 0; i < n; i++) {
      const before = d[(i + n - 1) % n], after = d[(i + 1) % n];
      if (d[i] > 0) capsules.push(capsulePath(ring[i], ring[(i + 1) % n], d[i], full || !(before > d[i]), full || d[i] > after || !(after > 0)));
    }
  } else {
    // Reference implementation via ClipperOffset (kept for cross-checking in tests).
    // One 2-point open path per edge, batched per distance. Polyline merging and
    // EndType.Joined were rejected: wrong output in clipper2-js 1.2.4 (DECISIONS.md D8).
    const pt = (v: Ring[number]) => new Point64(Math.round(v[0] * SCALE), Math.round(v[1] * SCALE));
    const byDistance = new Map<number, Paths64>();
    for (let i = 0; i < n; i++) {
      if (!(d[i] > 0)) continue;
      const seg = new Path64();
      seg.push(pt(ring[i]), pt(ring[(i + 1) % n]));
      if (!byDistance.has(d[i])) byDistance.set(d[i], new Paths64());
      byDistance.get(d[i])!.push(seg);
    }
    const offset = new ClipperOffset(2.0, ARC_TOLERANCE_MM);
    for (const [di, paths] of byDistance) {
      offset.clear();
      offset.addPaths(paths, JoinType.Round, EndType.Round);
      const sol = new Paths64();
      // clipper2-js open-line offsets use delta as the FULL width (radius = delta / 2).
      // Verified: delta 6 m on a 40 m edge gives 268 m² = 40·6 + π·3² (DECISIONS.md D7).
      offset.execute(2 * (di * SCALE + ARC_TOLERANCE_MM + ROUNDING_PAD_MM), sol);
      for (const p of sol) capsules.push(p);
    }
  }

  // NonZero fill: overlapping positively-oriented capsules union implicitly.
  const c = newClipper();
  c.addSubjectPaths(subject);
  if (capsules.length) c.addClipPaths(capsules);
  const out = new Paths64();
  c.execute(ClipType.Difference, FillRule.NonZero, out);
  let polygons = group(out);
  let engine: SetbackResult['engine'] = 'clipper';
  let worst = setbackShortfall(polygons, ring, d);

  // Fallback: clipper2-js 1.2.4 occasionally misplaces a vertex in Difference (found by
  // property tests, DECISIONS.md D11). Recompute with polygon-clipping and re-verify.
  if (worst > VERIFY_TOL) {
    const toF = (p: Path64) => p.map((q) => [q.x / SCALE, q.y / SCALE] as [number, number]);
    const clip = capsules.map((p) => [toF(p)]) as polygonClipping.Polygon[];
    const res = polygonClipping.difference([ring] as polygonClipping.Polygon, ...clip);
    polygons = res.map((poly) => poly.map((r) => normalizeRing(r as Ring)));
    engine = 'polygon-clipping';
    worst = setbackShortfall(polygons, ring, d);
  }
  const area = multiPolygonArea(polygons);
  return {
    polygons, area, isEmpty: polygons.length === 0, partCount: polygons.length,
    engine, verified: worst <= VERIFY_TOL, worstShortfall: worst,
  };
}

export interface CapsuleSpec { a: Ring[number]; b: Ring[number]; r: number }

/**
 * General form used by the envelope (T4): subject polygons minus the union of capsules.
 * Capsules are circumscribed (conservative, ≤ ARC_TOLERANCE_MM + ROUNDING_PAD_MM over-removal).
 * `engine` lets callers fall back to polygon-clipping when their own verification fails.
 */
export function subtractCapsules(subject: MultiPolygon, caps: CapsuleSpec[], engine: 'clipper' | 'polygon-clipping' = 'clipper'): MultiPolygon {
  if (!subject.length) return [];
  const live = caps.filter((c) => c.r > 0);
  if (!live.length) return subject;
  const capPaths = live.map((c) => capsulePath(c.a, c.b, c.r));
  if (engine === 'clipper') {
    const s = new Paths64();
    for (const poly of subject) for (const ring of poly) s.push(toPath(ring));
    const k = new Paths64();
    for (const p of capPaths) k.push(p);
    const c = newClipper();
    c.addSubjectPaths(s);
    c.addClipPaths(k);
    const out = new Paths64();
    // subject rings: outer CCW (+), holes CW (−) → NonZero keeps holes as holes
    c.execute(ClipType.Difference, FillRule.NonZero, out);
    return group(out);
  }
  const toF = (p: Path64) => p.map((q) => [q.x / SCALE, q.y / SCALE] as [number, number]);
  const res = polygonClipping.difference(subject as polygonClipping.MultiPolygon, ...(capPaths.map((p) => [toF(p)]) as polygonClipping.Polygon[]));
  return res.map((poly) => poly.map((r) => normalizeRing(r as Ring)));
}

/** `a` minus / intersected with the union of `b`, with either engine. Callers must verify the result (D11). */
export function polyBoolean(op: 'difference' | 'intersection', a: MultiPolygon, b: MultiPolygon, engine: 'clipper' | 'polygon-clipping'): MultiPolygon {
  if (engine === 'polygon-clipping') {
    const A = a as polygonClipping.MultiPolygon, B = b as polygonClipping.Polygon[];
    const res = op === 'difference' ? polygonClipping.difference(A, ...B) : polygonClipping.intersection(A, polygonClipping.union(B[0], ...B.slice(1)));
    return res.map((poly) => poly.map((r) => normalizeRing(r as Ring)));
  }
  const s = new Paths64();
  for (const poly of a) for (const ring of poly) s.push(toPath(ring));
  const k = new Paths64();
  for (const poly of b) for (const ring of poly) k.push(toPath(ring));
  const c = newClipper();
  c.addSubjectPaths(s);
  c.addClipPaths(k);
  const out = new Paths64();
  c.execute(op === 'difference' ? ClipType.Difference : ClipType.Intersection, FillRule.NonZero, out);
  return group(out);
}

/** Intersection of two multipolygons (Clipper, mm grid). Used to cut concept massing from envelope plates. */
export function intersectPolys(a: MultiPolygon, b: MultiPolygon): MultiPolygon {
  if (!a.length || !b.length) return [];
  const s = new Paths64();
  for (const poly of a) for (const ring of poly) s.push(toPath(ring));
  const k = new Paths64();
  for (const poly of b) for (const ring of poly) k.push(toPath(ring));
  const c = newClipper();
  c.addSubjectPaths(s);
  c.addClipPaths(k);
  const out = new Paths64();
  c.execute(ClipType.Intersection, FillRule.NonZero, out);
  return group(out);
}
