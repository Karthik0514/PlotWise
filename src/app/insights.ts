/**
 * Explanations derived from the engine (pure; no DOM). Nothing here changes a legal rule or a
 * result: it re-runs the same engine functions with one input changed ("what if") and reports
 * which limit produced the permitted figure.
 */
import { permittedGfa } from '../engine/rules/calc';
import { BC, USE_TIERS } from '../engine/rules/catalog';
import type { PermitInput, PermitResult } from '../engine/rules/types';
import type { Vec2 } from '../engine/geom';

type LL = number[];

// ---------------------------------------------------------------- zoning coverage
export interface ZoneCheck {
  /** inside: centre and every corner inside one loaded zone polygon; partial: some inside; outside: none. */
  status: 'inside' | 'partial' | 'outside';
  /** English form, e.g. P.3-27. */
  subzone?: string;
  /** As in the BMA data, e.g. พ.๓-๒๗. */
  subzoneTh?: string;
  far?: number;
  osr?: number;
  cornersInside: number;
  corners: number;
}
function inRing(p: LL, r: LL[]) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}
const inPoly = (p: LL, poly: LL[][]) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h));
/** Thai digits → Arabic (BMA data uses Thai numerals: พ.๓-๒๗ → พ.3-27). */
export const arabic = (s: string) => s.replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50));

export function zoneCheck(ring: LL[], zones: { features: { properties: any; geometry: any }[] }): ZoneCheck {
  const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
  const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  let best: ZoneCheck = { status: 'outside', cornersInside: 0, corners: pts.length };
  for (const f of zones.features) {
    const polys: LL[][][] = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const within = (p: LL) => polys.some((poly) => inPoly(p, poly));
    const n = pts.filter(within).length;
    const cIn = within(c);
    if (n === 0 && !cIn) continue;
    const status = n === pts.length && cIn ? 'inside' : 'partial';
    if (status === 'inside' || n > best.cornersInside) {
      best = { status, subzone: arabic(f.properties.LUP_SUBZON ?? '').replace(/^พ\./, 'P.'), subzoneTh: f.properties.LUP_SUBZON, far: f.properties.LUP_FAR, osr: f.properties.LUP_OSR, cornersInside: n, corners: pts.length };
      if (status === 'inside') break;
    }
  }
  return best;
}

// ---------------------------------------------------------------- why this permitted figure
export interface LimitRow {
  ruleId: string;
  name: string;
  /** null = this rule sets no cap here. */
  maxGfa: number | null;
  inclusive: boolean;
  reason: string;
  binding: boolean;
  /** True when the outcome of this limit rests on an assumption flag. */
  assumed: boolean;
  flagIds: string[];
}
export const LIMIT_NAME: Record<string, string> = {
  'P-FAR': 'Zone floor area ratio (FAR 7 : 1)',
  'P-USE': 'Condo size vs road width / station',
  'B-R1': 'Road access for large buildings',
};
export function limitRows(p: PermitResult): LimitRow[] {
  return p.limits.map((l) => ({
    ruleId: l.ruleId, name: LIMIT_NAME[l.ruleId] ?? l.ruleId, maxGfa: l.maxGfa, inclusive: l.inclusive, reason: l.reason,
    binding: p.binding.includes(l.ruleId), assumed: l.flags.some((f) => f.kind === 'assumption'),
    flagIds: l.flags.map((f) => f.id),
  }));
}

// ---------------------------------------------------------------- sensitivities ("what if")
export interface WhatIf { label: string; permitted: number; inclusive: boolean; binding: string[]; changes: boolean }
const run = (input: PermitInput): PermitResult => permittedGfa(input);
const same = (a: PermitResult, b: PermitResult) => Math.abs(a.permitted - b.permitted) < 1e-6 && a.permittedInclusive === b.permittedInclusive;
const wi = (label: string, base: PermitResult, alt: PermitResult): WhatIf => ({ label, permitted: alt.permitted, inclusive: alt.permittedInclusive, binding: alt.binding, changes: !same(base, alt) });

/**
 * Station: the distance is measured to a mapped station POINT; clause 37 measures from the platform
 * edge, which is not in the data. Report what the permitted figure would be on the other side of 500 m.
 */
export function stationWhatIf(input: PermitInput, base: PermitResult): WhatIf | null {
  const d = input.station.distance;
  if (d == null) return null;
  const within = base.station.status === 'within';
  const alt = run({ ...input, station: { ...input.station, distance: within ? USE_TIERS.stationRadius + 1 : 0 } });
  return wi(within ? 'if the platform edge is more than 500 m away' : 'if the platform edge is within 500 m', base, alt);
}

/** Frontage: if the measured frontage is below the 12 m access test, what would 12 m on this road give? */
export function frontageWhatIf(input: PermitInput, base: PermitResult): WhatIf | null {
  const f = input.road.frontageLength ?? 0;
  if (f >= BC.r1Frontage) return null;
  const alt = run({ ...input, road: { ...input.road, frontageLength: BC.r1Frontage, distanceToRoad: 0 } });
  return wi(`if the plot had ${BC.r1Frontage} m of frontage on this road`, base, alt);
}

/** Does the permitted figure depend on the station exception (i.e. would it change without it)? */
export function dependsOnStation(input: PermitInput, base: PermitResult): boolean {
  const w = stationWhatIf(input, base);
  return !!w && base.station.status === 'within' && w.changes;
}

// ---------------------------------------------------------------- frontage gap geometry
/** Closest point pair between a plot ring and a road centreline; returns the plot point, the point on
 *  the near right-of-way edge (centreline point moved half the ROW towards the plot) and the gap. */
export function gapToRoad(ring: Vec2[], lines: Vec2[][], rowWidth: number): { plot: Vec2; edge: Vec2; centre: Vec2; gap: number } | null {
  let best: { plot: Vec2; centre: Vec2; d: number } | null = null;
  const closest = (p: Vec2, a: Vec2, b: Vec2): Vec2 => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
    return [a[0] + t * dx, a[1] + t * dy];
  };
  const consider = (plot: Vec2, centre: Vec2) => { const d = Math.hypot(plot[0] - centre[0], plot[1] - centre[1]); if (!best || d < best.d) best = { plot, centre, d }; };
  const n = ring.length;
  for (const l of lines) for (let j = 0; j + 1 < l.length; j++) {
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      consider(a, closest(a, l[j], l[j + 1]));
      consider(closest(l[j], a, b), l[j]);
      consider(closest(l[j + 1], a, b), l[j + 1]);
    }
  }
  if (!best) return null;
  const { plot, centre, d } = best as { plot: Vec2; centre: Vec2; d: number };
  const h = rowWidth / 2;
  const edge: Vec2 = d > 1e-9 ? [centre[0] + ((plot[0] - centre[0]) / d) * Math.min(h, d), centre[1] + ((plot[1] - centre[1]) / d) * Math.min(h, d)] : centre;
  return { plot, edge, centre, gap: d - h };
}
