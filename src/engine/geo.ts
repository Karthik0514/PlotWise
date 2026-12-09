/**
 * Geographic measurement. lon/lat (WGS84, EPSG:4326) ⇄ UTM zone 47N (EPSG:32647).
 *
 * Area methods:
 *  - geodesic: exact area on the WGS84 ellipsoid (GeographicLib, Karney 2013) — the reference.
 *  - UTM grid: planar shoelace on EPSG:32647 coordinates. This is what BMA's ArcGIS layers
 *    store (SHAPE.AREA). Differs from geodesic by the UTM scale factor: near 100.56°E,
 *    13.72°N, k ≈ 0.99995, so grid area ≈ geodesic × k² (≈ −0.0096 %, measured).
 * Engine geometry (setbacks, envelope) runs in UTM metres; reported plot area is geodesic.
 */
import proj4 from 'proj4';
import * as GL from 'geographiclib-geodesic';
import { Ring, Vec2, signedArea } from './geom';

export type LonLat = [number, number];

export const UTM47N = '+proj=utm +zone=47 +datum=WGS84 +units=m +no_defs +type=crs';
const toUtm = proj4('EPSG:4326', UTM47N);

export function lonLatToUtm(p: LonLat): Vec2 {
  const [x, y] = toUtm.forward([p[0], p[1]]);
  return [x, y];
}
export function utmToLonLat(p: Vec2): LonLat {
  const [lon, lat] = toUtm.inverse([p[0], p[1]]);
  return [lon, lat];
}
export const ringToUtm = (ring: LonLat[]): Ring => ring.map(lonLatToUtm);

// CommonJS package: named export in some bundlers, default export in others.
const GLib = ((GL as unknown as { default?: typeof GL }).default ?? GL) as typeof GL;
const geod = GLib.Geodesic.WGS84;

/** Drops a closing vertex equal to the first. */
export function openRing<T extends number[]>(ring: T[]): T[] {
  const f = ring[0];
  const l = ring[ring.length - 1];
  return ring.length > 1 && f[0] === l[0] && f[1] === l[1] ? ring.slice(0, -1) : ring;
}

/** Geodesic area (m², positive) and perimeter (m) on the WGS84 ellipsoid. */
export function geodesicAreaPerimeter(ringIn: LonLat[]): { area: number; perimeter: number } {
  const ring = openRing(ringIn);
  const poly = geod.Polygon(false);
  for (const [lon, lat] of ring) poly.AddPoint(lat, lon);
  const r = poly.Compute(false, true);
  if (r.area === undefined) throw new Error('geodesic area unavailable');
  return { area: Math.abs(r.area), perimeter: r.perimeter };
}

export function geodesicDistance(a: LonLat, b: LonLat): number {
  return geod.Inverse(a[1], a[0], b[1], b[0]).s12 as number;
}

/** UTM point scale factor k at a location (transverse Mercator, series to 2nd order). */
export function utmScaleFactor(p: LonLat): number {
  const k0 = 0.9996;
  const lam0 = 99; // zone 47 central meridian
  const phi = (p[1] * Math.PI) / 180;
  const dl = ((p[0] - lam0) * Math.PI) / 180;
  const e2 = 0.00669437999014;
  const ep2 = e2 / (1 - e2);
  const c = ep2 * Math.cos(phi) ** 2;
  const a2 = (dl * Math.cos(phi)) ** 2;
  return k0 * (1 + ((1 + c) * a2) / 2 + ((5 - 4 * Math.tan(phi) ** 2) * a2 * a2) / 24);
}

export interface EdgeMeasure {
  index: number;
  from: LonLat;
  to: LonLat;
  /** Geodesic length, m. */
  length: number;
  /** UTM grid length, m. */
  lengthUtm: number;
}

export interface PlotMeasure {
  vertexCount: number;
  /** Reference: geodesic (ellipsoidal) area, m². */
  area: number;
  /** UTM 47N planar grid area, m² (comparable to BMA SHAPE.AREA). */
  areaUtm: number;
  /** (areaUtm − area) / area, %. */
  utmVsGeodesicPct: number;
  perimeter: number;
  edges: EdgeMeasure[];
  /** Ring in UTM metres, counter-clockwise, aligned with `edges` order (reversed if input was CW). */
  utmRing: Ring;
  /** True if the input ring was clockwise and was reversed. */
  reversed: boolean;
}

export function measurePlot(ringIn: LonLat[]): PlotMeasure {
  let ll = openRing(ringIn);
  let utm = ll.map(lonLatToUtm);
  let reversed = false;
  if (signedArea(utm) < 0) {
    ll = ll.slice().reverse();
    utm = utm.slice().reverse();
    reversed = true;
  }
  const { area, perimeter } = geodesicAreaPerimeter(ll);
  const areaUtm = Math.abs(signedArea(utm));
  const n = ll.length;
  const edges: EdgeMeasure[] = ll.map((a, i) => {
    const b = ll[(i + 1) % n];
    const ua = utm[i];
    const ub = utm[(i + 1) % n];
    return { index: i, from: a, to: b, length: geodesicDistance(a, b), lengthUtm: Math.hypot(ub[0] - ua[0], ub[1] - ua[1]) };
  });
  return {
    vertexCount: n, area, areaUtm, utmVsGeodesicPct: ((areaUtm - area) / area) * 100,
    perimeter, edges, utmRing: utm, reversed,
  };
}
