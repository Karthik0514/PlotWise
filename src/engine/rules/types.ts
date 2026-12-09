/** Rule-engine types. Pure data — no DOM, no map, no UI. */

export type RuleStatus = 'CONFIRMED' | 'SOURCED' | 'INTERPRETATION';

export interface RuleRef {
  id: string;
  title: string;
  clause: string;
  /** Short Thai quote of the operative words. */
  thai: string;
  source: string;
  status: RuleStatus;
}

/**
 * Something the user must see next to a result.
 *  - assumption: a documented interpretation or default we chose (DECISIONS.md)
 *  - missing-input: a required fact we do not have; result is conservative until supplied
 *  - unresolved: a legal question we could not settle
 */
export interface Flag {
  id: string;
  kind: 'assumption' | 'missing-input' | 'unresolved';
  message: string;
}

export type Check = 'pass' | 'fail' | 'unknown';
/** 'pass-assumed' = all known checks pass but at least one passed only by a stated assumption. */
export type TierStatus = 'pass' | 'pass-assumed' | 'fail' | 'unknown';

export type BuildingType = 'condo' | 'office';
export type RoadTierWidth = 10 | 12 | 16 | 30;
export type StationBoundary = 'inclusive' | 'exclusive';

export interface RoadInput {
  name?: string;
  /** Right-of-way width (เขตทาง), metres — BMA ROAD_BMA.ROAD_WIDTH where available. */
  rowWidth: number;
  /** Length of the plot side that fronts this road and is used as access, metres. null = not measured. */
  frontageLength: number | null;
  /** Right-of-way widths of the two public roads this road connects to. null = no data. */
  connectingRoadWidths: [number, number] | null;
  /** Distance from the plot to the road's right-of-way edge, metres (0 = plot fronts the road). */
  distanceToRoad: number;
}

export interface StationInput {
  /** Distance to the nearest mass-transit station, metres. null = no data. */
  distance: number | null;
  /** Clause 37 requires the platform edge; a station node/entrance is only a proxy. */
  measuredFrom: 'platform-edge' | 'station-proxy';
}

export interface TierResult {
  tier: RoadTierWidth;
  status: TierStatus;
  checks: { rowWidth: Check; frontage: Check; connecting: Check; distance: Check };
  flags: Flag[];
}

export interface StationResult {
  status: 'within' | 'outside' | 'unknown';
  boundary: StationBoundary;
  flags: Flag[];
}

export interface GfaLimit {
  ruleId: string;
  /** null = this rule imposes no floor-area cap. */
  maxGfa: number | null;
  /** true: GFA ≤ maxGfa allowed; false: GFA must be strictly below maxGfa. */
  inclusive: boolean;
  maxHeight?: number;
  heightInclusive?: boolean;
  reason: string;
  flags: Flag[];
}

export interface PermitInput {
  siteArea: number;
  buildingType: BuildingType;
  road: RoadInput;
  station: StationInput;
  stationBoundary?: StationBoundary;
}

export interface PermitResult {
  /** FAR × site area: the zone's ceiling before any other restriction. */
  theoreticalMax: number;
  /** Regulatory permitted floor area after all caps (geometry is applied later, in the envelope). */
  permitted: number;
  /** false → GFA must be strictly below `permitted`. */
  permittedInclusive: boolean;
  /** Rule IDs whose cap equals `permitted`. */
  binding: string[];
  limits: GfaLimit[];
  heightCap: { value: number; inclusive: boolean; ruleId: string } | null;
  tiers: Record<RoadTierWidth, TierResult>;
  station: StationResult;
  flags: Flag[];
}
