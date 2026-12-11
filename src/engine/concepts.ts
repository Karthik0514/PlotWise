/**
 * Condo concept designs inside the permitted envelope (pure; UTM metres).
 *
 *   A "Podium + tower": one tower standing on a wider podium.
 *   B "Twin slabs": two separate slab blocks, side by side or end to end.
 *
 * The generator tries building sizes, positions and directions (the road frontage and the plot's long
 * edges) and keeps the arrangement that uses the most permitted floor area without odd proportions.
 * CONCEPT_PARAMS are design choices, not legal values. They only ever make a concept smaller than the law
 * allows. Law enters in three places, none of which a design choice can override:
 *   - every floor is cut from the envelope plate of the same level (setbacks, road height, height cap);
 *   - floors stop at the permitted floor area, and the ground footprint at the open-space limit;
 *   - the checklist re-verifies the finished concept independently.
 * Every floor stands on the floor below it (tests/concepts.test.ts).
 */
import { MultiPolygon, Ring, Vec2, distPointSegment, multiPolygonArea } from './geom';
import { intersectPolys, subtractCapsules, CapsuleSpec } from './setback';
import { EnvelopeResult, allowedHeightAt } from './envelope';
import { Box, FramedSite, allowedOver, boxArea, boxCentre, boxPoly, fits, framesFor, freeSpans, grow, inside, toWorld } from './massing';

export interface ConceptFloor { index: number; base: number; top: number; polygons: MultiPolygon; area: number; part: 'podium' | 'tower' | 'slab' | 'courtyard' | 'lower tier' | 'middle tier' | 'upper tier' }
/** What ended the building's growth. */
export type StopReason = 'floor-area' | 'road-height' | 'height-cap' | 'proportions' | 'no-fit';
/** A and B are built here, C to F in strategies.ts. */
export type ConceptId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export interface Concept {
  id: ConceptId;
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
  /** Why there are no more floors; absent on hand-made concepts. */
  stop?: StopReason;
  /** Clear distance between separate buildings (B, F) or across the court (D), m. */
  gap?: number;
  /** What stopped it, in words, where the general wording for `stop` would not be right. */
  why?: string;
}

export interface ConceptInput {
  plot: Ring;
  envelope: EnvelopeResult;
  /** Orientation: unit vector along the main frontage (preferred direction). */
  frontDir: Vec2;
  /** Target floor area (permitted GFA; pass slightly less when the cap is exclusive). */
  targetGfa: number;
  /** Max building coverage from the open-space rules, m². */
  maxCoverage: number;
}

/** Design choices (typical condominium dimensions), not legal values. */
export const CONCEPT_PARAMS = {
  /** Tower plates tried, length × depth in m. */
  towerPlates: [[56, 26], [48, 25], [42, 24], [36, 24], [32, 22], [28, 20], [24, 18], [30, 14], [20, 15]] as [number, number][],
  /** Slab depths tried, m: 18 = homes both sides of a corridor. */
  slabDepths: [20, 18, 16, 14],
  slabMinLength: 24,
  slabMaxLength: 76,
  slabGap: 12, // A-SEP: assumed minimum spacing between slabs (rule not researched)
  /** Preferred spacing as a share of the slab height (daylight), above the 12 m minimum. */
  slabGapRatio: 0.25,
  /** A building is kept no taller than this many times its depth. */
  maxSlenderness: 8.5,
  podiumMaxStoreys: 4,
  /** Podium plate at most this many times the tower plate. */
  podiumMaxRatio: 5,
  coverageUse: 0.95, // buildings cover ≤ 95 % of the maximum coverage
};

/**
 * Numerical margin (not law): every Clipper step snaps new crossing points to the 1 mm grid, which
 * can eat the envelope plates' sub-mm clearance (measured: a slab vertex 0.2 mm inside 6 m on M).
 * A floor whose edge follows the setback line (podiums on irregular plots) is therefore clipped against
 * plates inset by CONCEPT_PAD (2 mm, = T2 rounding pad) using the same capsule subtraction as T2.
 * Rectangles placed by massing.ts already keep 20 mm clear, so they are clipped against the plate itself.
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
const clip = (shape: MultiPolygon, plate: MultiPolygon, clear: boolean) => intersectPolys(shape, clear ? plate : inset(plate));
export const m1 = (x: number) => String(Math.round(x * 10) / 10);
export const floorsUnder = (env: EnvelopeResult, h: number) => { let n = 0; while (n < env.floors.length && env.floors[n].top <= h) n++; return n; };
export const offCentre = (site: FramedSite, b: Box) => { const c = boxCentre(b); return Math.hypot(c[0] - site.centre[0], c[1] - site.centre[1]) / site.radius; };
/** lo…hi in equal steps no longer than `step`. */
export const spread = (lo: number, hi: number, step: number) => { if (hi < lo) return []; const n = Math.max(1, Math.ceil((hi - lo) / step)); return Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n); };
export const none = (id: ConceptId, name: string, note: string): Concept => ({ id, name, description: '', floors: [], gfa: 0, coverage: 0, height: 0, storeys: 0, notes: [note], stop: 'no-fit' });
export const EMPTY_NOTE = 'The envelope is empty: the setbacks leave no room for a building.';

/** A block that steps back as it rises: `upTo` = floors (from the ground) the box may reach. */
interface Tier { box: Box; upTo: number }
/**
 * Storeys above the height the full plate may reach, won by pulling back one side. Each step must gain at least
 * three storeys and keep a workable plate, so the top reads as a deliberate step and not as a sliced edge.
 */
function stepBacks(site: FramedSite, env: EnvelopeResult, base: Box, upTo: number, limit: number, minSide: number): Tier[] {
  const tiers: Tier[] = [{ box: base, upTo }];
  for (let n = 0; n < 2; n++) {
    const last = tiers[tiers.length - 1];
    const W = last.box.s1 - last.box.s0, D = last.box.t1 - last.box.t0;
    let best: Tier | null = null, gain = 0;
    for (const share of [0.15, 0.25, 0.35]) for (const side of ['s0', 's1', 't0', 't1'] as const) {
      const cut = (side[0] === 's' ? W : D) * share;
      const box = { ...last.box, [side]: last.box[side] + (side[1] === '0' ? cut : -cut) };
      if (box.t1 - box.t0 < minSide || box.s1 - box.s0 < minSide || boxArea(box) < 0.5 * boxArea(base)) continue;
      const f = Math.min(limit, floorsUnder(env, allowedOver(site, box)));
      const g = (f - last.upTo) * boxArea(box);
      if (f >= last.upTo + 3 && g > gain) { gain = g; best = { box, upTo: f }; }
    }
    if (!best) break;
    tiers.push(best);
  }
  return tiers;
}
const tierAt = (tiers: Tier[], k: number) => tiers.find((t) => k < t.upTo)?.box;

// ---------- Concept A: podium + tower ----------
interface TowerPlan { podium: number; tower: number; ap: number }
interface TowerPick extends TowerPlan { site: FramedSite; box: Box; score: number }

export function conceptPodiumTower(i: ConceptInput): Concept {
  const env = i.envelope, P = CONCEPT_PARAMS, id = 'A', name = 'Podium + tower';
  if (!env.floors.length) return none(id, name, EMPTY_NOTE);
  const ground = env.floors[0];
  const cover = Math.min(i.maxCoverage * P.coverageUse, ground.area);
  const picks: TowerPick[] = [];
  for (const site of framesFor(i.plot, i.frontDir, ground.polygons, env.farEdges)) for (const [W, D] of P.towerPlates) {
    const plate = W * D, { t0, t1 } = site.bounds;
    if (plate > cover) continue;
    const slender = Math.floor((P.maxSlenderness * D) / env.floorHeight);
    const plans = new Map<number, TowerPlan | null>();
    const most = Math.min(1, ((slender - 1) * plate + P.podiumMaxStoreys * Math.min(cover, P.podiumMaxRatio * plate)) / i.targetGfa); // no position can use more
    let best: TowerPick | null = null;
    for (const t of spread(t0 + 0.05, t1 - D - 0.05, Math.max(3, (t1 - t0) / 24))) for (const [a, b] of freeSpans(site, t, t + D, W)) for (const s of spread(a, b - W, 6)) {
      const box = { s0: s, s1: s + W, t0: t, t1: t + D };
      const placed = 0.10 * offCentre(site, box) + 0.04 * (1 - site.fit); // sit in the plot, not in a corner
      if (best && most - placed <= best.score) continue; // cannot beat the best so far
      const reach = Math.min(slender, floorsUnder(env, allowedOver(site, box)));
      if (!plans.has(reach)) plans.set(reach, planTower(reach, plate, i.targetGfa, cover));
      const plan = plans.get(reach);
      if (!plan) continue;
      const H = (plan.podium + plan.tower) * env.floorHeight, ratio = plan.ap / plate;
      const score = Math.min(1, (plan.podium * plan.ap + plan.tower * plate) / i.targetGfa)
        - placed
        - 0.10 * Math.max(0, 1.6 - ratio) - 0.02 * Math.max(0, ratio - 3.5) // a base, neither a plinth nor a mall
        - 0.10 * Math.max(0, 1 - H / W) // taller than it is wide where the rules let it
        - (plate < 480 ? 0.03 : 0); // small plates lose too much to lifts and stairs
      if (!best || score > best.score) best = { site, box, ...plan, score };
    }
    if (best) picks.push(best);
  }
  picks.sort((x, y) => y.score - x.score);
  // the podium's real shape depends on the plot: work it out for the best few, then build the winner
  let win: { pick: TowerPick; pod: Podium } | null = null, winScore = -Infinity;
  for (const pick of picks.slice(0, 6)) {
    const want = Math.min(pick.ap, cover);
    const pod = podiumShape(pick, i.frontDir, env.floors[pick.podium - 1].polygons, want);
    const score = pick.score - (pick.podium * (want - multiPolygonArea(pod.shape))) / i.targetGfa;
    if (score > winScore) { win = { pick, pod }; winScore = score; }
  }
  return win ? buildTower(i, win.pick, win.pod) : none(id, name, 'No tower of a workable size fits inside the setbacks on this plot.');
}

/** Storeys and podium plate for a tower that may reach `reach` floors. */
function planTower(reach: number, plate: number, target: number, cover: number): TowerPlan | null {
  const P = CONCEPT_PARAMS;
  let best: TowerPlan | null = null, bestScore = -Infinity;
  const apMax = Math.min(cover, P.podiumMaxRatio * plate), apMin = 1.3 * plate;
  for (let podium = 1; podium <= P.podiumMaxStoreys && reach >= podium + 2; podium++) {
    const tower = Math.min(reach - podium, Math.floor((target - podium * Math.min(apMax, 2.2 * plate)) / plate));
    if (tower < 2 || tower < 1.5 * podium) continue; // the tower dominates its base
    const ap = Math.min(apMax, (0.9995 * target - tower * plate) / podium); // a hair under, so rounding never costs a storey
    if (ap < apMin) continue;
    const total = podium + tower, ideal = total >= 18 ? 4 : total >= 11 ? 3 : total >= 6 ? 2 : 1;
    const score = (podium * ap + tower * plate) / target - 0.04 * Math.abs(podium - ideal);
    if (score > bestScore) { bestScore = score; best = { podium, tower, ap }; }
  }
  return best;
}

/**
 * Podium around the tower: a rectangle grown side by side (towards the road first) until it reaches the wanted
 * area; on irregular plots, where a rectangle stays too small, its edges follow the setback line instead.
 */
interface Podium { shape: MultiPolygon; box: Box; rect: boolean }
function podiumShape(p: TowerPick, frontDir: Vec2, plate: MultiPolygon, want: number): Podium {
  const { site } = p, f = site.frame;
  const out: Vec2 = [frontDir[1], -frontDir[0]]; // towards the road (plot rings run counter-clockwise)
  const alongU = f.u[0] * out[0] + f.u[1] * out[1], alongN = f.n[0] * out[0] + f.n[1] * out[1];
  const toRoad = { s0: -alongU, s1: alongU, t0: -alongN, t1: alongN };
  const sides = (['s0', 's1', 't0', 't1'] as const).flatMap((k) => (toRoad[k] > 0.7 ? [k, k] : [k]));
  const box = { ...p.box };
  const aspect = (b: Box) => { const w = b.s1 - b.s0, d = b.t1 - b.t0; return Math.max(w, d) / Math.min(w, d); };
  for (let moved = true; moved; ) {
    moved = false;
    for (const k of sides) {
      const next = { ...box, [k]: box[k] + (k[1] === '0' ? -0.5 : 0.5) };
      if (boxArea(next) > want || (aspect(next) > 2.6 && aspect(next) > aspect(box)) || !fits(site, next)) continue;
      box[k] = next[k]; moved = true;
    }
  }
  if (boxArea(box) < 0.8 * want) {
    const at = toWorld(f, boxCentre(p.box));
    let lo = 0, hi = 60, shape: MultiPolygon = [];
    for (let n = 0; n < 12; n++) {
      const mid = (lo + hi) / 2;
      const cut = intersectPolys(plate, boxPoly(f, grow(p.box, mid))).filter((poly) => inside(poly, at));
      if (multiPolygonArea(cut) > want) hi = mid; else { lo = mid; shape = cut; }
    }
    if (multiPolygonArea(shape) > 1.12 * boxArea(box)) return { shape, box, rect: false };
  }
  return { shape: boxPoly(f, box), box, rect: true };
}

function buildTower(i: ConceptInput, p: TowerPick, pod: Podium): Concept {
  const env = i.envelope;
  const floors: ConceptFloor[] = [];
  const W = p.box.s1 - p.box.s0, D = p.box.t1 - p.box.t0, plate = W * D;
  let gfa = 0;
  const add = (k: number, shape: MultiPolygon, part: ConceptFloor['part']) => {
    const fl = env.floors[k], polygons = clip(shape, fl.polygons, part === 'tower' || pod.rect), area = multiPolygonArea(polygons);
    if (gfa + area > i.targetGfa) return false;
    floors.push({ index: k, base: fl.base, top: fl.top, polygons, area, part });
    gfa += area;
    return true;
  };
  for (let k = 0; k < p.podium; k++) add(k, pod.shape, 'podium');
  const podArea = floors[0]?.area ?? 0;
  const slender = Math.min(env.floors.length, Math.floor((CONCEPT_PARAMS.maxSlenderness * D) / env.floorHeight));
  const tiers = stepBacks(p.site, env, p.box, Math.min(slender, floorsUnder(env, allowedOver(p.site, p.box))), slender, 13);
  let k = p.podium, full = false;
  for (let b = tierAt(tiers, k); b && !full; b = tierAt(tiers, k)) if (add(k, boxPoly(p.site.frame, b), 'tower')) k++; else full = true;
  const steps = tiers.filter((_, n) => n > 0 && k > tiers[n - 1].upTo).length;
  const podText = pod.rect ? `${m1(pod.box.s1 - pod.box.s0)} × ${m1(pod.box.t1 - pod.box.t0)} m` : `${Math.round(podArea).toLocaleString('en-US')} m² per floor, following the setback line`;
  const stop: StopReason = full || gfa > 0.985 * i.targetGfa ? 'floor-area' : stopAt(env, k, slender);
  return finish('A', 'Podium + tower', `A ${p.podium}-storey podium (${podText}) with a ${m1(W)} × ${m1(D)} m tower of ${k - p.podium} storeys standing on it${steps ? `, stepping back ${steps === 1 ? 'once' : 'twice'} near the top` : ''}.`, floors,
    plate < 480 ? [`Small tower floors (${Math.round(plate)} m²): lifts and stairs would take a large share of each.`] : [], stop);
}
/** Why a building of `k` floors, kept to `slender` floors by its proportions, cannot go higher. */
export const stopAt = (env: EnvelopeResult, k: number, slender: number): StopReason => (k >= env.floors.length && env.stoppedBy === 'height-cap' ? 'height-cap' : k >= slender && slender < env.floors.length ? 'proportions' : 'road-height');

// ---------- Concept B: twin slabs ----------
interface SlabPick { site: FramedSite; boxes: [Box, Box]; gap: number; inLine: boolean; score: number }
const len = (b: Box) => b.s1 - b.s0;
const shorten = (b: Box, share: number): Box => { const c = (b.s0 + b.s1) / 2, h = (Math.min(1, share) * len(b)) / 2; return { ...b, s0: c - h, s1: c + h }; };

export function conceptTwinSlabs(i: ConceptInput): Concept {
  const env = i.envelope, P = CONCEPT_PARAMS, id = 'B', name = 'Twin slabs';
  if (!env.floors.length) return none(id, name, EMPTY_NOTE);
  const ground = env.floors[0];
  const cover = Math.min(i.maxCoverage * P.coverageUse, ground.area);
  const picks: SlabPick[] = [];
  const consider = (site: FramedSite, D: number, a: Box, b: Box, gap: number, inLine: boolean) => {
    const cap = Math.floor((P.maxSlenderness * D) / env.floorHeight);
    const fixed = 0.08 * offCentre(site, { s0: Math.min(a.s0, b.s0), s1: Math.max(a.s1, b.s1), t0: Math.min(a.t0, b.t0), t1: Math.max(a.t1, b.t1) }) + 0.04 * (1 - site.fit) + (inLine ? 0.03 : 0);
    if (picks.length && Math.min(1, (Math.min(cap, env.floors.length) * (boxArea(a) + boxArea(b))) / i.targetGfa) - fixed <= picks[0].score) return; // cannot beat the best so far
    const ra = Math.min(cap, floorsUnder(env, allowedOver(site, a))), rb = Math.min(cap, floorsUnder(env, allowedOver(site, b)));
    if (Math.min(ra, rb) < 2) return;
    for (const share of [1, 0.85, 0.7, 0.55]) {
      const la = Math.max(P.slabMinLength, len(a) * share), lb = Math.max(P.slabMinLength, len(b) * share);
      const ax = la * D, ay = lb * D;
      if (ax + ay > cover) continue;
      // both rise together until the floor area or the envelope stops them
      let g = 0, levels = 0;
      for (; levels < Math.max(ra, rb); levels++) {
        const add = (levels < ra ? ax : 0) + (levels < rb ? ay : 0);
        if (g + add > i.targetGfa) { if (i.targetGfa - g > 0.4 * add) { levels++; g = i.targetGfa; } break; }
        g += add;
      }
      if (levels < 2) continue;
      const H = levels * env.floorHeight, L = Math.max(la, lb), l = Math.min(la, lb);
      const score = Math.min(1, g / i.targetGfa) - fixed
        - 2 * Math.max(0, P.slabGapRatio - gap / H) // daylight between tall slabs
        - 0.05 * Math.max(0, 2 - l / D) - 0.02 * Math.max(0, L / D - 3.6) // slab-like, neither a stub nor a wall
        - 0.05 * Math.max(0, 5 - levels) // two long low sheds are not a condominium
        - 0.05 * (1 - l / L) - 0.10 * (1 - Math.min(levels, ra, rb) / levels);
      if (!picks.length || score > picks[0].score) picks[0] = { site, boxes: [shorten(a, la / len(a)), shorten(b, lb / len(b))], gap, inLine, score };
    }
  };
  for (const site of framesFor(i.plot, i.frontDir, ground.polygons, env.farEdges)) for (const D of P.slabDepths) {
    const { t0, t1 } = site.bounds;
    const bands = spread(t0 + 0.05, t1 - D - 0.05, Math.max(2, (t1 - t0) / 26)).map((t) => ({ t, spans: freeSpans(site, t, t + D, P.slabMinLength) }));
    for (const [n, lo] of bands.entries()) {
      for (const [a, b] of lo.spans) { // end to end in one band
        const L = Math.min(P.slabMaxLength, (b - a - P.slabGap) / 2);
        if (L < P.slabMinLength) continue;
        const gap = Math.min(30, b - a - 2 * L), from = (a + b - 2 * L - gap) / 2;
        consider(site, D, { s0: from, s1: from + L, t0: lo.t, t1: lo.t + D }, { s0: from + L + gap, s1: from + 2 * L + gap, t0: lo.t, t1: lo.t + D }, gap, true);
      }
      for (const hi of bands.slice(n + 1)) { // side by side
        const gap = hi.t - lo.t - D;
        if (gap < P.slabGap - 1e-9 || gap > 45) continue;
        for (const x of lo.spans) for (const y of hi.spans) {
          const from = Math.max(x[0], y[0]), to = Math.min(x[1], y[1]);
          if (to - from < 0.5 * P.slabMinLength) continue;
          let lx = Math.min(P.slabMaxLength, x[1] - x[0]), ly = Math.min(P.slabMaxLength, y[1] - y[0]);
          lx = Math.min(lx, ly * 1.4); ly = Math.min(ly, lx * 1.4);
          const put = (sp: [number, number], L: number, c: number) => Math.max(sp[0], Math.min(sp[1] - L, c - L / 2));
          for (const c of new Set([(from + to) / 2, from, to])) {
            const p = put(x, lx, c), q = put(y, ly, c);
            consider(site, D, { s0: p, s1: p + lx, t0: lo.t, t1: lo.t + D }, { s0: q, s1: q + ly, t0: hi.t, t1: hi.t + D }, gap, false);
          }
        }
      }
    }
  }
  return picks.length ? buildSlabs(i, picks[0]) : none(id, name, `Two slabs at least ${P.slabMinLength} m long and ${P.slabGap} m apart do not fit inside the setbacks on this plot.`);
}

function buildSlabs(i: ConceptInput, p: SlabPick): Concept {
  const env = i.envelope, P = CONCEPT_PARAMS;
  const D = p.boxes[0].t1 - p.boxes[0].t0;
  const cap = Math.min(env.floors.length, Math.floor((P.maxSlenderness * D) / env.floorHeight));
  const tiersOf = (boxes: Box[]) => boxes.map((b) => stepBacks(p.site, env, b, Math.min(cap, floorsUnder(env, allowedOver(p.site, b))), cap, 12));
  const total = (tiers: Tier[][], levels: number) => { let g = 0; for (let k = 0; k < levels; k++) for (const t of tiers) { const b = tierAt(t, k); if (b) g += boxArea(b); } return g; };
  let boxes: Box[] = p.boxes, tiers = tiersOf(boxes);
  // as many storeys as the floor area needs, then trim the slab length so the last storey is a full one
  const reachable = Math.max(...tiers.map((t) => t[t.length - 1].upTo));
  let levels = reachable;
  while (levels > 2 && total(tiers, levels - 1) > i.targetGfa) levels--;
  const all = total(tiers, levels);
  if (all > i.targetGfa) {
    const share = (0.9995 * i.targetGfa) / all;
    if (share > 0.82 && boxes.every((b) => len(b) * share >= P.slabMinLength)) { boxes = boxes.map((b) => shorten(b, share)); tiers = tiersOf(boxes); }
    while (levels > 1 && total(tiers, levels) > i.targetGfa) levels--;
  }
  const floors: ConceptFloor[] = [];
  let gfa = 0;
  for (let k = 0; k < levels; k++) {
    const fl = env.floors[k];
    const shape = tiers.flatMap((t) => { const b = tierAt(t, k); return b ? boxPoly(p.site.frame, b) : []; });
    const polygons = clip(shape, fl.polygons, true), area = multiPolygonArea(polygons);
    if (!area || gfa + area > i.targetGfa) break;
    floors.push({ index: k, base: fl.base, top: fl.top, polygons, area, part: 'slab' });
    gfa += area;
  }
  const [a, b] = boxes.map((x) => m1(len(x)));
  const st = tiers.map((t) => Math.min(floors.length, t[t.length - 1].upTo));
  const gap = p.inLine ? boxes[1].s0 - boxes[0].s1 : p.gap;
  const stop: StopReason = gfa > 0.985 * i.targetGfa || floors.length < reachable ? 'floor-area' : stopAt(env, floors.length, cap);
  return { ...finish('B', 'Twin slabs', `Two separate slabs, ${a === b ? `each ${a} m long` : `${a} m and ${b} m long`} and ${m1(D)} m deep, standing ${m1(gap)} m apart ${p.inLine ? 'end to end' : 'side by side'}, ${st[0] === st[1] ? `${st[0]} storeys each` : `${st[0]} and ${st[1]} storeys`}.`, floors,
    [`The ${m1(gap)} m between the slabs is a design assumption (A-SEP): building-separation rules were not researched.`], stop), gap };
}

export function finish(id: ConceptId, name: string, description: string, floors: ConceptFloor[], notes: string[], stop: StopReason): Concept {
  const gfa = floors.reduce((s, x) => s + x.area, 0);
  const coverage = floors.filter((x) => x.index === 0).reduce((s, x) => s + x.area, 0);
  const height = floors.length ? Math.max(...floors.map((x) => x.top)) : 0;
  const storeys = new Set(floors.map((x) => x.index)).size;
  return { id, name, description, floors, gfa, coverage, height, storeys, notes, stop };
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
  if (c.id === 'B') items.push({ id: 'sep', ruleId: '—', label: 'Distance between the two slabs', status: 'unverified', detail: `${m1(c.gap ?? CONCEPT_PARAMS.slabGap)} m assumed; separation rule not researched (A-SEP)` });
  if (c.id === 'F') items.push({ id: 'towers', ruleId: '—', label: 'Distance between the towers', status: 'unverified', detail: `${m1(c.gap ?? CONCEPT_PARAMS.slabGap)} m or more assumed; separation rule not researched (A-SEP)` });
  if (c.id === 'D') items.push({ id: 'court', ruleId: '—', label: 'Width of the court', status: 'unverified', detail: `${m1(c.gap ?? 0)} m assumed; light-well and facing-window rules not researched (A-SEP)` });
  items.push({ id: 'park', ruleId: '—', label: 'Parking', status: 'unverified', detail: 'parking requirements not researched or checked' });
  items.push({ id: 'gfadef', ruleId: '—', label: 'Floor-area definition', status: 'assumed', detail: 'GFA = gross floor-plate area; legal exclusions (e.g. parking) not applied (A-GFA)' });
  return items;
}
