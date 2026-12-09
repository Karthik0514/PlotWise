/**
 * Condo concept designs inside the permitted envelope (pure; UTM metres).
 *
 * Every concept floor = (concept massing shape) ∩ (envelope plate of that floor), so each floor lies
 * inside the legal volume by construction; the checklist re-verifies it independently.
 *   A "Podium + tower": low podium (coverage-limited) + one rectangular tower placed where the
 *     road-height plane allows the most floors.
 *   B "Twin slabs": two parallel 18 m-deep slabs set back from the frontage, cut by the envelope.
 * Floors are added until the target floor area (permitted GFA) is reached or the envelope stops them.
 */
import { MultiPolygon, Ring, Vec2, distPointSegment, multiPolygonArea } from './geom';
import { intersectPolys, subtractCapsules, CapsuleSpec } from './setback';
import { EnvelopeResult, FarEdge, allowedHeightAt } from './envelope';

export interface ConceptFloor { index: number; base: number; top: number; polygons: MultiPolygon; area: number; part: 'podium' | 'tower' | 'slab' }
export interface Concept {
  id: 'A' | 'B';
  name: string;
  description: string;
  floors: ConceptFloor[];
  gfa: number;
  /** Ground-floor footprint area (building coverage), m². */
  coverage: number;
  height: number;
  /** Count of storeys (distinct floor indices). */
  storeys: number;
  notes: string[];
}

export interface ConceptInput {
  plot: Ring;
  envelope: EnvelopeResult;
  /** Orientation: unit vector along the main frontage (concepts align to it). */
  frontDir: Vec2;
  /** Target floor area (permitted GFA; pass slightly less when the cap is exclusive). */
  targetGfa: number;
  /** Max building coverage from the open-space rules, m². */
  maxCoverage: number;
}

export const CONCEPT_PARAMS = {
  podiumStoreys: 4,
  towerWidth: 45, // along frontage
  towerDepth: 25,
  slabDepth: 18,
  slabGap: 12, // A-SEP: assumed spacing between slabs (rule not researched)
  coverageUse: 0.95, // podium / slabs use ≤ 95 % of max coverage
  podiumShare: 0.35, // podium takes ≤ 35 % of the target floor area
};

// ---------- small geometry helpers in a frame aligned to the frontage ----------
type Frame = { o: Vec2; u: Vec2; n: Vec2 };
const toWorld = (f: Frame, s: number, t: number): Vec2 => [f.o[0] + f.u[0] * s + f.n[0] * t, f.o[1] + f.u[1] * s + f.n[1] * t];
const toFrame = (f: Frame, p: Vec2): [number, number] => { const dx = p[0] - f.o[0], dy = p[1] - f.o[1]; return [dx * f.u[0] + dy * f.u[1], dx * f.n[0] + dy * f.n[1]]; };
const rectPoly = (f: Frame, s0: number, s1: number, t0: number, t1: number): MultiPolygon => [[[toWorld(f, s0, t0), toWorld(f, s1, t0), toWorld(f, s1, t1), toWorld(f, s0, t1)]]];

function frameFor(plot: Ring, frontDir: Vec2): Frame {
  const u = frontDir;
  let n: Vec2 = [-u[1], u[0]];
  // n points into the plot (towards the centroid from the front)
  const c: Vec2 = [plot.reduce((s, p) => s + p[0], 0) / plot.length, plot.reduce((s, p) => s + p[1], 0) / plot.length];
  const tMin = Math.min(...plot.map((p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]));
  const tMax = Math.max(...plot.map((p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]));
  void tMin; void tMax;
  return { o: c, u, n };
}

function bounds(f: Frame, polys: MultiPolygon) {
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const poly of polys) for (const p of poly[0]) { const [s, t] = toFrame(f, p); s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  return { s0, s1, t0, t1 };
}

/** Lowest allowed height over a convex polygon (min over far-edge segments of distance to it). */
function minAllowedOver(rect: Vec2[], farEdges: FarEdge[]): number {
  let m = Infinity;
  for (const fe of farEdges) for (const [a, b] of fe.segments) {
    let d = Infinity;
    for (let i = 0; i < rect.length; i++) {
      const p = rect[i], q = rect[(i + 1) % rect.length];
      d = Math.min(d, distPointSegment(p, a, b), distPointSegment(a, p, q), distPointSegment(b, p, q));
    }
    m = Math.min(m, 2 * (d - fe.extra));
  }
  return m;
}

/**
 * Numerical margin (not law): every Clipper step snaps new crossing points to the 1 mm grid, which
 * can eat the envelope plates' sub-mm clearance (measured: a slab vertex 0.2 mm inside 6 m on M).
 * Concept floors are therefore clipped against plates inset by CONCEPT_PAD (2 mm, = T2 rounding pad)
 * using the same capsule subtraction as T2.
 */
export const CONCEPT_PAD = 0.002;
const insetCache = new WeakMap<MultiPolygon, MultiPolygon>();
function inset(mp: MultiPolygon): MultiPolygon {
  let r = insetCache.get(mp);
  if (!r) {
    const caps: CapsuleSpec[] = [];
    for (const poly of mp) for (const ring of poly) for (let k = 0; k < ring.length; k++) caps.push({ a: ring[k], b: ring[(k + 1) % ring.length], r: CONCEPT_PAD });
    r = subtractCapsules(mp, caps);
    insetCache.set(mp, r);
  }
  return r;
}
const clip = (shape: MultiPolygon, plate: MultiPolygon) => intersectPolys(shape, inset(plate));
const floorsOf = (env: EnvelopeResult) => env.floors;

// ---------- Concept A: podium + tower ----------
export function conceptPodiumTower(i: ConceptInput): Concept {
  const env = i.envelope;
  const P = CONCEPT_PARAMS;
  const notes: string[] = [];
  const floors: ConceptFloor[] = [];
  if (!env.floors.length) return { id: 'A', name: 'Podium + tower', description: '', floors, gfa: 0, coverage: 0, height: 0, storeys: 0, notes: ['Envelope is empty.'] };
  const f = frameFor(i.plot, i.frontDir);
  const ground = env.floors[0].polygons;
  const b = bounds(f, ground);
  // podium: strip from the front, depth chosen (bisection) so area ≈ min(coverage limit, ground plate)
  const podiumStoreys = Math.min(P.podiumStoreys, env.floors.length);
  const targetCov = Math.min(i.maxCoverage * P.coverageUse, env.floors[0].area, (P.podiumShare * i.targetGfa) / podiumStoreys);
  let lo = 0, hi = b.t1 - b.t0, podium: MultiPolygon = [];
  for (let it = 0; it < 30; it++) {
    const mid = (lo + hi) / 2;
    const cut = intersectPolys(ground, rectPoly(f, b.s0 - 1, b.s1 + 1, b.t0 - 1, b.t0 + mid));
    if (multiPolygonArea(cut) > targetCov) hi = mid; else { lo = mid; podium = cut; }
  }
  let gfa = 0;
  for (let k = 0; k < podiumStoreys; k++) {
    const fl = env.floors[k];
    const polys = clip(podium, fl.polygons);
    const area = multiPolygonArea(polys);
    if (gfa + area > i.targetGfa) { notes.push(`Podium floor ${k + 1} omitted: would exceed the permitted floor area.`); break; }
    floors.push({ index: k, base: fl.base, top: fl.top, polygons: polys, area, part: 'podium' });
    gfa += area;
  }
  // tower: search positions (5 m grid) maximising the number of floors the rectangle fits
  const W = P.towerWidth, D = P.towerDepth, rectArea = W * D;
  let best: { s: number; t: number; h: number } | null = null;
  for (let s = b.s0; s + W <= b.s1; s += 5) for (let t = b.t0; t + D <= b.t1; t += 5) {
    const corners = [toWorld(f, s, t), toWorld(f, s + W, t), toWorld(f, s + W, t + D), toWorld(f, s, t + D)];
    const inGround = multiPolygonArea(intersectPolys(ground, [[corners]]));
    if (inGround < rectArea - 0.5) continue; // must sit wholly inside the S1 footprint
    const h = minAllowedOver(corners, env.farEdges) - 0.05;
    if (!best || h > best.h) best = { s, t, h };
  }
  if (!best) notes.push(`No ${W} × ${D} m tower position fits inside the footprint.`);
  else {
    const tower = rectPoly(f, best.s, best.s + W, best.t, best.t + D);
    for (let k = podiumStoreys; k < env.floors.length && gfa < i.targetGfa; k++) {
      const fl = env.floors[k];
      const polys = clip(tower, fl.polygons);
      const area = multiPolygonArea(polys);
      if (area < rectArea * 0.5) break; // envelope has cut the tower too much — stop
      const take = Math.min(area, Math.max(0, i.targetGfa - gfa));
      if (take < area * 0.999) { notes.push(`Top floor ${k + 1} omitted: would exceed the permitted floor area.`); break; }
      floors.push({ index: k, base: fl.base, top: fl.top, polygons: polys, area, part: 'tower' });
      gfa += area;
    }
  }
  return finish('A', 'Podium + tower', `${podiumStoreys}-storey podium (≤ ${Math.round(P.coverageUse * 100)} % of max coverage) with a ${W} × ${D} m tower placed where the road-height plane allows the most floors.`, floors, notes);
}

// ---------- Concept B: twin slabs ----------
export function conceptTwinSlabs(i: ConceptInput): Concept {
  const env = i.envelope;
  const P = CONCEPT_PARAMS;
  const notes: string[] = [`Slab spacing ${P.slabGap} m is an assumption (A-SEP): building-separation rules were not researched.`];
  const floors: ConceptFloor[] = [];
  if (!env.floors.length) return { id: 'B', name: 'Twin slabs', description: '', floors, gfa: 0, coverage: 0, height: 0, storeys: 0, notes: ['Envelope is empty.'] };
  const f = frameFor(i.plot, i.frontDir);
  const ground = env.floors[0].polygons;
  const b = bounds(f, ground);
  // two bands parallel to the frontage; the pair's position (distance from the back) is searched
  // in 3 m steps for the most floor area under the target, with coverage ≤ the open-space limit.
  const covMax = i.maxCoverage * P.coverageUse;
  const pairAt = (back: number, s0 = b.s0 - 1, s1 = b.s1 + 1) => [...rectPoly(f, s0, s1, back - P.slabDepth, back), ...rectPoly(f, s0, s1, back - 2 * P.slabDepth - P.slabGap, back - P.slabDepth - P.slabGap)];
  const trim = (back: number): MultiPolygon => {
    let bands = pairAt(back);
    if (multiPolygonArea(intersectPolys(ground, bands)) <= covMax) return bands;
    let lo = 0, hi = b.s1 - b.s0; const mid0 = (b.s0 + b.s1) / 2; bands = [];
    for (let it = 0; it < 25; it++) { const L = (lo + hi) / 2; const bb = pairAt(back, mid0 - L / 2, mid0 + L / 2); if (multiPolygonArea(intersectPolys(ground, bb)) > covMax) hi = L; else { lo = L; bands = bb; } }
    return bands;
  };
  // search uses the plain intersection (fast); the chosen placement is re-cut with the inset clip,
  // which only removes area, so the floor-area target still holds.
  const stack = (bands: MultiPolygon, cut = (sh: MultiPolygon, pl: MultiPolygon) => intersectPolys(sh, pl)) => {
    const out: ConceptFloor[] = []; let g = 0; let capped = false;
    for (const fl of floorsOf(env)) {
      const polys = cut(bands, fl.polygons);
      const area = multiPolygonArea(polys);
      if (area < 1) break;
      if (g + area > i.targetGfa) { capped = true; break; }
      out.push({ index: fl.index, base: fl.base, top: fl.top, polygons: polys, area, part: 'slab' }); g += area;
    }
    return { out, g, capped };
  };
  let bestPick: { bands: MultiPolygon; out: ConceptFloor[]; g: number; capped: boolean } | null = null;
  for (let back = b.t1; back - 2 * P.slabDepth - P.slabGap >= b.t0 - 1e-6; back -= 3) {
    const bands = trim(back);
    if (!bands.length) continue;
    const r = stack(bands);
    if (!bestPick || r.g > bestPick.g) bestPick = { bands, ...r };
  }
  if (!bestPick) return finish('B', 'Twin slabs', '', [], [...notes, 'The footprint is too shallow for two slabs.']);
  if (multiPolygonArea(intersectPolys(ground, pairAt(b.t1))) > covMax) notes.push('Slab length limited by the open-space (coverage) limit.');
  if (bestPick.capped) notes.push('Stopped below the next floor: it would exceed the permitted floor area.');
  const final = stack(bestPick.bands, clip);
  floors.push(...final.out.slice(0, bestPick.out.length));
  return finish('B', 'Twin slabs', `Two ${P.slabDepth} m-deep slabs parallel to the frontage, ${P.slabGap} m apart, positioned for the most floor area and cut by the road-height plane.`, floors, notes);
}

function finish(id: 'A' | 'B', name: string, description: string, floors: ConceptFloor[], notes: string[]): Concept {
  const gfa = floors.reduce((s, x) => s + x.area, 0);
  const coverage = floors.filter((x) => x.index === 0).reduce((s, x) => s + x.area, 0);
  const height = floors.length ? Math.max(...floors.map((x) => x.top)) : 0;
  const storeys = new Set(floors.map((x) => x.index)).size;
  return { id, name, description, floors, gfa, coverage, height, storeys, notes };
}

// ---------- checklist ----------
export type CheckStatus = 'pass' | 'fail' | 'assumed' | 'unverified';
export interface ChecklistItem { id: string; ruleId: string; label: string; status: CheckStatus; detail: string }

export interface ChecklistContext {
  plot: Ring;
  setbacks: number[];
  envelope: EnvelopeResult;
  siteArea: number;
  permitted: number;
  permittedInclusive: boolean;
  permittedBinding: string[];
  requiredOpenSpace: (c: Concept) => { required: number; binding: string; permeableMin: number };
  heightCap: { value: number; inclusive: boolean; ruleId: string } | null;
  /** From T3: B-R1 access and P-USE statuses with their flags. */
  access: { status: CheckStatus; detail: string };
  use: { status: CheckStatus; detail: string };
}

/** Largest single-storey floor area (all parts of that storey). */
export function largestFloor(c: Concept): number {
  const by = new Map<number, number>();
  for (const f of c.floors) by.set(f.index, (by.get(f.index) ?? 0) + f.area);
  return Math.max(0, ...by.values());
}

export function checklist(c: Concept, x: ChecklistContext): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
  // GFA
  const gfaOk = x.permittedInclusive ? c.gfa <= x.permitted + 1e-6 : c.gfa < x.permitted;
  items.push({ id: 'gfa', ruleId: x.permittedBinding.join(', '), label: 'Total floor area within permitted', status: gfaOk ? 'pass' : 'fail', detail: `${fmt(c.gfa)} m² ${gfaOk ? (x.permittedInclusive ? '≤' : '<') : '>'} ${fmt(x.permitted)} m² (${Math.round((c.gfa / x.permitted) * 100)} % used)` });
  // S1 + H1 verified per vertex
  let worstS = 0, worstH = 0;
  const n = x.plot.length;
  for (const fl of c.floors) for (const poly of fl.polygons) for (const ring of poly) for (const v of ring) {
    for (let i = 0; i < n; i++) if (x.setbacks[i] > 0) worstS = Math.max(worstS, x.setbacks[i] - distPointSegment(v, x.plot[i], x.plot[(i + 1) % n]));
    if (x.envelope.farEdges.length) worstH = Math.max(worstH, fl.top - allowedHeightAt(v, x.envelope.farEdges));
  }
  items.push({ id: 's1', ruleId: 'B-S1', label: '6 m from every boundary and road', status: worstS <= 1e-6 ? 'pass' : 'fail', detail: worstS <= 1e-6 ? 'every vertex of every floor checked' : `violated by ${(worstS * 1000).toFixed(0)} mm` });
  items.push({ id: 'h1', ruleId: 'B-H1', label: 'Height ≤ 2 × distance to far side of the nearest road', status: worstH <= 1e-6 ? 'assumed' : 'fail', detail: worstH <= 1e-6 ? `every vertex checked; relies on A-HROAD / A-GAP-H / A-PUBLICROAD` : `exceeded by ${worstH.toFixed(2)} m` });
  if (x.heightCap) {
    const ok = x.heightCap.inclusive ? c.height <= x.heightCap.value : c.height < x.heightCap.value;
    items.push({ id: 'cap', ruleId: x.heightCap.ruleId, label: `Height cap ${x.heightCap.inclusive ? '≤' : '<'} ${x.heightCap.value} m`, status: ok ? 'pass' : 'fail', detail: `${c.height.toFixed(1)} m` });
  }
  // open space
  const os = x.requiredOpenSpace(c);
  const open = x.siteArea - c.coverage;
  items.push({ id: 'os', ruleId: os.binding, label: 'Open space', status: open >= os.required ? 'pass' : 'fail', detail: `${fmt(open)} m² open (site − ground footprint) vs ≥ ${fmt(os.required)} m² required` });
  items.push({ id: 'perm', ruleId: 'P-OSR', label: '≥ 50 % of open space permeable', status: 'unverified', detail: `needs ≥ ${fmt(os.permeableMin)} m² of permeable ground — depends on landscape design (A-PERMEABLE)` });
  items.push({ id: 's2', ruleId: 'B-S2', label: '6 m fire-engine road around the building', status: 'assumed', detail: 'fits inside the 6 m setback band if kept uncovered (A-S2, interpretation)' });
  items.push({ id: 'access', ruleId: 'B-R1', label: 'Road access (frontage / road width)', status: x.access.status, detail: x.access.detail });
  items.push({ id: 'use', ruleId: 'P-USE', label: 'Condo size allowed on this road / near station', status: x.use.status, detail: x.use.detail });
  if (c.id === 'B') items.push({ id: 'sep', ruleId: '—', label: 'Distance between the two slabs', status: 'unverified', detail: `${CONCEPT_PARAMS.slabGap} m assumed; separation rule not researched (A-SEP)` });
  items.push({ id: 'park', ruleId: '—', label: 'Parking', status: 'unverified', detail: 'parking requirements not researched or checked' });
  items.push({ id: 'gfadef', ruleId: '—', label: 'Floor-area definition', status: 'assumed', detail: 'GFA = gross floor-plate area; legal exclusions (e.g. parking) not applied (A-GFA)' });
  return items;
}
