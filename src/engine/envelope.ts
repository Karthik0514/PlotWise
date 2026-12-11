/**
 * T4 — permitted building envelope as stacked floor plates (pure; UTM metres).
 *
 * Floor k spans [k·f, (k+1)·f] (f = floor-to-floor height, assumption A-FLOORH).
 * plate_k = S1 footprint (T2: ≥ legal setback from every edge)
 *         − ⋃_roads ⋃_segments capsule(far-edge segment, r = top_k / 2 + extra_road)
 * i.e. every point P of floor k satisfies  top_k ≤ 2 · (d(P, far edge) − extra)   (H1, Reg. 55 ข้อ 44)
 * and the stack stops at a height cap (e.g. B-R1 < 23 m) or when the plate is empty.
 * Plates are computed top-down-independent but nested by construction (radius grows with k).
 * Every plate vertex is verified against both constraints; failure → polygon-clipping → flagged.
 */
import { MultiPolygon, Ring, Vec2, distPointSegment, multiPolygonArea, signedArea } from './geom';
import { SetbackResult, buildableFootprint, subtractCapsules, CapsuleSpec } from './setback';
import type { Flag } from './rules/types';

export interface EnvelopeRoad {
  name: string;
  /** Official ROW width (BMA), m. */
  rowWidth: number;
  /** Centreline polylines, UTM metres. */
  centreline: Vec2[][];
  /** Measured gap plot boundary → near ROW edge, m (null = unknown). */
  gap: number | null;
}

export type GapMode = 'assume-zero' | 'as-mapped';

export interface EnvelopeInput {
  /** Plot ring, UTM metres, counter-clockwise. */
  plot: Ring;
  /** Legal setbacks per edge, m (S1: 6 m for high-rise / special-large). */
  setbacks: number[];
  /** Public roads to which H1 is applied (most restrictive wins at every point — A-HROAD). */
  roads: EnvelopeRoad[];
  floorHeight?: number;
  heightCap?: { value: number; inclusive: boolean; ruleId: string } | null;
  /** 'assume-zero' (default, conservative): small mapped gaps (≤ gapAssumeZeroMax) are treated as mapping error. */
  gapMode?: GapMode;
  gapAssumeZeroMax?: number;
  /** Safety stop, m. */
  maxHeight?: number;
}

export interface EnvelopeFloor {
  index: number;
  base: number;
  top: number;
  polygons: MultiPolygon;
  area: number;
}

export interface FarEdge {
  road: string;
  rowWidth: number;
  /** Distance added to every capsule radius, m: gap allowance (A-GAP-H) + simplification deviation. */
  extra: number;
  /** Max deviation of the simplified far edge from the exact one, m (included in `extra`; numerical, not legal). */
  simplifyDeviation: number;
  segments: [Vec2, Vec2][];
}

export interface EnvelopeResult {
  footprint: SetbackResult;
  floors: EnvelopeFloor[];
  /** Σ plate areas, m² — geometric capacity of the envelope (compare with permitted GFA). */
  capacity: number;
  /** Top of the highest non-empty floor, m. */
  maxTop: number;
  groundPlateArea: number;
  /** Why the stack stopped. */
  stoppedBy: 'height-cap' | 'road-plane' | 'empty-footprint' | 'max-height';
  farEdges: FarEdge[];
  floorHeight: number;
  verified: boolean;
  worstViolation: number;
  flags: Flag[];
  ms: number;
}

export const DEFAULT_FLOOR_HEIGHT = 3.2;
export const DEFAULT_GAP_ASSUME_ZERO_MAX = 5;
const NEAR_RANGE = 400; // centreline segments within this distance of the plot define the far edge
const TOL = 1e-6;

export const ENVELOPE_FLAGS = {
  floorHeight: (f: number): Flag => ({ id: 'A-FLOORH', kind: 'assumption', message: `Floor-to-floor height ${f} m (envelope sliced per floor; real designs may differ).` }),
  hroad: (names: string[]): Flag => ({ id: 'A-HROAD', kind: 'assumption', message: `H1 (Reg. 55 ข้อ 44) names "the public road nearest the building"; with no building yet, H1 is applied to every nearby public road with a BMA width (${names.join(', ')}) and the most restrictive wins — conservative.` }),
  corner: (): Flag => ({ id: 'U-H3', kind: 'unresolved', message: 'Corner / two-road relief (Reg. 55 ข้อ 45–46: measure to the wider road) not applied — would relax the envelope near the narrower road.' }),
  gap: (items: string[]): Flag => ({ id: 'A-GAP-H', kind: 'assumption', message: `Mapped gap between plot and ROW treated as mapping error for the height rule (far edge moved toward the plot): ${items.join('; ')}. Lowers allowed height by 2 × gap — conservative.` }),
  publicRoad: (): Flag => ({ id: 'A-PUBLICROAD', kind: 'assumption', message: 'Roads without a BMA width (e.g. unnamed service roads touching the plot) are assumed NOT to be public roads. If one is public, H1 measured from it would be far more restrictive.' }),
  fireLane: (): Flag => ({ id: 'A-S2', kind: 'assumption', message: 'S2 6 m fire-engine lane assumed to fit within the 6 m setback band (INTERPRETATION) — no extra volume removed.' }),
  lowRise: (): Flag => ({ id: 'A-LOWRISE', kind: 'assumption', message: 'Below 23 m the law allows smaller setbacks (Reg. 55 ข้อ 41/50); 6 m is kept — conservative.' }),
  flat: (): Flag => ({ id: 'A-FLAT', kind: 'assumption', message: 'Heights measured from a flat ground/road level (Reg. 55 ข้อ 44 ¶2).' }),
  noAbs: (): Flag => ({ id: 'U-ABSHEIGHT', kind: 'unresolved', message: 'No absolute height controls checked (e.g. airport or other special zones).' }),
  unverified: (w: number): Flag => ({ id: 'X-UNVERIFIED', kind: 'unresolved', message: `Envelope verification failed: a plate vertex violates a constraint by ${(w * 1000).toFixed(1)} mm.` }),
};

const cross = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/**
 * Far ROW edge of a road, on the side away from the plot: each nearby centreline segment is
 * offset by ROW/2; consecutive offsets are joined by chords (conservative at bends) and the run
 * ends are extended tangentially so distance is measured perpendicular to the edge line.
 */
export const SIMPLIFY_EPS = 0.2;

function douglasPeucker(pts: Vec2[], eps: number): { pts: Vec2[]; dev: number } {
  if (pts.length <= 2) return { pts, dev: 0 };
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let worst = -1, idx = -1;
    for (let k = i + 1; k < j; k++) { const d = distPointSegment(pts[k], pts[i], pts[j]); if (d > worst) { worst = d; idx = k; } }
    if (worst > eps) { keep[idx] = 1; stack.push([i, idx], [idx, j]); }
  }
  const out = pts.filter((_, k) => keep[k]);
  // actual deviation: every original point to the simplified polyline
  let dev = 0;
  for (const p of pts) { let m = Infinity; for (let k = 0; k + 1 < out.length; k++) m = Math.min(m, distPointSegment(p, out[k], out[k + 1])); dev = Math.max(dev, m); }
  return { pts: out, dev };
}

/**
 * Far ROW edge of a road, on the side away from the plot: each nearby centreline segment is
 * offset by ROW/2; consecutive offsets are joined by chords (conservative at bends) and each run is
 * simplified (Douglas–Peucker, SIMPLIFY_EPS); the measured deviation is returned so callers can add it
 * to the allowance. Runs reach NEAR_RANGE beyond the plot, so cut ends only matter above 2 × NEAR_RANGE.
 * (A tangential end-extension was tried and removed: on curved roads it swung back toward the plot
 * and over-restricted by ~10 m — TRIALS T4.)
 */
export function farEdgeOf(road: EnvelopeRoad, plot: Ring): { segments: [Vec2, Vec2][]; deviation: number } {
  const c: Vec2 = [plot.reduce((s, p) => s + p[0], 0) / plot.length, plot.reduce((s, p) => s + p[1], 0) / plot.length];
  let plotR = 0;
  for (const p of plot) plotR = Math.max(plotR, Math.hypot(p[0] - c[0], p[1] - c[1]));
  const h = road.rowWidth / 2;
  const segments: [Vec2, Vec2][] = [];
  let deviation = 0;
  for (const line of road.centreline) {
    let run: [Vec2, Vec2][] = [];
    const flush = () => {
      if (!run.length) return;
      const pts: Vec2[] = [run[0][0]];
      run.forEach((sg, i) => { if (i > 0) pts.push(sg[0]); pts.push(sg[1]); }); // chords are implicit between consecutive points
      const dedup = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-9);
      const { pts: simp, dev } = douglasPeucker(dedup, SIMPLIFY_EPS);
      deviation = Math.max(deviation, dev);
      for (let i = 0; i + 1 < simp.length; i++) segments.push([simp[i], simp[i + 1]]);
      run = [];
    };
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L === 0) continue;
      if (distPointSegment(c, a, b) > NEAR_RANGE + plotR) { flush(); continue; }
      const side = Math.sign(cross(a, b, c)) || 1; // plot side; far edge on the other side
      const nx = (-(b[1] - a[1]) / L) * h * -side, ny = ((b[0] - a[0]) / L) * h * -side;
      run.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]]);
    }
    flush();
  }
  return { segments, deviation };
}

/** Allowed height at a point from H1: 2 · min over roads (d(P, far edge) − extra). Infinity if no road. */
export function allowedHeightAt(p: Vec2, farEdges: FarEdge[]): number {
  let m = Infinity;
  for (const fe of farEdges) for (const [a, b] of fe.segments) m = Math.min(m, distPointSegment(p, a, b) - fe.extra);
  return 2 * m;
}

function minDistance(polys: MultiPolygon, farEdges: FarEdge[]): number {
  let m = Infinity;
  for (const fe of farEdges) for (const [a, b] of fe.segments) {
    for (const poly of polys) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      m = Math.min(m, distPointSegment(p, a, b) - fe.extra, distPointSegment(a, p, q) - fe.extra, distPointSegment(b, p, q) - fe.extra);
    }
  }
  return m;
}

function plateViolation(polys: MultiPolygon, top: number, plot: Ring, setbacks: number[], farEdges: FarEdge[]): number {
  let worst = 0;
  const n = plot.length;
  for (const poly of polys) for (const ring of poly) for (const v of ring) {
    for (let i = 0; i < n; i++) if (setbacks[i] > 0) worst = Math.max(worst, setbacks[i] - distPointSegment(v, plot[i], plot[(i + 1) % n]));
    if (farEdges.length) worst = Math.max(worst, top - allowedHeightAt(v, farEdges));
  }
  return worst;
}

export function computeEnvelope(input: EnvelopeInput): EnvelopeResult {
  const t0 = performance.now();
  const f = input.floorHeight ?? DEFAULT_FLOOR_HEIGHT;
  const gapMode = input.gapMode ?? 'assume-zero';
  const gapMax = input.gapAssumeZeroMax ?? DEFAULT_GAP_ASSUME_ZERO_MAX;
  const maxH = input.maxHeight ?? 400;
  const plot = signedArea(input.plot) < 0 ? input.plot.slice().reverse() : input.plot;
  const setbacks = signedArea(input.plot) < 0 ? plot.map((_, k) => input.setbacks[(plot.length - 2 - k + plot.length) % plot.length]) : input.setbacks;

  const footprint = buildableFootprint(plot, setbacks);
  const flags: Flag[] = [ENVELOPE_FLAGS.floorHeight(f), ENVELOPE_FLAGS.publicRoad(), ENVELOPE_FLAGS.fireLane(), ENVELOPE_FLAGS.flat(), ENVELOPE_FLAGS.noAbs()];
  const gapNotes: string[] = [];
  const farEdges: FarEdge[] = input.roads.map((r) => {
    const g = r.gap ?? 0;
    const extra = gapMode === 'assume-zero' && g > 0 && g <= gapMax ? g : 0;
    if (extra > 0) gapNotes.push(`${r.name} ${g.toFixed(1)} m`);
    const fe = farEdgeOf(r, plot);
    return { road: r.name, rowWidth: r.rowWidth, extra: extra + fe.deviation, simplifyDeviation: fe.deviation, segments: fe.segments };
  }).filter((fe) => fe.segments.length > 0);
  if (farEdges.length) flags.push(ENVELOPE_FLAGS.hroad(farEdges.map((fe) => `${fe.road} ${Number(fe.rowWidth.toFixed(2))} m`)));
  if (farEdges.length > 1) flags.push(ENVELOPE_FLAGS.corner());
  if (gapNotes.length) flags.push(ENVELOPE_FLAGS.gap(gapNotes));
  if (input.heightCap && input.heightCap.value <= 23) flags.push(ENVELOPE_FLAGS.lowRise());

  const floors: EnvelopeFloor[] = [];
  let stoppedBy: EnvelopeResult['stoppedBy'] = 'max-height';
  let worst = 0;
  let plate: MultiPolygon = footprint.polygons;
  if (!plate.length) stoppedBy = 'empty-footprint';
  let dmin = plate.length ? minDistance(plate, farEdges) : Infinity;
  for (let k = 0; plate.length; k++) {
    const base = k * f, top = (k + 1) * f;
    const cap = input.heightCap;
    if (cap && (cap.inclusive ? top > cap.value + TOL : top >= cap.value - TOL)) { stoppedBy = 'height-cap'; break; }
    if (top > maxH) { stoppedBy = 'max-height'; break; }
    if (top / 2 > dmin - TOL) {
      // the road plane cuts into this floor: subtract far-edge capsules of radius top/2 + extra
      const caps: CapsuleSpec[] = [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const poly of plate) for (const [x, y] of poly[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      for (const fe of farEdges) {
        const r = top / 2 + fe.extra;
        for (const [a, b] of fe.segments) {
          // cull: segment bbox farther than r from the plate bbox cannot cut the plate
          if (Math.max(a[0], b[0]) < x0 - r || Math.min(a[0], b[0]) > x1 + r || Math.max(a[1], b[1]) < y0 - r || Math.min(a[1], b[1]) > y1 + r) continue;
          caps.push({ a, b, r });
        }
      }
      let next = subtractCapsules(plate, caps);
      let v = plateViolation(next, top, plot, setbacks, farEdges);
      if (v > TOL) { next = subtractCapsules(plate, caps, 'polygon-clipping'); v = plateViolation(next, top, plot, setbacks, farEdges); }
      worst = Math.max(worst, v);
      plate = next.filter((poly) => Math.abs(signedArea(poly[0])) > 1e-4);
      dmin = plate.length ? minDistance(plate, farEdges) : Infinity;
      if (!plate.length) { stoppedBy = 'road-plane'; break; }
    }
    floors.push({ index: k, base, top, polygons: plate, area: multiPolygonArea(plate) });
  }
  if (worst > TOL) flags.push(ENVELOPE_FLAGS.unverified(worst));
  const capacity = floors.reduce((s, x) => s + x.area, 0);
  return {
    footprint, floors, capacity,
    maxTop: floors.length ? floors[floors.length - 1].top : 0,
    groundPlateArea: floors[0]?.area ?? 0,
    stoppedBy, farEdges, floorHeight: f,
    verified: worst <= TOL && footprint.verified, worstViolation: worst,
    flags, ms: performance.now() - t0,
  };
}
