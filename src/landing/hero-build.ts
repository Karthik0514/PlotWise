// Builds the landing-page hero geometry from the engine (same pipeline and defaults as the app).
import { analyseSite, prepareContext, envelopeRoadsFor } from '../engine/site';
import { computeEnvelope } from '../engine/envelope';
import { permittedGfa, requiredOpenSpace } from '../engine/rules/calc';
import { conceptPodiumTower, conceptTwinSlabs } from '../engine/concepts';
import type { PermitInput } from '../engine/rules/types';
import type { MultiPolygon, Vec2 } from '../engine/geom';

export interface HeroFloor { b: number; t: number; p: number[][][][]; k?: string }
export interface HeroData {
  source: string;
  ring: number[][];
  footprint: number[][][][];
  envelope: HeroFloor[];
  concepts: { id: string; name: string; floors: HeroFloor[] }[];
  figures: { area: number; permitted: number; binding: string[]; floors: number; maxTop: number; concepts: { id: string; name: string; gfa: number; storeys: number; height: number }[] };
}

export function buildHero(fc: any, siteId = 'M'): HeroData {
  const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));
  const a = analyseSite(fc.features.find((f: any) => f.properties.siteId === siteId).geometry.coordinates[0], ctx);
  // same road choice as the app's "automatic" mode: longest measured frontage
  const side = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length)[0];
  const input: PermitInput = {
    siteArea: a.plot.area, buildingType: 'condo',
    road: { name: side.roadName, rowWidth: side.rowWidth, frontageLength: side.length, connectingRoadWidths: null, distanceToRoad: Math.max(0, side.gapMean) },
    station: a.stations[0] ? { distance: a.stations[0].distance, measuredFrom: 'station-proxy' } : { distance: null, measuredFrom: 'station-proxy' },
    stationBoundary: 'inclusive',
  };
  const permit = permittedGfa(input);
  const cap = permit.heightCap && permit.heightCap.ruleId === 'B-R1' ? permit.heightCap : null;
  const env = computeEnvelope({ plot: a.plot.utmRing, setbacks: a.plot.utmRing.map(() => 6), roads: envelopeRoadsFor(a, ctx), heightCap: cap, gapMode: 'assume-zero', floorHeight: 3.2 });
  const os = requiredOpenSpace({ gfa: permit.permitted, siteArea: a.plot.area, residential: true, highRiseOrSpecialLarge: true });
  const r = a.plot.utmRing, e = side.edges[0], p = r[e], q = r[(e + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ci = { plot: r, envelope: env, frontDir: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] as Vec2, targetGfa: permit.permittedInclusive ? permit.permitted : permit.permitted - 1, maxCoverage: os.maxCoveredFootprint };
  const cs = [conceptPodiumTower(ci), conceptTwinSlabs(ci)];
  const cx = r.reduce((s, v) => s + v[0], 0) / r.length, cy = r.reduce((s, v) => s + v[1], 0) / r.length;
  const loc = (v: number[]) => [Math.round((v[0] - cx) * 10) / 10, Math.round((v[1] - cy) * 10) / 10];
  const mp = (m: MultiPolygon) => m.map((poly) => poly.map((ring) => ring.map(loc)));
  return {
    source: `PlotWise engine, example plot ${siteId} (OSM outline, not a surveyed parcel); data snapshot 2026-12-09`,
    ring: r.map(loc),
    footprint: mp(env.footprint.polygons),
    envelope: env.floors.map((f) => ({ b: f.base, t: Math.round(f.top * 100) / 100, p: mp(f.polygons) })),
    concepts: cs.map((c) => ({ id: c.id, name: c.name, floors: c.floors.map((f) => ({ b: f.base, t: Math.round(f.top * 100) / 100, p: mp(f.polygons), k: f.part })) })),
    figures: {
      area: Math.round(a.plot.area), permitted: Math.round(permit.permitted), binding: permit.binding, floors: env.floors.length, maxTop: Math.round(env.maxTop * 10) / 10,
      concepts: cs.map((c) => ({ id: c.id, name: c.name, gfa: Math.round(c.gfa), storeys: c.storeys, height: Math.round(c.height * 10) / 10 })),
    },
  };
}
