/** Envelope → GeoJSON slabs for rendering (one feature per floor polygon; same polygons as the numbers). */
import { EnvelopeResult } from './envelope';
import { utmToLonLat, LonLat } from './geo';

export interface SlabFeature {
  type: 'Feature';
  properties: { floor: number; base: number; top: number; floorArea: number; part: number };
  geometry: { type: 'Polygon'; coordinates: LonLat[][] };
}

export function envelopeSlabs(env: EnvelopeResult): { type: 'FeatureCollection'; features: SlabFeature[] } {
  const features: SlabFeature[] = [];
  for (const fl of env.floors) {
    fl.polygons.forEach((poly, part) => {
      features.push({
        type: 'Feature',
        properties: { floor: fl.index, base: fl.base, top: fl.top, floorArea: fl.area, part },
        geometry: { type: 'Polygon', coordinates: poly.map((ring) => { const ll = ring.map(utmToLonLat); return [...ll, ll[0]]; }) },
      });
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Any stacked floors (envelope or concept) → GeoJSON slabs; extra properties copied per floor. */
export function floorSlabs<F extends { index: number; base: number; top: number; area: number; polygons: number[][][][] }>(
  floors: F[], extra: (f: F) => Record<string, unknown> = () => ({}),
): { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Record<string, unknown>; geometry: { type: 'Polygon'; coordinates: LonLat[][] } }[] } {
  const features = [];
  for (const fl of floors) {
    for (const [part, poly] of fl.polygons.entries()) {
      features.push({
        type: 'Feature' as const,
        properties: { floor: fl.index, base: fl.base, top: fl.top, floorArea: fl.area, part, ...extra(fl) },
        geometry: { type: 'Polygon' as const, coordinates: poly.map((ring) => { const ll = ring.map((p) => utmToLonLat(p as [number, number])); return [...ll, ll[0]]; }) },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}
