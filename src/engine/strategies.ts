/**
 * Four further concept strategies inside the permitted envelope (pure; UTM metres):
 *
 *   C "Single slab": one long block.
 *   D "Courtyard": four joined wings around an open court.
 *   E "Stepped tower": three nested tiers, each standing on the larger one below.
 *   F "Multiple towers": two to four equal, separate towers.
 *
 * They follow the rules of concepts.ts and add none of their own: positions are searched inside the setback
 * footprint, every floor is cut from the envelope plate of the same level, growth stops at the permitted floor
 * area, and concepts.ts checklist() re-verifies the result. STRATEGY_PARAMS are design choices, not law.
 * A strategy that cannot be built in a recognisable form returns no floors and the reason.
 */
import { MultiPolygon, multiPolygonArea } from './geom';
import { intersectPolys } from './setback';
import { EnvelopeResult } from './envelope';
import { Box, FramedSite, allowedOver, boxArea, boxPoly, framesFor, freeSpans, grow } from './massing';
import { CONCEPT_PARAMS, Concept, ConceptFloor, ConceptInput, EMPTY_NOTE, StopReason, finish, floorsUnder, m1, none, offCentre, spread, stopAt } from './concepts';

export const STRATEGY_PARAMS = {
  /** Fewest storeys at which a block still reads as a building of its type. */
  minStoreys: 3,
  /** Single slab: lengths tried, m; at least twice as long as deep. */
  slabLengths: [76, 66, 56, 46, 36, 28],
  wingDepths: [18, 16, 14, 12],
  courtMin: 14,
  courtOuterMax: 100,
  /** The court is kept at least this share of the building height wide (daylight). */
  courtRatio: 0.5,
  /** Stepped tower: ground tier, length × depth in m, and the size of the tiers above it. */
  steppedBases: [[60, 36], [52, 32], [44, 30], [38, 28], [32, 24], [26, 20]] as [number, number][],
  tierScale: [1, 0.8, 0.6],
  minTierSide: 11,
  minTierStoreys: 2,
  pointPlates: [[32, 24], [28, 22], [24, 20], [20, 17]] as [number, number][],
  maxTowers: 4,
};
const S = STRATEGY_PARAMS, P = CONCEPT_PARAMS;

interface Ctx { i: ConceptInput; env: EnvelopeResult; cover: number; sites: FramedSite[] }
const placement = (site: FramedSite, b: Box) => 0.1 * offCentre(site, b) + 0.04 * (1 - site.fit);
const hull = (bs: Box[]): Box => ({ s0: Math.min(...bs.map((b) => b.s0)), s1: Math.max(...bs.map((b) => b.s1)), t0: Math.min(...bs.map((b) => b.t0)), t1: Math.max(...bs.map((b) => b.t1)) });
const slenderFloors = (env: EnvelopeResult, depth: number) => Math.floor((P.maxSlenderness * depth) / env.floorHeight);
const low = (storeys: number) => 0.04 * Math.max(0, 5 - storeys);

/** How far the search got before it failed; the furthest gate names the real obstacle. */
type Gate = 'size' | 'height' | 'cover' | 'area';
const GATES: Gate[] = ['size', 'height', 'cover', 'area'];
class Reached { at: Gate = 'size'; to(g: Gate) { if (GATES.indexOf(g) > GATES.indexOf(this.at)) this.at = g; } }
function obstacle(c: Ctx, r: Reached, size: string, storeys: number): string {
  switch (r.at) {
    case 'size': return `${size} inside the setbacks on this plot.`;
    case 'height': return `Where it fits, the height limits leave fewer than the ${storeys} storeys this design needs.`;
    case 'cover': return `Its ground floor would cover more than the ${Math.round(c.cover).toLocaleString('en-US')} m² this plot allows once the open-space rules are met.`;
    default: return `It would use up the permitted floor area before reaching the ${storeys} storeys this design needs.`;
  }
}

/** Cuts each level from its envelope plate and stops before the permitted floor area is passed. */
function stack(c: Ctx, levels: number, at: (k: number) => { shape: MultiPolygon; part: ConceptFloor['part'] }): { floors: ConceptFloor[]; full: boolean } {
  const floors: ConceptFloor[] = [];
  let gfa = 0;
  for (let k = 0; k < Math.min(levels, c.env.floors.length); k++) {
    const fl = c.env.floors[k], { shape, part } = at(k);
    const polygons = intersectPolys(shape, fl.polygons), area = multiPolygonArea(polygons);
    if (gfa + area > c.i.targetGfa) return { floors, full: true };
    // placed boxes lie wholly inside the plate; if a cut ever removes part of one, stop instead of building a fragment
    if (area < multiPolygonArea(shape) - 0.5) break;
    floors.push({ index: k, base: fl.base, top: fl.top, polygons, area, part });
    gfa += area;
  }
  return { floors, full: gfa > 0.985 * c.i.targetGfa };
}
const reason = (c: Ctx, built: { floors: ConceptFloor[]; full: boolean }, cap: number): StopReason => (built.full ? 'floor-area' : stopAt(c.env, built.floors.length, cap));

// ---------- C: single slab ----------
export function conceptSingleSlab(c: Ctx): Concept {
  const id = 'C', name = 'Single slab', { env, i } = c, r = new Reached();
  let best: { site: FramedSite; box: Box; n: number; cap: number; score: number } | null = null;
  for (const site of c.sites) for (const D of P.slabDepths) {
    const { t0, t1 } = site.bounds, cap = slenderFloors(env, D), minLen = Math.max(P.slabMinLength, 2 * D);
    for (const t of spread(t0 + 0.05, t1 - D - 0.05, Math.max(2, (t1 - t0) / 24))) for (const [a, b] of freeSpans(site, t, t + D, minLen)) {
      for (const L of new Set([...S.slabLengths.filter((x) => x <= b - a), Math.min(P.slabMaxLength, b - a)])) {
        if (L < minLen) continue;
        for (const s of spread(a, b - L, 8)) {
          const box = { s0: s, s1: s + L, t0: t, t1: t + D }, plate = L * D, placed = placement(site, box);
          if (best && Math.min(1, (cap * plate) / i.targetGfa) - placed <= best.score) continue;
          const reach = Math.min(cap, floorsUnder(env, allowedOver(site, box)));
          r.to('height'); if (reach < S.minStoreys) continue;
          r.to('cover'); if (plate > c.cover) continue;
          r.to('area');
          const n = Math.min(reach, Math.ceil(i.targetGfa / plate));
          // the slab is shortened below so that its last storey is a full one
          const len = Math.min(L, (0.9995 * i.targetGfa) / (n * D));
          const [len2, n2] = len >= Math.max(minLen, 0.6 * L) ? [len, n] : [L, n - 1];
          if (n2 < S.minStoreys) continue;
          const score = Math.min(1, (n2 * len2 * D) / i.targetGfa) - placed - low(n2);
          if (!best || score > best.score) { const mid = s + L / 2; best = { site, box: { ...box, s0: mid - len2 / 2, s1: mid + len2 / 2 }, n: n2, cap, score }; }
        }
      }
    }
  }
  if (!best) return none(id, name, obstacle(c, r, `A slab at least ${P.slabMinLength} m long, and twice as long as it is deep, does not fit`, S.minStoreys));
  const { site, box, n, cap } = best, shape = boxPoly(site.frame, box), built = stack(c, n, () => ({ shape, part: 'slab' }));
  return finish(id, name, `One slab, ${m1(box.s1 - box.s0)} m long and ${m1(box.t1 - box.t0)} m deep, ${built.floors.length} storeys.`, built.floors, [], built.floors.reduce((g, f) => g + f.area, 0) + boxArea(box) > i.targetGfa ? 'floor-area' : reason(c, built, cap));
}

// ---------- D: courtyard ----------
export function conceptCourtyard(c: Ctx): Concept {
  const id = 'D', name = 'Courtyard', { env, i } = c, r = new Reached();
  const least = 2 * S.wingDepths[S.wingDepths.length - 1] + S.courtMin;
  let best: { site: FramedSite; outer: Box; court: Box; n: number; cap: number; score: number } | null = null;
  const sizes = spread(least, S.courtOuterMax, 8);
  for (const site of c.sites) {
    const { t0, t1 } = site.bounds;
    for (const T of sizes) for (const t of spread(t0 + 0.05, t1 - T - 0.05, Math.max(4, (t1 - t0) / 12))) for (const [a, b] of freeSpans(site, t, t + T, least)) {
      for (const L of sizes) {
        if (L > b - a || L > 2 * T || T > 2 * L) continue;
        for (const s of spread(a, b - L, 10)) {
          const outer = { s0: s, s1: s + L, t0: t, t1: t + T }, placed = placement(site, outer);
          if (best && 1 - placed <= best.score) continue;
          const reach = floorsUnder(env, allowedOver(site, outer));
          r.to('height'); if (reach < S.minStoreys) continue;
          for (const w of S.wingDepths) {
            const court = grow(outer, -w), side = Math.min(L, T) - 2 * w;
            if (side < S.courtMin) continue;
            const plate = boxArea(outer) - boxArea(court);
            r.to('cover'); if (plate > c.cover) continue;
            r.to('area');
            const cap = Math.min(slenderFloors(env, w), Math.floor(side / S.courtRatio / env.floorHeight));
            const n = Math.min(reach, cap, Math.floor(i.targetGfa / plate));
            if (n < S.minStoreys) continue;
            const score = Math.min(1, (n * plate) / i.targetGfa) - placed - low(n) + 0.0005 * w;
            if (!best || score > best.score) best = { site, outer, court, n, cap, score };
          }
        }
      }
    }
  }
  if (!best) return none(id, name, obstacle(c, r, `A block at least ${least} × ${least} m, the smallest that leaves a ${S.courtMin} m wide court, does not fit`, S.minStoreys));
  const { site, outer, court, n, cap } = best;
  const shape: MultiPolygon = [[boxPoly(site.frame, outer)[0][0], [...boxPoly(site.frame, court)[0][0]].reverse()]];
  const built = stack(c, n + 1 <= cap ? n + 1 : n, () => ({ shape, part: 'courtyard' }));
  const w = court.s0 - outer.s0, cw = Math.min(court.s1 - court.s0, court.t1 - court.t0), stop = reason(c, built, cap);
  const out = finish(id, name, `Four wings, each ${m1(w)} m deep, around an open court of ${m1(court.s1 - court.s0)} × ${m1(court.t1 - court.t0)} m. The block is ${m1(outer.s1 - outer.s0)} × ${m1(outer.t1 - outer.t0)} m and ${built.floors.length} storeys high.`, built.floors, [`The ${m1(cw)} m court is a design choice: rules on light wells and facing windows were not researched (A-SEP).`], stop);
  return { ...out, gap: cw, ...(stop === 'proportions' && cap < slenderFloors(env, w) ? { why: `PlotWise keeps the court at least half as wide as the building is high, which stops it at ${out.storeys} storeys (${m1(out.height)} m). That is a design choice, not a law.` } : {}) };
}

// ---------- E: stepped tower ----------
/** Storeys at which each tier ends, for a tower of n storeys; null if a tier would be too short. */
function tierEnds(n: number, reach: number[]): number[] | null {
  const a = Math.min(reach[0], Math.floor(0.45 * n)), b = Math.min(reach[1], Math.floor(0.75 * n));
  return a >= S.minTierStoreys && b - a >= S.minTierStoreys && n - b >= S.minTierStoreys && n <= reach[2] ? [a, b, n] : null;
}
export function conceptSteppedTower(c: Ctx): Concept {
  const id = 'E', name = 'Stepped tower', { env, i } = c, r = new Reached(), need = 3 * S.minTierStoreys;
  let best: { site: FramedSite; tiers: Box[]; ends: number[]; cap: number; score: number } | null = null;
  for (const site of c.sites) for (const [W, D] of S.steppedBases) {
    const { t0, t1 } = site.bounds, cap = slenderFloors(env, D), areas = S.tierScale.map((k) => W * k * D * k);
    const most = Math.min(1, (cap * (0.45 * areas[0] + 0.3 * areas[1] + 0.25 * areas[2])) / i.targetGfa);
    if (Math.min(W, D) * S.tierScale[2] < S.minTierSide) continue;
    for (const t of spread(t0 + 0.05, t1 - D - 0.05, Math.max(4, (t1 - t0) / 16))) for (const [a, b] of freeSpans(site, t, t + D, W)) for (const s of spread(a, b - W, 8)) {
      const base = { s0: s, s1: s + W, t0: t, t1: t + D }, placed = placement(site, base);
      if (best && most - placed <= best.score) continue;
      r.to('height');
      const first = Math.min(cap, floorsUnder(env, allowedOver(site, base)));
      if (first < S.minTierStoreys) continue;
      // the upper tiers sit centred or against one side, whichever the height rule rewards most
      for (const [x, y] of [[0.5, 0.5], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]]) {
        const tiers = S.tierScale.map((k) => { const s0 = s + (W - W * k) * x, u = t + (D - D * k) * y; return { s0, s1: s0 + W * k, t0: u, t1: u + D * k }; });
        const reach = [first, Math.min(cap, floorsUnder(env, allowedOver(site, tiers[1]))), Math.min(cap, floorsUnder(env, allowedOver(site, tiers[2])))];
        if (reach[2] < need) continue;
        r.to('cover'); if (areas[0] > c.cover) continue;
        r.to('area');
        for (let n = reach[2]; n >= need; n--) {
          const ends = tierEnds(n, reach);
          if (!ends) continue;
          const g = ends[0] * areas[0] + (ends[1] - ends[0]) * areas[1] + (n - ends[1]) * areas[2];
          if (g > i.targetGfa) continue;
          const score = g / i.targetGfa - placed - (x === 0.5 && y === 0.5 ? 0 : 0.01);
          if (!best || score > best.score) best = { site, tiers, ends, cap, score };
          break;
        }
      }
    }
  }
  const [sw, sd] = S.steppedBases[S.steppedBases.length - 1];
  if (!best) return none(id, name, obstacle(c, r, `A tower base of at least ${sw} × ${sd} m does not fit`, need));
  const { site, tiers, ends, cap } = best, shapes = tiers.map((b) => boxPoly(site.frame, b)), parts = ['lower tier', 'middle tier', 'upper tier'] as const;
  const built = stack(c, ends[2], (k) => { const n = ends.findIndex((e) => k < e); return { shape: shapes[n], part: parts[n] }; });
  const size = (b: Box) => `${m1(b.s1 - b.s0)} × ${m1(b.t1 - b.t0)} m`;
  // what stops one storey more: the height limits first, then the permitted area with the tiers kept in proportion
  const n = ends[2] + 1, high = n > cap || n > floorsUnder(env, allowedOver(site, tiers[2]));
  const out = finish(id, name, `Three tiers, each standing on the larger one below: ${size(tiers[0])} for ${ends[0]} storeys, ${size(tiers[1])} for ${ends[1] - ends[0]}, then ${size(tiers[2])} for ${ends[2] - ends[1]}.`, built.floors,
    boxArea(tiers[2]) < 480 ? [`Small top floors (${Math.round(boxArea(tiers[2]))} m²): lifts and stairs would take a large share of each.`] : [], high && !built.full ? reason(c, built, cap) : 'floor-area');
  return out.stop === 'floor-area' && out.gfa + boxArea(tiers[2]) <= i.targetGfa ? { ...out, why: 'One more storey, with the three tiers kept in proportion, would exceed the permitted floor area.' } : out;
}

// ---------- F: multiple towers ----------
export function conceptMultipleTowers(c: Ctx): Concept {
  const id = 'F', name = 'Multiple towers', { env, i } = c, r = new Reached();
  type Spot = { box: Box; reach: number };
  let best: { site: FramedSite; spots: Spot[]; levels: number; gap: number; cap: number; score: number } | null = null;
  for (const site of c.sites) for (const [W, D] of S.pointPlates) {
    const cap = slenderFloors(env, D), plate = W * D, { t0, t1 } = site.bounds;
    for (const gap of [P.slabGap, 18, 25, 34]) {
      const ds = W + gap, dt = D + gap;
      for (let ot = 0; ot < 3; ot++) {
        // towers stand on a grid; every row is tried at three offsets
        const rows: [number, [number, number][]][] = [];
        for (let t = t0 + 0.05 + (ot * dt) / 3; t + D <= t1 - 0.05; t += dt) rows.push([t, freeSpans(site, t, t + D, W)]);
        for (let os = 0; os < 3; os++) {
          const spots: Spot[] = [];
          for (const [t, spans] of rows) for (const [a, b] of spans) {
            const from = site.bounds.s0 + (os * ds) / 3;
            for (let s = from + Math.ceil((a - from) / ds) * ds; s + W <= b; s += ds) {
              const box = { s0: s, s1: s + W, t0: t, t1: t + D };
              spots.push({ box, reach: Math.min(cap, floorsUnder(env, allowedOver(site, box))) });
            }
          }
          if (spots.length < 2) continue;
          r.to('height');
          const tall = spots.filter((x) => x.reach >= S.minStoreys).sort((x, y) => y.reach - x.reach || offCentre(site, x.box) - offCentre(site, y.box));
          if (tall.length < 2) continue;
          r.to('cover');
          for (let n = 2; n <= Math.min(S.maxTowers, tall.length); n++) {
            if (n * plate > c.cover) break;
            r.to('area');
            const use = tall.slice(0, n), top = use[0].reach;
            let g = 0, levels = 0;
            for (; levels < top; levels++) { const add = plate * use.filter((x) => levels < x.reach).length; if (g + add > i.targetGfa) break; g += add; }
            if (levels < S.minStoreys) continue;
            const H = levels * env.floorHeight, shortest = Math.min(levels, use[n - 1].reach);
            const score = g / i.targetGfa - placement(site, hull(use.map((x) => x.box))) - low(levels)
              - 2 * Math.max(0, P.slabGapRatio - gap / H) // daylight between tall towers, as for concept B
              - (n === 2 ? 0.05 : 0) - 0.1 * (1 - shortest / levels);
            if (!best || score > best.score) best = { site, spots: use, levels, gap, cap, score };
          }
        }
      }
    }
  }
  const [sw, sd] = S.pointPlates[S.pointPlates.length - 1];
  if (!best) return none(id, name, obstacle(c, r, `Two separate towers of at least ${sw} × ${sd} m, ${P.slabGap} m apart, do not fit`, S.minStoreys));
  const { site, spots, levels, gap, cap } = best;
  const built = stack(c, levels, (k) => ({ shape: spots.filter((x) => k < x.reach).flatMap((x) => boxPoly(site.frame, x.box)), part: 'tower' }));
  const hs = spots.map((x) => Math.min(x.reach, built.floors.length)), b = spots[0].box, lo = Math.min(...hs), hi = Math.max(...hs);
  const full = built.full || levels < spots[0].reach;
  const out = finish(id, name, `${['Two', 'Three', 'Four'][spots.length - 2]} separate towers, each ${m1(b.s1 - b.s0)} × ${m1(b.t1 - b.t0)} m, at least ${m1(gap)} m apart, ${lo === hi ? `${lo} storeys each` : `${lo} to ${hi} storeys`}.`, built.floors,
    [...(boxArea(b) < 480 ? [`Small tower floors (${Math.round(boxArea(b))} m²): lifts and stairs would take a large share of each.`] : []), `The ${m1(gap)} m between the towers is a design assumption (A-SEP): building-separation rules were not researched.`], full ? 'floor-area' : reason(c, built, cap));
  return { ...out, gap };
}

const NAMES = [['C', 'Single slab'], ['D', 'Courtyard'], ['E', 'Stepped tower'], ['F', 'Multiple towers']] as const;
/** Concepts C to F, in order; a strategy that does not fit has no floors and says why. */
export function alternativeConcepts(i: ConceptInput): Concept[] {
  const env = i.envelope;
  if (!env.floors.length) return NAMES.map(([id, name]) => none(id, name, EMPTY_NOTE));
  const ground = env.floors[0];
  const c: Ctx = { i, env, cover: Math.min(i.maxCoverage * P.coverageUse, ground.area), sites: framesFor(i.plot, i.frontDir, ground.polygons, env.farEdges, 3) };
  return [conceptSingleSlab(c), conceptCourtyard(c), conceptSteppedTower(c), conceptMultipleTowers(c)];
}
