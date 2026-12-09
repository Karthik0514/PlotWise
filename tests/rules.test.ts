/**
 * T3 — calculations. Written BEFORE the implementation (PLAN §4 T3).
 *
 * Worked-example inputs (sources in RESEARCH.md):
 *  - Site A: Rama IV car park, OSM way 500230825, area ≈ 9,043 m² (OSM ring; refined in T1).
 *    Rama IV right-of-way 30.0 m (BMA ROAD_BMA). Nearest MRT ≈ 820 m (station-node proxy).
 *    Frontage on Rama IV: NOT MEASURED YET → null. Hypothetical frontages are labelled as such.
 *  - Site B: Ratchadaphisek brownfield, OSM way 1186804687, ≈ 15,672 m².
 *    Ratchadaphisek right-of-way 40.0 m (BMA ROAD_BMA). MRT ≈ 150–200 m (station-node proxy).
 */
import { describe, expect, it } from 'vitest';
import {
  bcAccessLimit,
  checkRoadTier,
  heightLimitFromRoad,
  isHighRise,
  isSpecialLarge,
  isUseAllowed,
  permittedGfa,
  requiredOpenSpace,
  stationException,
  theoreticalMaxGfa,
  useLimit,
} from '../src/engine/rules/calc';
import type { PermitInput, RoadInput, StationInput } from '../src/engine/rules/types';

const SITE_A = 9043;
const SITE_B = 15672;

const ramaIV = (frontageLength: number | null): RoadInput => ({
  name: 'Rama IV',
  rowWidth: 30,
  frontageLength,
  connectingRoadWidths: null, // not available in our data
  distanceToRoad: 0,
});
const soi = (rowWidth: number, frontageLength: number | null): RoadInput => ({
  name: `soi ${rowWidth} m`,
  rowWidth,
  frontageLength,
  connectingRoadWidths: null,
  distanceToRoad: 0,
});
const farFromStation: StationInput = { distance: 820, measuredFrom: 'station-proxy' };
const ratchada: RoadInput = { name: 'Ratchadaphisek', rowWidth: 40, frontageLength: null, connectingRoadWidths: null, distanceToRoad: 0 };

const input = (over: Partial<PermitInput>): PermitInput => ({
  siteArea: SITE_A,
  buildingType: 'condo',
  road: ramaIV(null),
  station: farFromStation,
  ...over,
});

const flagIds = (r: { flags: { id: string }[] }) => r.flags.map((f) => f.id);

// ───────────────────────────── separate calculations ─────────────────────────────

describe('P-FAR: theoretical maximum floor area (clause 20(1), FAR 7:1)', () => {
  it('site A: 7 × 9,043 = 63,301 m²', () => {
    expect(theoreticalMaxGfa(SITE_A)).toEqual({ value: 63301, ruleId: 'P-FAR' });
  });
  it('site B: 7 × 15,672 = 109,704 m²', () => {
    expect(theoreticalMaxGfa(SITE_B).value).toBe(109704);
  });
});

describe('Clause 36 road tiers (separate conditions)', () => {
  it('reports each condition separately', () => {
    const r = checkRoadTier({ ...ramaIV(40), connectingRoadWidths: [30, 16] }, 30);
    expect(r.checks).toEqual({ rowWidth: 'pass', frontage: 'pass', connecting: 'pass', distance: 'pass' });
    expect(r.status).toBe('pass');
  });
  it('30 m tier needs a plot side ≥ 30 m on that road', () => {
    expect(checkRoadTier({ ...ramaIV(29.99), connectingRoadWidths: [30, 16] }, 30).checks.frontage).toBe('fail');
    expect(checkRoadTier({ ...ramaIV(30), connectingRoadWidths: [30, 16] }, 30).checks.frontage).toBe('pass');
  });
  it('16 m tier: frontage ≥ 16 m, connecting ≥ 16 / ≥ 12 m, within 300 m', () => {
    const base = { ...soi(16, 16), connectingRoadWidths: [16, 12] as [number, number] };
    expect(checkRoadTier(base, 16).status).toBe('pass');
    expect(checkRoadTier({ ...base, connectingRoadWidths: [16, 11.99] }, 16).checks.connecting).toBe('fail');
    expect(checkRoadTier({ ...base, distanceToRoad: 300 }, 16).checks.distance).toBe('pass');
    expect(checkRoadTier({ ...base, distanceToRoad: 300.01 }, 16).checks.distance).toBe('fail');
  });
  it('10 m and 12 m tiers: frontage ≥ 12 m, connecting ≥ tier / ≥ 8 m, within 200 m', () => {
    expect(checkRoadTier({ ...soi(10, 12), connectingRoadWidths: [10, 8] }, 10).status).toBe('pass');
    expect(checkRoadTier({ ...soi(12, 11.9), connectingRoadWidths: [12, 8] }, 12).checks.frontage).toBe('fail');
    expect(checkRoadTier({ ...soi(12, 12), connectingRoadWidths: [12, 8], distanceToRoad: 201 }, 12).checks.distance).toBe('fail');
  });
  it('road narrower than the tier fails', () => {
    expect(checkRoadTier(soi(11, 40), 16).checks.rowWidth).toBe('fail');
    expect(checkRoadTier(soi(11, 40), 16).status).toBe('fail');
  });
  it('unknown connecting roads → "pass-assumed" with a visible assumption flag, never "pass"', () => {
    const r = checkRoadTier(ramaIV(40), 30);
    expect(r.checks.connecting).toBe('unknown');
    expect(r.status).toBe('pass-assumed');
    expect(flagIds(r)).toContain('A-CONNECT');
  });
  it('unmeasured frontage → "unknown", with a missing-input flag', () => {
    const r = checkRoadTier(ramaIV(null), 30);
    expect(r.checks.frontage).toBe('unknown');
    expect(r.status).toBe('unknown');
    expect(flagIds(r)).toContain('M-FRONTAGE');
  });
  it('a known failure outranks unknowns', () => {
    expect(checkRoadTier(soi(8, null), 16).status).toBe('fail');
  });
});

describe('Station exception (clause 20(9), distance per clause 37 from platform edge)', () => {
  const at = (distance: number, measuredFrom: StationInput['measuredFrom'] = 'platform-edge'): StationInput => ({ distance, measuredFrom });
  it('499.99 m → within; 500.01 m → outside (both interpretations)', () => {
    for (const b of ['inclusive', 'exclusive'] as const) {
      expect(stationException(at(499.99), b).status).toBe('within');
      expect(stationException(at(500.01), b).status).toBe('outside');
    }
  });
  it('exactly 500 m: inclusive reading → within', () => {
    expect(stationException(at(500), 'inclusive').status).toBe('within');
  });
  it('exactly 500 m: exclusive reading → outside', () => {
    expect(stationException(at(500), 'exclusive').status).toBe('outside');
  });
  it('the default is inclusive and is reported as an assumption, not a legal fact', () => {
    const r = stationException(at(500));
    expect(r.status).toBe('within');
    expect(flagIds(r)).toContain('A-500');
  });
  it('the boundary assumption is only raised when it matters', () => {
    expect(flagIds(stationException(at(320)))).not.toContain('A-500');
  });
  it('distance from a station node (not the platform edge) is flagged as a proxy', () => {
    expect(flagIds(stationException(at(820, 'station-proxy')))).toContain('A-PLATFORM');
    expect(flagIds(stationException(at(820, 'platform-edge')))).not.toContain('A-PLATFORM');
  });
  it('no station data → unknown + missing-input flag', () => {
    const r = stationException({ distance: null, measuredFrom: 'platform-edge' });
    expect(r.status).toBe('unknown');
    expect(flagIds(r)).toContain('M-STATION');
  });
});

describe('P-USE: condo floor-area tiers (clause 20(9))', () => {
  const tiers = (road: RoadInput) => ({ tier16: checkRoadTier(road, 16), tier30: checkRoadTier(road, 30) });
  it('no qualifying road, no station → capped at 5,000 m² (inclusive)', () => {
    const r = useLimit('condo', tiers(soi(11, 40)), stationException(farFromStation));
    expect(r.maxGfa).toBe(5000);
    expect(r.inclusive).toBe(true);
  });
  it('16 m tier only → 10,000 m² (inclusive)', () => {
    const road = { ...soi(20, 20), connectingRoadWidths: [20, 16] as [number, number] };
    expect(useLimit('condo', tiers(road), stationException(farFromStation)).maxGfa).toBe(10000);
  });
  it('30 m tier → no cap from this rule', () => {
    const road = { ...ramaIV(40), connectingRoadWidths: [30, 16] as [number, number] };
    expect(useLimit('condo', tiers(road), stationException(farFromStation)).maxGfa).toBeNull();
  });
  it('within 500 m of a station → no cap, whatever the road', () => {
    const near = stationException({ distance: 400, measuredFrom: 'platform-edge' });
    expect(useLimit('condo', tiers(soi(6, 10)), near).maxGfa).toBeNull();
  });
  it('unknown tier status is treated as NOT qualifying (conservative) and flagged', () => {
    const r = useLimit('condo', tiers(ramaIV(null)), stationException(farFromStation));
    expect(r.maxGfa).toBe(5000);
    expect(flagIds(r)).toContain('M-FRONTAGE');
  });
  it('office uses the same tiers (clause 20(11)), flagged as business-area ≈ GFA', () => {
    const r = useLimit('office', tiers(soi(11, 40)), stationException(farFromStation));
    expect(r.maxGfa).toBe(5000);
    expect(flagIds(r)).toContain('A6');
  });
});

describe('Boundary values: exactly 5,000 / 10,000 / 30,000 m²', () => {
  it('P-USE: 5,000 m² needs no road; 5,000.01 m² does', () => {
    const lim = useLimit('condo', { tier16: checkRoadTier(soi(11, 40), 16), tier30: checkRoadTier(soi(11, 40), 30) }, stationException(farFromStation));
    expect(isUseAllowed(5000, lim)).toBe(true);
    expect(isUseAllowed(5000.01, lim)).toBe(false);
  });
  it('P-USE: 10,000 m² is allowed on the 16 m tier; 10,000.01 m² needs the 30 m tier', () => {
    const road = { ...soi(20, 20), connectingRoadWidths: [20, 16] as [number, number] };
    const lim = useLimit('condo', { tier16: checkRoadTier(road, 16), tier30: checkRoadTier(road, 30) }, stationException(farFromStation));
    expect(isUseAllowed(10000, lim)).toBe(true);
    expect(isUseAllowed(10000.01, lim)).toBe(false);
  });
  it('Reg. 33: 10,000 m² IS a special large building ("ตั้งแต่"); 9,999.99 m² is not', () => {
    expect(isSpecialLarge(10000)).toBe(true);
    expect(isSpecialLarge(9999.99)).toBe(false);
  });
  it('Reg. 33 cl. 2: failing the 10 m access test → GFA must stay below 10,000 m² (exclusive) and height below 23 m', () => {
    const r = bcAccessLimit({ ...soi(8, 40), connectingRoadWidths: [8, 8] });
    expect(r.maxGfa).toBe(10000);
    expect(r.inclusive).toBe(false);
    expect(r.maxHeight).toBe(23);
    expect(r.heightInclusive).toBe(false);
  });
  it('Reg. 33 cl. 2: 10 m road → up to 30,000 m² inclusive; > 30,000 needs 18 m', () => {
    const r = bcAccessLimit({ ...soi(12, 40), connectingRoadWidths: [12, 12] });
    expect(r.maxGfa).toBe(30000);
    expect(r.inclusive).toBe(true);
  });
  it('Reg. 33 cl. 2: 18 m road with 12 m frontage → no cap', () => {
    expect(bcAccessLimit({ ...soi(18, 12), connectingRoadWidths: [18, 18] }).maxGfa).toBeNull();
  });
  it('high-rise threshold is 23 m inclusive ("ตั้งแต่")', () => {
    expect(isHighRise(23)).toBe(true);
    expect(isHighRise(22.99)).toBe(false);
  });
});

describe('Open space (P-OSR clause 20(2); Reg. 33 cl. 6; Reg. 55 cl. 33)', () => {
  it('site A at full FAR: P-OSR 2,848.545 m² binds over Reg. 33 30 % of site (2,712.9 m²)', () => {
    const r = requiredOpenSpace({ gfa: 63301, siteArea: SITE_A, residential: true, highRiseOrSpecialLarge: true });
    expect(r.components['P-OSR']).toBeCloseTo(2848.545, 3);
    expect(r.components['B-OS']).toBeCloseTo(2712.9, 3);
    expect(r.binding).toBe('P-OSR');
    expect(r.required).toBeCloseTo(2848.545, 3);
    expect(r.maxCoveredFootprint).toBeCloseTo(6194.455, 3);
    expect(r.permeableMin).toBeCloseTo(1424.2725, 3);
  });
  it('site A at 5,000 m² high-rise: Reg. 33 30 % of site binds (2,712.9 m²)', () => {
    const r = requiredOpenSpace({ gfa: 5000, siteArea: SITE_A, residential: true, highRiseOrSpecialLarge: true });
    expect(r.binding).toBe('B-OS');
    expect(r.required).toBeCloseTo(2712.9, 3);
  });
  it('low-rise residential: Reg. 55 cl. 33 (30 % of largest floor) applies when that floor is known', () => {
    const r = requiredOpenSpace({ gfa: 5000, siteArea: SITE_A, residential: true, highRiseOrSpecialLarge: false, largestFloorArea: 1200 });
    expect(r.components['P-OSR']).toBeCloseTo(225, 6);
    expect(r.components['B-OS55']).toBeCloseTo(360, 6);
    expect(r.binding).toBe('B-OS55');
    expect(r.components['B-OS']).toBeUndefined();
  });
  it('permeable area is reported as computed on the required minimum, flagged', () => {
    const r = requiredOpenSpace({ gfa: 63301, siteArea: SITE_A, residential: true, highRiseOrSpecialLarge: true });
    expect(flagIds(r)).toContain('A-PERMEABLE');
  });
  it('office (non-residential): Reg. 33 cl. 6 is 10 % of site', () => {
    const r = requiredOpenSpace({ gfa: 63301, siteArea: SITE_A, residential: false, highRiseOrSpecialLarge: true });
    expect(r.components['B-OS']).toBeCloseTo(904.3, 3);
    expect(r.binding).toBe('P-OSR');
  });
});

describe('Height vs road width (Reg. 55 cl. 44)', () => {
  it('30 m road: 6 m behind the boundary → 72 m; 20 m behind → 100 m', () => {
    expect(heightLimitFromRoad(30, 6)).toBe(72);
    expect(heightLimitFromRoad(30, 20)).toBe(100);
  });
  it('11 m soi, 6 m behind → 34 m', () => {
    expect(heightLimitFromRoad(11, 6)).toBe(34);
  });
});

// ───────────────────────────── worked examples (combined) ─────────────────────────────

describe('Worked example — Site A on Rama IV', () => {
  it('frontage NOT measured: theoretical 63,301 m², permitted only 5,000 m² (conservative), clearly flagged', () => {
    const r = permittedGfa(input({}));
    expect(r.theoreticalMax).toBe(63301);
    expect(r.permitted).toBe(5000);
    expect(r.binding).toEqual(['P-USE']);
    expect(flagIds(r)).toEqual(expect.arrayContaining(['M-FRONTAGE', 'A-PLATFORM']));
    expect(r.heightCap).toEqual({ value: 23, inclusive: false, ruleId: 'B-R1' });
  });
  it('HYPOTHETICAL frontage 40 m: all tiers pass-assumed → permitted = theoretical 63,301 m² (P-FAR binds)', () => {
    const r = permittedGfa(input({ road: ramaIV(40) }));
    expect(r.permitted).toBe(63301);
    expect(r.binding).toEqual(['P-FAR']);
    expect(flagIds(r)).toContain('A-CONNECT');
    expect(r.heightCap).toBeNull();
  });
  it('HYPOTHETICAL frontage 20 m: fails the 30 m tier (side < 30 m) → 10,000 m² (P-USE)', () => {
    const r = permittedGfa(input({ road: ramaIV(20) }));
    expect(r.permitted).toBe(10000);
    expect(r.binding).toEqual(['P-USE']);
  });
});

describe('Worked example — Site A on an 11 m soi', () => {
  it('road < 16 m and > 500 m from MRT → 5,000 m²; Reg. 33 would allow 30,000 m²', () => {
    const r = permittedGfa(input({ road: soi(11, 40) }));
    expect(r.theoreticalMax).toBe(63301);
    expect(r.permitted).toBe(5000);
    expect(r.binding).toEqual(['P-USE']);
    const bc = r.limits.find((l) => l.ruleId === 'B-R1');
    expect(bc?.maxGfa).toBe(30000);
  });
  it('8 m soi: Reg. 33 also fails → no high-rise (height < 23 m), GFA still 5,000 m²', () => {
    const r = permittedGfa(input({ road: soi(8, 40) }));
    expect(r.permitted).toBe(5000);
    expect(r.heightCap).toEqual({ value: 23, inclusive: false, ruleId: 'B-R1' });
  });
});

describe('Worked example — Site B near the MRT', () => {
  const b = (station: StationInput, frontage: number | null = null) =>
    permittedGfa({ siteArea: SITE_B, buildingType: 'condo', road: { ...ratchada, frontageLength: frontage }, station });
  it('station ≈ 180 m (proxy): P-USE waived; frontage unknown → Reg. 33 conservative cap < 10,000 m²', () => {
    const r = b({ distance: 180, measuredFrom: 'station-proxy' });
    expect(r.theoreticalMax).toBe(109704);
    expect(r.limits.find((l) => l.ruleId === 'P-USE')?.maxGfa).toBeNull();
    expect(r.permitted).toBe(10000);
    expect(r.permittedInclusive).toBe(false);
    expect(r.binding).toEqual(['B-R1']);
    expect(flagIds(r)).toEqual(expect.arrayContaining(['M-FRONTAGE', 'A-PLATFORM']));
  });
  it('HYPOTHETICAL frontage 60 m on 40 m Ratchadaphisek → full 109,704 m²', () => {
    const r = b({ distance: 180, measuredFrom: 'station-proxy' }, 60);
    expect(r.permitted).toBe(109704);
    expect(r.binding).toEqual(['P-FAR']);
  });
  it('if the platform edge were exactly 500 m: inclusive → waived; exclusive → still waived via the 40 m road (30 m tier)', () => {
    const at500: StationInput = { distance: 500, measuredFrom: 'platform-edge' };
    const inc = permittedGfa({ siteArea: SITE_B, buildingType: 'condo', road: { ...ratchada, frontageLength: 60 }, station: at500, stationBoundary: 'inclusive' });
    const exc = permittedGfa({ siteArea: SITE_B, buildingType: 'condo', road: { ...ratchada, frontageLength: 60 }, station: at500, stationBoundary: 'exclusive' });
    expect(inc.permitted).toBe(109704);
    expect(exc.permitted).toBe(109704);
    expect(flagIds(inc)).toContain('A-500');
  });
  it('exactly 500 m on an 11 m soi: inclusive → no P-USE cap; exclusive → 5,000 m²', () => {
    const at500: StationInput = { distance: 500, measuredFrom: 'platform-edge' };
    const road = soi(11, 40);
    const inc = permittedGfa({ siteArea: SITE_B, buildingType: 'condo', road, station: at500, stationBoundary: 'inclusive' });
    const exc = permittedGfa({ siteArea: SITE_B, buildingType: 'condo', road, station: at500, stationBoundary: 'exclusive' });
    expect(inc.limits.find((l) => l.ruleId === 'P-USE')?.maxGfa).toBeNull();
    expect(inc.permitted).toBe(30000); // Reg. 33: 11 m road ≤ 30,000
    expect(exc.permitted).toBe(5000);
  });
});

describe('Flags appear only when they affect the result', () => {
  it('unmeasured frontage: A-CONNECT is not shown (the tier is unknown, not assumed-pass)', () => {
    const r = checkRoadTier(ramaIV(null), 30);
    expect(flagIds(r)).not.toContain('A-CONNECT');
  });
  it('8 m soi (fails outright): no connecting-road assumption shown', () => {
    expect(flagIds(permittedGfa(input({ road: soi(8, 40) })))).not.toContain('A-CONNECT');
  });
});
