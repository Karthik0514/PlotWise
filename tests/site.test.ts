import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { analyseSite, prepareContext, toPermitInput, RoadFeature, StationFeature } from '../src/engine/site';
import { permittedGfa } from '../src/engine/rules/calc';

// Real-site measurements on the saved snapshot (data/raw/*_20261209 → scripts/build-sites.mjs).
// These pin the T1 findings; if the snapshot is rebuilt from newer data they must be re-checked.
type F = { properties: { kind: string; siteId?: string }; geometry: { coordinates: [number, number][][] } };
const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8')) as { features: F[] };
const ctx = prepareContext(
  fc.features.filter((f) => f.properties.kind.endsWith('road')) as unknown as RoadFeature[],
  fc.features.filter((f) => f.properties.kind === 'station') as unknown as StationFeature[],
);
const ring = (id: string) => fc.features.find((f) => f.properties.kind === 'site' && f.properties.siteId === id)!.geometry.coordinates[0];
const A = analyseSite(ring('A'), ctx);
const B = analyseSite(ring('B'), ctx);

describe('T1 snapshot integrity', () => {
  it('4 sites (main, secondary, 2 historical), BMA roads with official widths, 3 station points (no platform outlines)', () => {
    const kinds = fc.features.map((f) => f.properties.kind);
    expect(kinds.filter((k) => k === 'site')).toHaveLength(4);
    const roles = fc.features.filter((f) => f.properties.kind === 'site').map((f) => `${f.properties.siteId}:${(f.properties as any).role}`);
    expect(roles.sort()).toEqual(['A:historical', 'B:historical', 'M:main', 'S2:secondary']);
    for (const f of fc.features.filter((x) => x.properties.kind === 'site')) expect((f.properties as any).boundaryStatus).toMatch(/NOT a surveyed/);
    expect(kinds.filter((k) => k === 'bma-road').length).toBeGreaterThanOrEqual(7);
    expect(kinds.filter((k) => k === 'station')).toHaveLength(3);
    expect(kinds).not.toContain('platform');
  });
});

describe('T1 site A (OSM car-park outline)', () => {
  it('does NOT front any road with an official width: Rama IV ROW edge is 25.7 m away', () => {
    expect(A.frontage.sides).toHaveLength(0);
    const rama4 = A.frontage.nearest[0];
    expect(rama4.roadName).toContain('พระรามที่ 4');
    expect(rama4.rowWidth).toBe(30);
    expect(rama4.gap!).toBeCloseTo(25.7, 1);
  });
  it('nearest mapped carriageways are unnamed service roads (width unknown)', () => {
    expect(A.nearestOsm[0].highway).toBe('service');
    expect(A.nearestOsm[0].distance).toBeLessThan(1);
  });
  it('station proxy: QSNCC point is 742 m from the boundary (> 500 m by 242 m)', () => {
    expect(A.stations[0].name).toContain('Convention');
    expect(A.stations[0].distance).toBeCloseTo(742, -1);
    expect(A.stations[0].measuredFrom).toBe('station-proxy');
  });
});

describe('T1 site B (OSM brownfield outline)', () => {
  it('does NOT front Ratchadaphisek (ROW 40 m): ROW edge 12.7 m away', () => {
    expect(B.frontage.sides).toHaveLength(0);
    expect(B.frontage.nearest[0].roadName).toContain('รัชดาภิเษก');
    expect(B.frontage.nearest[0].rowWidth).toBe(40);
    expect(B.frontage.nearest[0].gap!).toBeCloseTo(12.7, 1);
  });
  it('station proxy: QSNCC point is 61 m from the boundary', () => {
    expect(B.stations[0].distance).toBeCloseTo(61, -1);
  });
});

describe('T1 live-update performance on the real context', () => {
  it('analyseSite (area + frontage + nearest + stations) < 20 ms per edit', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) { analyseSite(ring('A'), ctx); analyseSite(ring('B'), ctx); }
    const ms = (performance.now() - t0) / 40;
    console.log(`T1 analyseSite perf: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(20);
  });
});

describe('T1 → T3: rules on measured inputs (condo)', () => {
  it('site A as mapped: no frontage on Rama IV → ≤ 5,000 m², binding P-USE; B-R1 caps < 10,000 & < 23 m', () => {
    const r = permittedGfa(toPermitInput(A, 'condo'));
    expect(r.theoreticalMax).toBeCloseTo(7 * 9049.8, -1);
    expect(r.permitted).toBe(5000);
    expect(r.binding).toContain('P-USE');
    expect(r.heightCap?.value).toBe(23);
    expect(r.station.status).toBe('outside');
  });
  it('site B as mapped: within 500 m of station (proxy) → P-USE lifted, but B-R1 (no frontage) caps < 10,000 m²', () => {
    const r = permittedGfa(toPermitInput(B, 'condo'));
    expect(r.station.status).toBe('within');
    expect(r.permitted).toBe(10000);
    expect(r.permittedInclusive).toBe(false);
    expect(r.binding).toContain('B-R1');
    expect(r.flags.map((f) => f.id)).toContain('A-PLATFORM');
  });
});

const M = analyseSite(ring('M'), ctx);
const S2 = analyseSite(ring('S2'), ctx);

describe('Main demo plot M (OSM way 1186828132) — provisional', () => {
  it('area 21,981.8 m²; fronts Ratchadaphisek (BMA ROW 40 m) for 89.7 m on one edge', () => {
    expect(M.plot.area).toBeCloseTo(21981.8, 0);
    const s = M.frontage.sides[0];
    expect(s.roadName).toContain('รัชดาภิเษก');
    expect(s.rowWidth).toBe(40);
    expect(s.length).toBeCloseTo(89.7, 0);
    expect(s.edges).toHaveLength(1);
  });
  it('frontage relies on the ±3 m tolerance: boundary is 2.2–2.3 m behind the ROW edge (flag GAP-2.2)', () => {
    const s = M.frontage.sides[0];
    expect(s.gapMin).toBeGreaterThan(2.1);
    expect(s.gapMax).toBeLessThan(2.4);
    // with a 2 m tolerance it would NOT count — the result depends on that measurement assumption
    expect(analyseSite(ring('M'), ctx, { gapTol: 2 }).frontage.sides).toHaveLength(0);
    const f = fc.features.find((x) => x.properties.siteId === 'M')!.properties as any;
    expect(f.flags.join(' ')).toMatch(/GAP-2\.2/);
  });
  it('condo rules: FAR binds (153,872 m²); station within (proxy 104 m); A-CONNECT, A-STRIP, A-PLATFORM raised', () => {
    const r = permittedGfa(toPermitInput(M, 'condo'));
    expect(r.permitted).toBeCloseTo(7 * M.plot.area, 6);
    expect(r.binding).toEqual(['P-FAR']);
    expect(r.station.status).toBe('within');
    expect(M.stations[0].distance).toBeCloseTo(104, -1);
    expect(r.tiers[30].status).toBe('pass-assumed');
    expect(r.flags.map((x) => x.id)).toEqual(expect.arrayContaining(['A-CONNECT', 'A-STRIP', 'A-PLATFORM']));
  });
});

describe('Secondary example S2 (OSM way 1186804678) — different binding rule', () => {
  it('fronts Duang Phithak (ROW 13 m) for 41.7 m; Reg. 33 (B-R1) binds at 30,000 m²', () => {
    expect(S2.plot.area).toBeCloseTo(21960.4, 0);
    expect(S2.frontage.sides[0].rowWidth).toBe(13);
    expect(S2.frontage.sides[0].length).toBeCloseTo(41.7, 0);
    const r = permittedGfa(toPermitInput(S2, 'condo'));
    expect(r.permitted).toBe(30000);
    expect(r.binding).toEqual(['B-R1']);
    expect(r.tiers[16].status).toBe('fail');
  });
});
