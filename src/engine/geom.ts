/**
 * Planar geometry helpers. All coordinates are metres in a local projected CRS
 * (UTM 47N for Bangkok); lon/lat never reach this module.
 */
export type Vec2 = [number, number];
/** Closed ring without a repeated closing vertex. */
export type Ring = Vec2[];
/** Outer ring followed by zero or more holes. */
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];

/** Signed shoelace area: positive for counter-clockwise rings. */
export function signedArea(ring: Ring): number {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

export function ringArea(ring: Ring): number {
  return Math.abs(signedArea(ring));
}

export function polygonArea(poly: Polygon): number {
  if (poly.length === 0) return 0;
  return poly.slice(1).reduce((a, h) => a - ringArea(h), ringArea(poly[0]));
}

export function multiPolygonArea(mp: MultiPolygon): number {
  return mp.reduce((a, p) => a + polygonArea(p), 0);
}

export function perimeter(ring: Ring): number {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) s += dist(ring[i], ring[(i + 1) % n]);
  return s;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Shortest distance from point p to segment ab. */
export function distPointSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Drops a repeated closing vertex and consecutive duplicates. */
export function normalizeRing(ring: Ring, eps = 1e-9): Ring {
  const out: Ring = [];
  for (const p of ring) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > eps || Math.abs(q[1] - p[1]) > eps) out.push([p[0], p[1]]);
  }
  if (out.length > 1) {
    const f = out[0];
    const l = out[out.length - 1];
    if (Math.abs(f[0] - l[0]) <= eps && Math.abs(f[1] - l[1]) <= eps) out.pop();
  }
  return out;
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1])
  );
}

function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;
  return false;
}

export type RingIssue =
  | { kind: 'too-few-vertices'; count: number }
  | { kind: 'zero-area' }
  | { kind: 'self-intersection'; edgeA: number; edgeB: number };

/** Validates a plot ring. O(n²) — fine for plots up to a few hundred vertices. */
export function validateRing(input: Ring): RingIssue[] {
  const ring = normalizeRing(input);
  const n = ring.length;
  if (n < 3) return [{ kind: 'too-few-vertices', count: n }];
  const issues: RingIssue[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // adjacent edges share a vertex by construction
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsIntersect(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) {
        issues.push({ kind: 'self-intersection', edgeA: i, edgeB: j });
      }
    }
  }
  if (ringArea(ring) < 1e-6) issues.push({ kind: 'zero-area' });
  return issues;
}
