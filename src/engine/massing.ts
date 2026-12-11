/**
 * Rectangle fitting for the concept designs (pure; UTM metres). Design aids, not rules: everything
 * placed with these helpers is still cut from the envelope plates and re-verified in concepts.ts.
 *
 * All work happens in a frame turned to the building's direction, where a building is an
 * axis-aligned box and every question ("does it fit?", "how tall may it be?") is exact and cheap.
 */
import { MultiPolygon, Ring, Vec2, dist } from './geom';
import { FarEdge } from './envelope';

/** s runs along the building, t across it. */
export interface Frame { o: Vec2; u: Vec2; n: Vec2 }
export interface Box { s0: number; s1: number; t0: number; t1: number }
export interface FramedSite {
  frame: Frame;
  /** Preference 0…1: 1 = square to the road frontage, less for other plot edges. */
  fit: number;
  rings: Vec2[][];
  far: { a: Vec2; b: Vec2; extra: number }[];
  bounds: Box;
  centre: Vec2;
  radius: number;
}

/** Clearance kept to the setback line so clipping against the (2 mm inset) plates never shaves a wall. */
const CLEAR = 0.02;
export const toWorld = (f: Frame, p: Vec2): Vec2 => [f.o[0] + f.u[0] * p[0] + f.n[0] * p[1], f.o[1] + f.u[1] * p[0] + f.n[1] * p[1]];
const toFrame = (f: Frame, p: Vec2): Vec2 => { const dx = p[0] - f.o[0], dy = p[1] - f.o[1]; return [dx * f.u[0] + dy * f.u[1], dx * f.n[0] + dy * f.n[1]]; };
export const boxPoly = (f: Frame, b: Box): MultiPolygon => [[[toWorld(f, [b.s0, b.t0]), toWorld(f, [b.s1, b.t0]), toWorld(f, [b.s1, b.t1]), toWorld(f, [b.s0, b.t1])]]];
export const boxArea = (b: Box) => (b.s1 - b.s0) * (b.t1 - b.t0);
export const boxCentre = (b: Box): Vec2 => [(b.s0 + b.s1) / 2, (b.t0 + b.t1) / 2];
export const grow = (b: Box, m: number): Box => ({ s0: b.s0 - m, s1: b.s1 + m, t0: b.t0 - m, t1: b.t1 + m });

/**
 * Directions a building could sensibly follow: the road frontage first, then the plot's other long
 * edges (merged when within 4° of each other, modulo 90°). Each direction gives two frames: along and across.
 */
export function framesFor(plot: Ring, frontDir: Vec2, footprint: MultiPolygon, farEdges: FarEdge[], maxDirections = 4): FramedSite[] {
  const Q = Math.PI / 2;
  const mod = (a: number) => ((a % Q) + Q) % Q;
  const apart = (a: number, b: number) => { const d = Math.abs(mod(a) - mod(b)); return Math.min(d, Q - d); };
  const dirs: { a: number; len: number }[] = [{ a: Math.atan2(frontDir[1], frontDir[0]), len: 0 }];
  const edges = plot.map((p, i) => { const q = plot[(i + 1) % plot.length]; return { a: Math.atan2(q[1] - p[1], q[0] - p[0]), len: dist(p, q) }; }).sort((x, y) => y.len - x.len);
  for (const e of edges) {
    const same = dirs.find((d) => apart(d.a, e.a) < (4 * Math.PI) / 180);
    if (same) same.len += e.len; else if (e.len >= 10) dirs.push({ a: e.a, len: e.len });
  }
  const per = edges.reduce((s, e) => s + e.len, 0);
  const rest = dirs.slice(1).sort((x, y) => y.len - x.len).slice(0, maxDirections - 1);
  const o: Vec2 = [plot.reduce((s, p) => s + p[0], 0) / plot.length, plot.reduce((s, p) => s + p[1], 0) / plot.length];
  return [dirs[0], ...rest].flatMap((d, k) => [0, Q].map((turn) => {
    const u: Vec2 = [Math.cos(d.a + turn), Math.sin(d.a + turn)];
    const frame: Frame = { o, u, n: [-u[1], u[0]] };
    const rings = footprint.flatMap((poly) => poly.map((r) => r.map((p) => toFrame(frame, p))));
    const pts = rings.flat();
    const bounds: Box = { s0: Math.min(...pts.map((p) => p[0])), s1: Math.max(...pts.map((p) => p[0])), t0: Math.min(...pts.map((p) => p[1])), t1: Math.max(...pts.map((p) => p[1])) };
    return {
      frame, rings, bounds, centre: areaCentre(rings), radius: Math.hypot(bounds.s1 - bounds.s0, bounds.t1 - bounds.t0) / 2,
      fit: k === 0 ? 1 : Math.min(0.8, 0.3 + (2 * d.len) / per),
      far: farEdges.flatMap((fe) => fe.segments.map(([a, b]) => ({ a: toFrame(frame, a), b: toFrame(frame, b), extra: fe.extra }))),
    };
  }));
}

function areaCentre(rings: Vec2[][]): Vec2 {
  let A = 0, x = 0, y = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], w = p[0] * q[1] - q[0] * p[1];
    A += w; x += (p[0] + q[0]) * w; y += (p[1] + q[1]) * w;
  }
  return Math.abs(A) < 1e-9 ? [0, 0] : [x / (3 * A), y / (3 * A)];
}

/** Point in polygon (even-odd over all rings). */
export function inside(rings: Vec2[][], p: Vec2): boolean {
  let inn = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inn = !inn;
  }
  return inn;
}

/** Part of segment a→b inside the band t0…t1, as an s-range; null = none. */
function bandRange(a: Vec2, b: Vec2, t0: number, t1: number): [number, number] | null {
  if (Math.max(a[1], b[1]) <= t0 || Math.min(a[1], b[1]) >= t1) return null;
  const at = (t: number) => a[0] + ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]);
  const clip = (p: Vec2) => (p[1] < t0 ? at(t0) : p[1] > t1 ? at(t1) : p[0]);
  const x = clip(a), y = clip(b);
  return x < y ? [x, y] : [y, x];
}

/** Every stretch of the band t0…t1 that is wholly inside the footprint: exactly the boxes that fit. */
export function freeSpans(site: FramedSite, t0: number, t1: number, minLen = 0): [number, number][] {
  const a0 = t0 - CLEAR, a1 = t1 + CLEAR;
  const blocked: [number, number][] = [];
  for (const r of site.rings) for (let i = 0; i < r.length; i++) { const x = bandRange(r[i], r[(i + 1) % r.length], a0, a1); if (x) blocked.push(x); }
  blocked.sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  let end = -Infinity;
  for (const [x, y] of blocked) {
    if (end > -Infinity && x - end - 2 * CLEAR >= Math.max(minLen, 1e-6) && inside(site.rings, [(x + end) / 2, (t0 + t1) / 2])) out.push([end + CLEAR, x - CLEAR]);
    end = Math.max(end, y);
  }
  return out;
}

export const fits = (site: FramedSite, b: Box) => freeSpans(site, b.t0, b.t1).some(([x, y]) => x <= b.s0 + 1e-9 && y >= b.s1 - 1e-9);

const ptBox = (p: Vec2, b: Box) => Math.hypot(Math.max(b.s0 - p[0], 0, p[0] - b.s1), Math.max(b.t0 - p[1], 0, p[1] - b.t1));
function ptSeg(x: number, y: number, a: Vec2, b: Vec2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const k = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
  return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
}
/** Lowest height the road rule allows anywhere over the box (Reg. 55 cl. 44: 2 × distance to the far road edge), less 5 cm. */
export function allowedOver(site: FramedSite, b: Box): number {
  let m = Infinity;
  const cs = (b.s0 + b.s1) / 2, ct = (b.t0 + b.t1) / 2, half = Math.hypot(b.s1 - b.s0, b.t1 - b.t0) / 2;
  for (const f of site.far) {
    if (2 * (ptSeg(cs, ct, f.a, f.b) - half - f.extra) >= m) continue; // too far away to be the lowest
    const d = Math.min(ptBox(f.a, b), ptBox(f.b, b), ptSeg(b.s0, b.t0, f.a, f.b), ptSeg(b.s1, b.t0, f.a, f.b), ptSeg(b.s1, b.t1, f.a, f.b), ptSeg(b.s0, b.t1, f.a, f.b));
    m = Math.min(m, 2 * (d - f.extra));
  }
  return m - 0.05;
}
