/**
 * Plot outlines that come from the user: checks on a drawn outline, and the GeoJSON import (pure; no DOM).
 * Nothing here repairs or moves an outline. An outline PlotWise cannot use is refused with the reason.
 */
import { LonLat, geodesicDistance, ringToUtm } from '../engine/geo';
import { ringArea, validateRing } from '../engine/geom';

export const PLOT_LIMITS = { maxBytes: 2_000_000, maxCorners: 300, minArea: 20, maxArea: 500_000 };
/** Longitude/latitude box in which PlotWise has road data. */
export interface DataArea { west: number; south: number; east: number; north: number }

/** Why an outline cannot be analysed, in plain words; null = usable. `ring` may be open or closed. */
export function outlineProblem(ring: LonLat[]): string | null {
  const utm = ringToUtm(ring);
  const issues = validateRing(utm);
  if (issues.some((x) => x.kind === 'too-few-vertices' || x.kind === 'zero-area')) return 'An outline needs at least three corners that are not in a straight line.';
  if (issues.some((x) => x.kind === 'self-intersection')) return 'The outline crosses itself. Move or remove a corner so that no two sides cross.';
  const area = ringArea(utm);
  if (area < PLOT_LIMITS.minArea) return `The outline covers only ${Math.max(1, Math.round(area))} m². Zoom in and check its corners.`;
  if (area > PLOT_LIMITS.maxArea) return `The outline covers ${(area / 1e6).toFixed(1)} km². PlotWise works on single plots up to ${PLOT_LIMITS.maxArea / 1e6} km².`;
  return null;
}

export type BoundaryImport = { ok: true; ring: LonLat[]; notes: string[] } | { ok: false; error: string };
const fail = (error: string): BoundaryImport => ({ ok: false, error });

/** Reads one plot boundary from the text of a GeoJSON file. */
export function parseBoundary(raw: string, area: DataArea): BoundaryImport {
  if (raw.length > PLOT_LIMITS.maxBytes) return fail('The file is too large. Export just the one plot boundary.');
  const text = raw.replace(/^﻿/, '').trim();
  if (!text) return fail('The file is empty.');
  if (text.startsWith('<')) return fail('This looks like a KML or XML file. Export the boundary as GeoJSON instead.');
  if (text.startsWith('PK')) return fail('This looks like a zipped file (KMZ or Shapefile). Export the boundary as GeoJSON instead.');
  let root: any;
  try { root = JSON.parse(text); } catch { return fail('The file is not valid GeoJSON: it could not be read as JSON.'); }

  const crs = root?.crs?.properties?.name;
  if (typeof crs === 'string' && !/CRS84|EPSG:+(?:\d*:)?4326$/i.test(crs)) return fail(`The file uses the coordinate system ${crs.slice(0, 60)}. Export it as WGS 84 longitude/latitude (EPSG:4326).`);

  const polygons: any[] = [], others = new Set<string>();
  const visit = (g: any, depth = 0): void => {
    if (!g || typeof g !== 'object' || depth > 8) return;
    if (g.type === 'FeatureCollection' && Array.isArray(g.features)) g.features.forEach((f: any) => visit(f, depth + 1));
    else if (g.type === 'Feature') visit(g.geometry, depth + 1);
    else if (g.type === 'GeometryCollection' && Array.isArray(g.geometries)) g.geometries.forEach((x: any) => visit(x, depth + 1));
    else if (g.type === 'Polygon') polygons.push(g.coordinates);
    else if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates)) polygons.push(...g.coordinates);
    else if (typeof g.type === 'string') others.add(g.type);
  };
  visit(root);
  if (!polygons.length) return fail(others.size ? `The file has no polygon, only ${[...others].slice(0, 3).join(', ').slice(0, 60)}. Save the plot boundary as a closed polygon.` : 'The file is JSON but contains no GeoJSON polygon.');
  if (polygons.length > 1) return fail(`The file has ${polygons.length} polygons. Export only the plot you want to test.`);
  const rings = polygons[0];
  if (!Array.isArray(rings) || !Array.isArray(rings[0])) return fail('The polygon in the file has no coordinates.');
  if (rings.length > 1) return fail('The polygon has a hole in it. PlotWise needs a single outline without holes.');

  const ring: LonLat[] = [];
  for (const p of rings[0]) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return fail('Some corners in the file are not valid coordinates.');
    const q: LonLat = [Math.round(p[0] * 1e8) / 1e8, Math.round(p[1] * 1e8) / 1e8]; // 1e-8° ≈ 1 mm
    const last = ring[ring.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) ring.push(q);
  }
  if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
  if (ring.length < 3) return fail('The polygon has fewer than three different corners.');
  if (ring.length > PLOT_LIMITS.maxCorners) return fail(`The outline has ${ring.length} corners; the most PlotWise accepts is ${PLOT_LIMITS.maxCorners}. Simplify it and export again.`);

  const c: LonLat = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  const within = (x: number, y: number) => x >= area.west && x <= area.east && y >= area.south && y <= area.north;
  if (within(c[1], c[0])) return fail('The coordinates are in the wrong order (latitude first). GeoJSON needs longitude first, for example [100.56, 13.72].');
  if (ring.some((p) => Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90)) return fail('The coordinates are not longitude and latitude, so the file probably uses a map projection such as UTM. Export it as WGS 84 (EPSG:4326).');
  if (!within(c[0], c[1])) {
    const mid: LonLat = [(area.west + area.east) / 2, (area.south + area.north) / 2];
    const km = geodesicDistance(c, mid) / 1000;
    return fail(`This plot is about ${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US')} km from the area PlotWise covers. This version has road data only for the neighbourhood around MRT Queen Sirikit National Convention Centre in Bangkok.`);
  }
  const problem = outlineProblem(ring);
  if (problem) return fail(problem);
  return { ok: true, ring: [...ring, ring[0]], notes: others.size ? [`Other shapes in the file were ignored (${[...others].slice(0, 3).join(', ').slice(0, 60)}).`] : [] };
}
