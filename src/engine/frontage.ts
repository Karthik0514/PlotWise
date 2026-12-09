/**
 * Road frontage measurement (pure; UTM metres in, metres out).
 *
 * A boundary point "fronts" road R when:
 *  1. its gap to R's right-of-way edge (centreline distance − ROW/2) is within ±gapTol,
 *  2. the boundary edge is roughly parallel to the road there (≤ maxAngleDeg),
 *  3. the road lies on the plot's OUTWARD side of that edge, and
 *  4. the straight line from the point to the road does not cross the plot (concave plots), and
 *  5. the point is not beyond the end of the mapped road (nearest point is not a line end).
 * Each edge is sampled every `step` metres; contiguous fronting samples along the boundary
 * (across vertices) are merged into one "side" — clause 36 and Reg. 33 ask about frontage
 * along one side. Without a ROW width the road cannot be tested: reported, never invented.
 */
import { Ring, Vec2, distPointSegment } from './geom';

export interface RoadLine {
  id: string;
  name: string;
  /** Official right-of-way width, m; null = unknown (road is reported, never used for frontage). */
  rowWidth: number | null;
  /** Centreline polylines (UTM metres). */
  lines: Vec2[][];
}

export interface FrontageOptions {
  /** Max |gap| between boundary and ROW edge, m. Default 3 (outline/centreline accuracy). */
  gapTol?: number;
  maxAngleDeg?: number;
  step?: number;
}

export interface FrontageSide {
  roadId: string;
  roadName: string;
  rowWidth: number;
  /** Boundary length along this side, m (sum of sampled pieces). */
  length: number;
  /** Plot edge indices involved. */
  edges: number[];
  /** Gap stats between plot boundary and ROW edge along the side, m (+ = plot set back from ROW). */
  gapMin: number;
  gapMax: number;
  gapMean: number;
  /** Polyline of the fronting boundary (for the map). */
  path: Vec2[];
}

export interface NearestRoad {
  roadId: string;
  roadName: string;
  rowWidth: number | null;
  /** Minimum distance plot boundary → centreline, m. */
  centrelineDist: number;
  /** centrelineDist − ROW/2; null if width unknown. */
  gap: number | null;
}

export interface FrontageResult {
  sides: FrontageSide[];
  /** Longest side per road. */
  bestByRoad: Record<string, FrontageSide>;
  nearest: NearestRoad[];
  options: Required<FrontageOptions>;
}

/** `beyondEnd`: nearest point is a polyline's first/last vertex reached from beyond it (past the road's end). */
function nearestOnLines(p: Vec2, lines: Vec2[][]): { d: number; q: Vec2; dir: Vec2; beyondEnd: boolean } {
  let best = { d: Infinity, q: [0, 0] as Vec2, dir: [1, 0] as Vec2, beyondEnd: false };
  for (const l of lines) {
    for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy;
      if (L2 === 0) continue;
      const tRaw = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
      const t = Math.max(0, Math.min(1, tRaw));
      const q: Vec2 = [a[0] + t * dx, a[1] + t * dy];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      const beyondEnd = (i === 0 && tRaw < 0) || (i === l.length - 2 && tRaw > 1);
      if (d < best.d) best = { d, q, dir: [dx / Math.sqrt(L2), dy / Math.sqrt(L2)], beyondEnd };
    }
  }
  return best;
}

function segmentsCross(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): boolean {
  const o = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = o(q1, q2, p1), d2 = o(q1, q2, p2), d3 = o(p1, p2, q1), d4 = o(p1, p2, q2);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** ring must be counter-clockwise (outward normal of edge a→b is (dy, −dx)). */
export function measureFrontage(ring: Ring, roads: RoadLine[], opts: FrontageOptions = {}): FrontageResult {
  const o: Required<FrontageOptions> = { gapTol: opts.gapTol ?? 3, maxAngleDeg: opts.maxAngleDeg ?? 20, step: opts.step ?? 0.25 };
  const n = ring.length;
  const cosMax = Math.cos((o.maxAngleDeg * Math.PI) / 180);

  // nearest-road report (all roads, including those without width)
  const nearest: NearestRoad[] = roads
    .map((r) => {
      let d = Infinity;
      for (let i = 0; i < n; i++) d = Math.min(d, nearestOnLines(ring[i], r.lines).d);
      // also check centreline vertices against plot edges (road passing a long edge)
      for (const l of r.lines) for (const v of l) for (let i = 0; i < n; i++) d = Math.min(d, distPointSegment(v, ring[i], ring[(i + 1) % n]));
      return { roadId: r.id, roadName: r.name, rowWidth: r.rowWidth, centrelineDist: d, gap: r.rowWidth == null ? null : d - r.rowWidth / 2 };
    })
    .sort((a, b) => a.centrelineDist - b.centrelineDist);

  // bbox prefilter: only roads whose ROW edge can come within gapTol of the plot are sampled
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  // Clip each road to the segments near the plot (keeps whole-polyline ends so
  // "beyond the road end" is still detected only at true ends).
  const near: (Vec2[][] | null)[] = roads.map((r) => {
    if (r.rowWidth == null) return null;
    const reach = r.rowWidth / 2 + o.gapTol + 1;
    const pieces: Vec2[][] = [];
    for (const l of r.lines) {
      let cur: Vec2[] = [];
      for (let i = 0; i + 1 < l.length; i++) {
        const a = l[i], b = l[i + 1];
        const hit = Math.max(a[0], b[0]) >= minX - reach && Math.min(a[0], b[0]) <= maxX + reach && Math.max(a[1], b[1]) >= minY - reach && Math.min(a[1], b[1]) <= maxY + reach;
        if (hit) { if (!cur.length) cur.push(a); cur.push(b); }
        else if (cur.length) { pieces.push(cur); cur = []; }
      }
      if (cur.length) pieces.push(cur);
    }
    return pieces.length ? pieces : null;
  });
  // A clipped piece's ends are artificial unless they coincide with the original line's ends.
  const isTrueEnd = (ri: number, q: Vec2) => roads[ri].lines.some((l) => (l[0][0] === q[0] && l[0][1] === q[1]) || (l[l.length - 1][0] === q[0] && l[l.length - 1][1] === q[1]));

  // per-sample classification
  type Sample = { edge: number; p: Vec2; len: number; road: number; gap: number };
  const samples: Sample[] = [];
  const anyCandidate = near.some((x) => x !== null);
  for (let i = 0; anyCandidate && i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L === 0) continue;
    const u: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const nOut: Vec2 = [u[1], -u[0]];
    const k = Math.max(1, Math.ceil(L / o.step));
    for (let j = 0; j < k; j++) {
      const t = (j + 0.5) / k;
      const p: Vec2 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      let pick = -1, pickGap = Infinity;
      roads.forEach((r, ri) => {
        const lines = near[ri];
        if (!lines || r.rowWidth == null) return;
        const { d, q, dir, beyondEnd } = nearestOnLines(p, lines);
        if (beyondEnd && isTrueEnd(ri, q)) return; // past the end of the mapped road
        const gap = d - r.rowWidth / 2;
        if (Math.abs(gap) > o.gapTol) return;
        if (Math.abs(u[0] * dir[0] + u[1] * dir[1]) < cosMax) return;
        if ((q[0] - p[0]) * nOut[0] + (q[1] - p[1]) * nOut[1] <= 0) return; // road is inside / behind
        // line of sight: from just outside p to q must not cross another plot edge
        const p0: Vec2 = [p[0] + nOut[0] * 1e-6, p[1] + nOut[1] * 1e-6];
        for (let e = 0; e < n; e++) if (e !== i && segmentsCross(p0, q, ring[e], ring[(e + 1) % n])) return;
        if (Math.abs(gap) < Math.abs(pickGap)) { pick = ri; pickGap = gap; }
      });
      samples.push({ edge: i, p, len: L / k, road: pick, gap: pickGap });
    }
  }

  // merge contiguous runs (cyclic)
  const sides: FrontageSide[] = [];
  const m = samples.length;
  if (m) {
    let start = samples.findIndex((s, idx) => s.road !== samples[(idx - 1 + m) % m].road);
    if (start < 0) start = 0; // all samples same road (or none)
    let run: Sample[] = [];
    const flush = () => {
      if (run.length && run[0].road >= 0) {
        const r = roads[run[0].road];
        const gaps = run.map((s) => s.gap);
        sides.push({
          roadId: r.id, roadName: r.name, rowWidth: r.rowWidth as number,
          length: run.reduce((s, x) => s + x.len, 0),
          edges: [...new Set(run.map((s) => s.edge))],
          gapMin: Math.min(...gaps), gapMax: Math.max(...gaps), gapMean: gaps.reduce((s, g) => s + g, 0) / gaps.length,
          path: run.map((s) => s.p),
        });
      }
      run = [];
    };
    for (let c = 0; c < m; c++) {
      const s = samples[(start + c) % m];
      if (run.length && s.road !== run[0].road) flush();
      run.push(s);
    }
    flush();
  }
  const bestByRoad: Record<string, FrontageSide> = {};
  for (const s of sides) if (!bestByRoad[s.roadId] || s.length > bestByRoad[s.roadId].length) bestByRoad[s.roadId] = s;
  return { sides: sides.sort((a, b) => b.length - a.length), bestByRoad, nearest, options: o };
}
