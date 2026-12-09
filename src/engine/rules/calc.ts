/**
 * Zone พ.3 calculations — pure functions, no UI or map dependencies.
 *
 * Each restriction is a separate function so it can be tested and shown on its own:
 *   theoreticalMaxGfa  — P-FAR (FAR × site)
 *   checkRoadTier      — clause 36 road-tier conditions (width, frontage, connecting roads, distance)
 *   stationException   — clause 20(9) 500 m exception, distance per clause 37
 *   useLimit           — P-USE floor-area tiers (combines the two above)
 *   bcAccessLimit      — Reg. 33 ข้อ 2 access gate for high-rise / special-large buildings
 *   requiredOpenSpace  — P-OSR, Reg. 33 ข้อ 6, Reg. 55 ข้อ 33
 *   heightLimitFromRoad— Reg. 55 ข้อ 44
 *   permittedGfa       — combines the floor-area caps; keeps theoretical vs permitted separate
 *
 * Conventions: "ไม่น้อยกว่า" → ≥, "ไม่เกิน" → ≤, "เกิน" → >, "ตั้งแต่" → ≥.
 * Unknown inputs never pass silently: they are conservative and flagged.
 */
import { BC, FLAGS, ROAD_TIERS, USE_TIERS, ZONE_P3 } from './catalog';
import type {
  BuildingType,
  Check,
  Flag,
  GfaLimit,
  PermitInput,
  PermitResult,
  RoadInput,
  RoadTierWidth,
  StationBoundary,
  StationInput,
  StationResult,
  TierResult,
} from './types';

export const DEFAULT_STATION_BOUNDARY: StationBoundary = 'inclusive';

function dedupe(flags: Flag[]): Flag[] {
  const seen = new Set<string>();
  return flags.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
}

const meets = (s: TierResult['status']) => s === 'pass' || s === 'pass-assumed';

// ── P-FAR ────────────────────────────────────────────────────────────────────────
export function theoreticalMaxGfa(siteArea: number, far: number = ZONE_P3.far) {
  return { value: siteArea * far, ruleId: 'P-FAR' as const };
}

// ── Clause 36 road tiers ─────────────────────────────────────────────────────────
export function checkRoadTier(road: RoadInput, tier: RoadTierWidth): TierResult {
  const t = ROAD_TIERS[tier];
  const rowWidth: Check = road.rowWidth >= tier ? 'pass' : 'fail';
  const frontage: Check =
    road.frontageLength == null ? 'unknown' : road.frontageLength >= t.minFrontage ? 'pass' : 'fail';
  let connecting: Check = 'unknown';
  if (road.connectingRoadWidths) {
    const [a, b] = [...road.connectingRoadWidths].sort((x, y) => y - x);
    connecting = a >= t.connecting[0] && b >= t.connecting[1] ? 'pass' : 'fail';
  }
  const distance: Check = road.distanceToRoad <= t.maxDistance ? 'pass' : 'fail';
  const checks = { rowWidth, frontage, connecting, distance };

  const flags: Flag[] = [];
  let status: TierResult['status'];
  if (Object.values(checks).includes('fail')) status = 'fail';
  else if (frontage === 'unknown') status = 'unknown';
  else if (connecting === 'unknown') status = 'pass-assumed';
  else status = 'pass';
  if (frontage === 'unknown') flags.push(FLAGS.frontage());
  // only when the result actually rests on the assumption
  if (status === 'pass-assumed') flags.push(FLAGS.connecting(tier));
  return { tier, status, checks, flags };
}

// ── Station exception (clause 20(9) + 37) ────────────────────────────────────────
export function stationException(
  station: StationInput,
  boundary: StationBoundary = DEFAULT_STATION_BOUNDARY,
): StationResult {
  const flags: Flag[] = [];
  if (station.distance == null) return { status: 'unknown', boundary, flags: [FLAGS.noStation()] };
  const r = USE_TIERS.stationRadius;
  const within = boundary === 'inclusive' ? station.distance <= r : station.distance < r;
  if (station.distance === r) flags.push(FLAGS.boundary500(boundary));
  if (station.measuredFrom !== 'platform-edge') flags.push(FLAGS.platformProxy());
  return { status: within ? 'within' : 'outside', boundary, flags };
}

// ── P-USE floor-area tiers (clause 20(9) condo / 20(11) office) ──────────────────
export function useLimit(
  type: BuildingType,
  tiers: { tier16: TierResult; tier30: TierResult },
  station: StationResult,
): GfaLimit {
  const ruleId = type === 'condo' ? 'P-USE' : 'P-USE-O';
  const flags: Flag[] = [...station.flags];
  if (type === 'office') flags.push(FLAGS.office());

  if (station.status === 'within') {
    return { ruleId, maxGfa: null, inclusive: true, reason: 'Within 500 m of a mass-transit station: tiers waived', flags: dedupe(flags) };
  }
  flags.push(...tiers.tier30.flags, ...tiers.tier16.flags);
  if (meets(tiers.tier30.status)) {
    return { ruleId, maxGfa: null, inclusive: true, reason: 'Fronts a qualifying ≥ 30 m road (clause 36(4))', flags: dedupe(flags) };
  }
  if (meets(tiers.tier16.status)) {
    return { ruleId, maxGfa: USE_TIERS.tier16Max, inclusive: true, reason: 'Qualifies for the 16 m tier only: ≤ 10,000 m²', flags: dedupe(flags) };
  }
  return {
    ruleId, maxGfa: USE_TIERS.noRoadMax, inclusive: true,
    reason: 'No qualifying 16 m / 30 m road and not within 500 m of a station: ≤ 5,000 m²', flags: dedupe(flags),
  };
}

export function isUseAllowed(gfa: number, lim: Pick<GfaLimit, 'maxGfa' | 'inclusive'>): boolean {
  if (lim.maxGfa == null) return true;
  return lim.inclusive ? gfa <= lim.maxGfa : gfa < lim.maxGfa;
}

// ── Reg. 33 ข้อ 2 access gate ────────────────────────────────────────────────────
export const isHighRise = (height: number) => height >= BC.highRiseHeight;
export const isSpecialLarge = (gfa: number) => gfa >= BC.specialLargeGfa;

export function bcAccessLimit(road: RoadInput): GfaLimit {
  const flags: Flag[] = [];
  const frontageOk = road.frontageLength == null ? null : road.frontageLength >= BC.r1Frontage;
  if (frontageOk === null) flags.push(FLAGS.frontage());
  const conn = road.connectingRoadWidths ? Math.min(...road.connectingRoadWidths) : null;
  const passes = (w: number) => road.rowWidth >= w && frontageOk === true && (conn == null || conn >= w);

  if (!passes(BC.r1RoadSmall)) {
    return {
      ruleId: 'B-R1', maxGfa: BC.specialLargeGfa, inclusive: false, maxHeight: BC.highRiseHeight, heightInclusive: false,
      reason: 'Does not meet the 10 m road / 12 m frontage access test: no high-rise (< 23 m) and < 10,000 m²',
      flags: dedupe(flags),
    };
  }
  if (conn == null) flags.push(FLAGS.connecting(road.rowWidth >= BC.r1RoadLarge ? BC.r1RoadLarge : BC.r1RoadSmall));
  flags.push(FLAGS.accessStrip());
  if (!passes(BC.r1RoadLarge)) {
    return {
      ruleId: 'B-R1', maxGfa: BC.r1Gfa, inclusive: true,
      reason: 'Meets the 10 m access test but not 18 m: high-rise / special-large up to 30,000 m²', flags: dedupe(flags),
    };
  }
  return { ruleId: 'B-R1', maxGfa: null, inclusive: true, reason: 'Meets the 18 m access test', flags: dedupe(flags) };
}

// ── Open space ───────────────────────────────────────────────────────────────────
export interface OpenSpaceInput {
  gfa: number;
  siteArea: number;
  residential: boolean;
  highRiseOrSpecialLarge: boolean;
  /** Needed for Reg. 55 ข้อ 33 (non-high-rise residential). */
  largestFloorArea?: number;
}

export function requiredOpenSpace(i: OpenSpaceInput) {
  const components: Record<string, number> = {
    'P-OSR': (ZONE_P3.osrPercent / 100) * i.gfa,
  };
  const flags: Flag[] = [FLAGS.permeable()];
  if (i.highRiseOrSpecialLarge) {
    components['B-OS'] = (i.residential ? BC.osResidential : BC.osOther) * i.siteArea;
  } else if (i.residential) {
    if (i.largestFloorArea != null) components['B-OS55'] = BC.os55Residential * i.largestFloorArea;
    else flags.push({ id: 'M-FLOOR', kind: 'missing-input', message: 'Largest floor area unknown: Reg. 55 ข้อ 33 not evaluated.' });
  }
  const [binding, required] = Object.entries(components).reduce((a, b) => (b[1] > a[1] ? b : a));
  return {
    components,
    required,
    binding,
    maxCoveredFootprint: i.siteArea - required,
    permeableMin: ZONE_P3.permeableShareOfOpenSpace * required,
    flags,
  };
}

// ── Height vs road (Reg. 55 ข้อ 44) ──────────────────────────────────────────────
/** Max height at a point `setback` metres behind the near road boundary of a road `rowWidth` wide. */
export function heightLimitFromRoad(rowWidth: number, setback: number): number {
  return 2 * (rowWidth + setback);
}

// ── Combined floor-area result ───────────────────────────────────────────────────
export function permittedGfa(input: PermitInput): PermitResult {
  const theoretical = theoreticalMaxGfa(input.siteArea);
  const tiers = {
    10: checkRoadTier(input.road, 10),
    12: checkRoadTier(input.road, 12),
    16: checkRoadTier(input.road, 16),
    30: checkRoadTier(input.road, 30),
  } as Record<RoadTierWidth, TierResult>;
  const station = stationException(input.station, input.stationBoundary);
  const use = useLimit(input.buildingType, { tier16: tiers[16], tier30: tiers[30] }, station);
  const bc = bcAccessLimit(input.road);

  const limits: GfaLimit[] = [
    { ruleId: 'P-FAR', maxGfa: theoretical.value, inclusive: true, reason: `FAR ${ZONE_P3.far} × site area`, flags: [] },
    use,
    bc,
  ];
  const capped = limits.filter((l) => l.maxGfa != null) as (GfaLimit & { maxGfa: number })[];
  const permitted = Math.min(...capped.map((l) => l.maxGfa));
  const atMin = capped.filter((l) => l.maxGfa === permitted);
  const permittedInclusive = atMin.every((l) => l.inclusive);

  return {
    theoreticalMax: theoretical.value,
    permitted,
    permittedInclusive,
    binding: atMin.map((l) => l.ruleId),
    limits,
    heightCap: bc.maxHeight != null ? { value: bc.maxHeight, inclusive: !!bc.heightInclusive, ruleId: bc.ruleId } : null,
    tiers,
    station,
    flags: dedupe([...use.flags, ...bc.flags]),
  };
}
