/**
 * Which mapped existing buildings to leave out of the 3D surroundings for the current plot (pure; no DOM).
 * A building is left out when its middle lies on the plot, or when it reaches into the buildable area inside the
 * setbacks: a new building would replace it, and both cannot be drawn in one place. Neighbours whose mapped
 * outline only brushes the plot edge stay. This changes the picture only, never a figure.
 */
import polygonClipping from 'polygon-clipping';
import { LonLat, ringToUtm } from '../engine/geo';
import { MultiPolygon, Ring, Vec2, multiPolygonArea } from '../engine/geom';

export interface ExistingBuilding { id: string; ring: Ring; centre: Vec2; box: [number, number, number, number] }
const MIN_OVERLAP = 1; // m², absorbs drawing noise

const boxOf = (pts: Vec2[]): [number, number, number, number] => pts.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const inside = (p: Vec2, ring: Ring): boolean => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
};

export function prepareBuildings(features: { properties: { osm: string }; geometry: { coordinates: LonLat[][] } }[]): ExistingBuilding[] {
  return features.map((f) => {
    const ring = ringToUtm(f.geometry.coordinates[0]).slice(0, -1);
    return { id: f.properties.osm, ring, box: boxOf(ring), centre: [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length] };
  });
}

export function replacedBuildings(all: ExistingBuilding[], plot: Ring, buildable: MultiPolygon): string[] {
  const b = boxOf(plot);
  return all.filter((x) => {
    if (x.box[0] > b[2] || x.box[2] < b[0] || x.box[1] > b[3] || x.box[3] < b[1]) return false;
    if (inside(x.centre, plot)) return true;
    if (!buildable.length) return false;
    try { return multiPolygonArea(polygonClipping.intersection([x.ring] as any, buildable as any) as MultiPolygon) > MIN_OVERLAP; } catch { return true; }
  }).map((x) => x.id);
}
