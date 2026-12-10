/**
 * Site analysis from GeoJSON (pure; no DOM, no fs): area, frontage, nearest roads, station proxy.
 * Inputs are the features of data/sites.geojson (or a user-edited plot ring).
 */
import { LonLat, PlotMeasure, lonLatToUtm, measurePlot, utmToLonLat } from './geo';
import { FrontageOptions, FrontageResult, RoadLine, measureFrontage } from './frontage';
import { Vec2, distPointSegment, ringArea } from './geom';
import { RowOverlap, rowOverlap } from './row-overlap';
import type { BuildingType, PermitInput, RoadInput } from './rules/types';
import type { EnvelopeRoad } from './envelope';

export interface RoadFeature {
  type: 'Feature';
  properties: { kind: 'bma-road' | 'osm-road'; name?: string | null; nameEn?: string | null; rowWidth?: number | null; highway?: string; osmWay?: number };
  geometry: { type: 'LineString'; coordinates: LonLat[] } | { type: 'MultiLineString'; coordinates: LonLat[][] };
}
export interface StationFeature {
  type: 'Feature';
  properties: { kind: 'station' | 'station-entrance'; name?: string | null; nameEn?: string | null };
  geometry: { type: 'Point'; coordinates: LonLat };
}

export interface StationDistance {
  name: string;
  /** Plot boundary → station point (UTM grid, m). A PROXY: clause 37 measures from the platform edge. */
  distance: number;
  measuredFrom: 'station-proxy';
}

export interface SiteAnalysis {
  plot: PlotMeasure;
  /** Frontage against roads with an official ROW width (BMA). */
  frontage: FrontageResult;
  /** Nearest mapped carriageways (OSM, no official width) — context only. */
  nearestOsm: { name: string; highway: string; distance: number }[];
  stations: StationDistance[];
}

const linesOf = (f: RoadFeature): LonLat[][] => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]);

export function bmaRoadLines(features: RoadFeature[]): RoadLine[] {
  return features
    .filter((f) => f.properties.kind === 'bma-road')
    .map((f, i) => ({
      id: `bma-${i}`,
      name: f.properties.name ?? '(unnamed)',
      rowWidth: f.properties.rowWidth ?? null,
      lines: linesOf(f).map((l) => l.map(lonLatToUtm)),
    }));
}

function boundaryDistance(ring: Vec2[], p: Vec2): number {
  let m = Infinity;
  for (let i = 0; i < ring.length; i++) m = Math.min(m, distPointSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return m;
}

export interface PreparedContext {
  bma: RoadLine[];
  osm: (RoadLine & { highway: string })[];
  stations: { name: string; utm: Vec2 }[];
}

/** Reproject roads/stations once (proj4 is the slow part); reuse for every plot edit. */
export function prepareContext(roads: RoadFeature[], stations: StationFeature[]): PreparedContext {
  return {
    bma: bmaRoadLines(roads),
    osm: roads
      .filter((f) => f.properties.kind === 'osm-road' && f.properties.highway !== 'footway')
      .map((f, i) => ({
        id: `osm-${i}`,
        name: f.properties.nameEn ?? f.properties.name ?? '(unnamed)',
        highway: f.properties.highway ?? '',
        rowWidth: null,
        lines: linesOf(f).map((l) => l.map(lonLatToUtm)),
      })),
    stations: stations
      .filter((s) => s.properties.kind === 'station')
      .map((s) => ({ name: s.properties.nameEn ?? s.properties.name ?? '(station)', utm: lonLatToUtm(s.geometry.coordinates) })),
  };
}

export function analyseSite(plotRing: LonLat[], ctx: PreparedContext, opts: FrontageOptions = {}): SiteAnalysis {
  const plot = measurePlot(plotRing);
  const frontage = measureFrontage(plot.utmRing, ctx.bma, opts);
  const byId = new Map(ctx.osm.map((r) => [r.id, r]));
  const nearestOsm = measureFrontage(plot.utmRing, ctx.osm, opts).nearest.slice(0, 8).map((r) => ({
    name: r.roadName,
    highway: byId.get(r.roadId)?.highway ?? '',
    distance: r.centrelineDist,
  }));
  const stationsOut = ctx.stations
    .map((s) => ({ name: s.name, distance: boundaryDistance(plot.utmRing, s.utm), measuredFrom: 'station-proxy' as const }))
    .sort((a, b) => a.distance - b.distance);
  return { plot, frontage, nearestOsm, stations: stationsOut };
}

export interface PlotAnalysis {
  /** The outline exactly as drawn. */
  drawn: PlotMeasure;
  /** Mapped road land inside the outline; null = none. Areas here are geodesic m², like the plot area. */
  overlap: RowOverlap | null;
  /** What the rules and geometry may be calculated on: the drawn outline itself when nothing overlaps, otherwise the
   *  largest part outside the mapped road land (always provisional). null = no reliable part is left. */
  used: SiteAnalysis | null;
}

/**
 * Site analysis that does not count mapped public road land as private land. Every later figure (FAR,
 * open space, frontage, station distance, setbacks, envelope) starts from `used`, so road land is taken
 * out exactly once, here. Without an overlap the result is analyseSite() unchanged.
 */
export function analysePlot(plotRing: LonLat[], ctx: PreparedContext, opts: FrontageOptions = {}): PlotAnalysis {
  const drawn = measurePlot(plotRing);
  const o = rowOverlap(drawn.utmRing, ctx.bma);
  if (!o) return { drawn, overlap: null, used: analyseSite(plotRing, ctx, opts) };
  const k = drawn.area / ringArea(drawn.utmRing); // UTM grid → geodesic area
  const overlap: RowOverlap = { ...o, area: o.area == null ? null : o.area * k, cutOffArea: o.cutOffArea * k, roads: o.roads.map((r) => ({ ...r, area: r.area * k })) };
  return { drawn, overlap, used: o.usable ? analyseSite(o.usable.map(utmToLonLat), ctx, opts) : null };
}

/**
 * Measured site → T3 rule input. Uses the road with the longest measured frontage; if the plot
 * fronts no road with an official width, uses the nearest such road with frontage 0 and its gap
 * as distance-to-road (measured on the given outline — which may not be the legal parcel).
 * Connecting-road widths are never measured here → null (T3 raises A-CONNECT / treats as assumed).
 */
export function toPermitInput(a: SiteAnalysis, buildingType: BuildingType): PermitInput {
  const sides = Object.values(a.frontage.bestByRoad).sort((x, y) => y.length - x.length);
  const best = sides[0];
  const nearestWithWidth = a.frontage.nearest.find((r) => r.rowWidth != null);
  if (!best && !nearestWithWidth) throw new Error('no road with an official ROW width near the plot');
  const road: RoadInput = best
    ? { name: best.roadName, rowWidth: best.rowWidth, frontageLength: best.length, connectingRoadWidths: null, distanceToRoad: Math.max(0, best.gapMean) }
    : { name: nearestWithWidth!.roadName, rowWidth: nearestWithWidth!.rowWidth!, frontageLength: 0, connectingRoadWidths: null, distanceToRoad: Math.max(0, nearestWithWidth!.gap!) };
  const st = a.stations[0];
  return {
    siteArea: a.plot.area,
    buildingType,
    road,
    station: st ? { distance: st.distance, measuredFrom: 'station-proxy' } : { distance: null, measuredFrom: 'station-proxy' },
  };
}

/** H1 roads for the envelope: BMA roads with an official width whose ROW edge is within `maxGap` m of the plot. */
export const H1_ROAD_MAX_GAP = 100;
export function envelopeRoadsFor(a: SiteAnalysis, ctx: PreparedContext, maxGap = H1_ROAD_MAX_GAP): EnvelopeRoad[] {
  const byId = new Map(ctx.bma.map((r) => [r.id, r]));
  return a.frontage.nearest
    .filter((n) => n.rowWidth != null && n.gap != null && n.gap <= maxGap)
    .map((n) => ({ name: n.roadName, rowWidth: n.rowWidth!, centreline: byId.get(n.roadId)!.lines, gap: n.gap }));
}
