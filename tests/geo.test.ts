import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LonLat, measurePlot, utmToLonLat, lonLatToUtm, utmScaleFactor, geodesicAreaPerimeter } from '../src/engine/geo';
import { Ring } from '../src/engine/geom';

// Shapes are built in UTM 47N metres around the study area, converted to lon/lat, then measured.
// Exact UTM area is known analytically; geodesic area ≈ UTM area / k² (k = point scale factor).
const O = lonLatToUtm([100.5615, 13.7185]);
const toLL = (r: Ring): LonLat[] => r.map(([x, y]) => utmToLonLat([O[0] + x, O[1] + y]));
const k = utmScaleFactor([100.5615, 13.7185]);

describe('T1 area — known shapes (UTM → lon/lat → measure)', () => {
  it('UTM scale factor near the sites is ≈ 0.99995 (grid area ≈ −0.01 %)', () => {
    expect(k).toBeGreaterThan(0.9999);
    expect(k).toBeLessThan(1.0);
  });

  const cases: [string, Ring, number][] = [
    ['100 × 100 m square', [[0, 0], [100, 0], [100, 100], [0, 100]], 10000],
    ['L-shape (concave), 60×60 minus 40×40', [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]], 2000],
    ['U-shape (concave, notch on the road side)', [[0, 0], [15, 0], [15, 8], [25, 8], [25, 0], [40, 0], [40, 30], [0, 30]], 1120],
    ['irregular 7-gon (shoelace reference)', [[0, 0], [52.3, -4.1], [71.8, 22.6], [48.2, 31.7], [55.4, 58.9], [12.6, 47.3], [-8.4, 19.2]], NaN],
    ['thin sliver 200 × 2 m', [[0, 0], [200, 0], [200, 2], [0, 2]], 400],
  ];
  for (const [name, ring, expected] of cases) {
    it(name, () => {
      const m = measurePlot(toLL(ring));
      let exact = expected;
      if (Number.isNaN(exact)) exact = Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
      expect(Math.abs(m.areaUtm - exact)).toBeLessThan(1e-4); // round-trip projection is exact to < 0.1 mm²
      expect(Math.abs(m.area - exact / (k * k)) / m.area).toBeLessThan(2e-6); // geodesic vs grid/k²
      expect(m.utmVsGeodesicPct).toBeCloseTo((k * k - 1) * 100, 3);
    });
  }

  it('clockwise input and a repeated closing vertex give the same area; edges are re-ordered CCW', () => {
    const ring: Ring = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]];
    const a = measurePlot(toLL(ring));
    const cw = toLL(ring).slice().reverse();
    const b = measurePlot([...cw, cw[0]]);
    expect(b.area).toBeCloseTo(a.area, 6);
    expect(b.reversed).toBe(true);
    expect(b.vertexCount).toBe(6);
  });

  it('edge lengths: geodesic ≈ grid / k, and perimeter = sum of edges', () => {
    const m = measurePlot(toLL([[0, 0], [100, 0], [100, 50], [0, 50]]));
    expect(m.edges[0].lengthUtm).toBeCloseTo(100, 6);
    expect(m.edges[0].length).toBeCloseTo(100 / k, 3);
    expect(m.perimeter).toBeCloseTo(m.edges.reduce((s, e) => s + e.length, 0), 6);
  });
});

describe('T1 area — validated against an official figure', () => {
  it('zone พ.3-27 polygon: our UTM grid area matches BMA SHAPE.AREA (computed in EPSG:32647)', () => {
    // Same polygon fetched in EPSG:32647 — exact comparison, independent of reprojection.
    const u = JSON.parse(readFileSync('data/raw/bma_zone_p3-27_utm47_20261209.json', 'utf8'));
    const ring: Ring = u.features[0].geometry.rings[0];
    const shoelace = Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    expect(Math.abs(shoelace - u.features[0].attributes['SHAPE.AREA'])).toBeLessThan(1); // 1 m² in 1.46 km²
  });

  it('zone พ.3-27 from WGS84 GeoJSON: our pipeline reproduces BMA area within 0.01 %', () => {
    const g = JSON.parse(readFileSync('data/raw/bma_zone_p3-27_wgs84_20261209.geojson', 'utf8'));
    const f = g.features[0];
    const m = measurePlot(f.geometry.coordinates[0]);
    const official = f.properties['SHAPE.AREA'];
    expect(Math.abs(m.areaUtm - official) / official).toBeLessThan(1e-4);
    // and geodesic differs from BMA's grid figure by the expected scale-factor amount
    expect(Math.abs(m.area - official) / official).toBeLessThan(5e-4);
  });
});

describe('T1 — saved site snapshot (regression; data/sites.geojson from scripts/build-sites.mjs)', () => {
  const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
  const site = (id: string) => fc.features.find((f: { properties: { kind: string; siteId?: string } }) => f.properties.kind === 'site' && f.properties.siteId === id);
  it('site A (OSM way 500230825): 20 vertices, geodesic area 9,049.8 m²', () => {
    const m = measurePlot(site('A').geometry.coordinates[0]);
    expect(m.vertexCount).toBe(20);
    expect(m.area).toBeCloseTo(9049.8, 0);
  });
  it('site B (OSM way 1186804687): 18 vertices, geodesic area 15,684.1 m²', () => {
    const m = measurePlot(site('B').geometry.coordinates[0]);
    expect(m.vertexCount).toBe(18);
    expect(m.area).toBeCloseTo(15684.1, 0);
  });
  it('geodesic area agrees with an independent planar check (equirectangular) within 0.5 %', () => {
    for (const id of ['A', 'B']) {
      const ring: LonLat[] = site(id).geometry.coordinates[0];
      const lat0 = ring[0][1];
      const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
      const p = ring.map(([lo, la]) => [lo * kx, la * ky]);
      const approx = Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
      expect(Math.abs(approx - geodesicAreaPerimeter(ring).area) / approx).toBeLessThan(5e-3);
    }
  });
});
