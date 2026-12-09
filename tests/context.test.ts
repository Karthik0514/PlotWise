import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseHeight, heightOf, foldName, LEVEL_HEIGHT_M, DEFAULT_LEVELS } from '../src/engine/osm';
import { analyseSite, prepareContext, RoadFeature, StationFeature } from '../src/engine/site';
import { LonLat } from '../src/engine/geo';

// T5: static context layers baked by scripts/bake-context.ts from the dated snapshots.
const read = (f: string) => readFileSync(`data/context/${f}`, 'utf8');
const files = ['buildings.geojson', 'roads.geojson', 'rail.geojson', 'zone.geojson'];
const raw = Object.fromEntries(files.map((f) => [f, read(f)]));
const B = JSON.parse(raw['buildings.geojson']);
const R = JSON.parse(raw['roads.geojson']);
const RAIL = JSON.parse(raw['rail.geojson']);
const manifest = JSON.parse(read('manifest.json'));
const sites = JSON.parse(readFileSync('data/sites.geojson', 'utf8')).features.filter((f: any) => f.properties.kind === 'site');

describe('T5 helpers', () => {
  it('parseHeight: metres only; other units are not guessed', () => {
    expect(parseHeight('45')).toBe(45);
    expect(parseHeight('128 m')).toBe(128);
    expect(parseHeight('98.5 metres')).toBe(98.5);
    expect(parseHeight('300 ft')).toBeNull();
    expect(parseHeight('~40')).toBeNull();
    expect(parseHeight(undefined)).toBeNull();
  });
  it('heightOf: height tag > levels × 3.2 m > estimate (2 storeys), each with its source', () => {
    expect(heightOf({ height: '120', 'building:levels': '30' })).toEqual({ height: 120, source: 'tag:height', levels: 30 });
    expect(heightOf({ 'building:levels': '16' })).toEqual({ height: 16 * LEVEL_HEIGHT_M, source: 'tag:building:levels', levels: 16 });
    expect(heightOf({ building: 'yes' })).toEqual({ height: DEFAULT_LEVELS * LEVEL_HEIGHT_M, source: 'estimated', levels: null });
    expect(heightOf({ height: 'tall', 'building:levels': '0' }).source).toBe('estimated');
  });
  it('foldName: BMA and OSM names of the same road match; different roads do not', () => {
    expect(foldName('ซอยสุขุมวิท 26 (ซอยอารีย์)')).toBe(foldName('ซอยสุขุมวิท 26'));
    expect(foldName('ถนนเกษมราษฏร์')).toBe(foldName('ถนนเกษมราษฎร์')); // BMA ฏ vs OSM ฎ
    expect(foldName('ถนน ณ ระนอง')).toBe(foldName('ถนนณระนอง'));
    expect(foldName('ถนนพระรามที่ 4')).not.toBe(foldName('ถนนพระรามที่ 3'));
  });
});

describe('T5 static files: size, parse time, provenance', () => {
  it('total < 1.5 MB gzipped (target); measured', () => {
    const gz = files.reduce((s, f) => s + gzipSync(raw[f]).length, 0);
    console.log(`T5 context gzip total: ${(gz / 1024).toFixed(1)} KB`);
    expect(gz).toBeLessThan(1.5 * 1024 * 1024);
    expect(manifest.totalGzipBytes).toBe(gz);
  });
  it('parse all layers < 300 ms', () => {
    const t0 = performance.now();
    for (const f of files) JSON.parse(raw[f]);
    const ms = performance.now() - t0;
    console.log(`T5 parse: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(300);
  });
  it('every feature carries its OSM id; layers carry licence and snapshot date', () => {
    for (const fc of [B, R, RAIL]) {
      expect(fc.meta.license).toMatch(/ODbL/);
      expect(fc.meta.snapshot).toBe('2026-12-09');
      for (const f of fc.features) expect(f.properties.osm).toMatch(/^[nwr]\d+$/);
    }
  });
});

describe('T5 buildings', () => {
  it('every building has a positive height and a height source', () => {
    for (const f of B.features) {
      expect(f.properties.height).toBeGreaterThan(0);
      expect(['tag:height', 'tag:building:levels', 'estimated']).toContain(f.properties.heightSource);
    }
  });
  it('height coverage is reported honestly: most heights are estimates', () => {
    const n = B.features.length;
    const est = B.features.filter((f: any) => f.properties.heightSource === 'estimated').length;
    expect(manifest.heightSources.estimated).toBe(est);
    expect(est / n).toBeGreaterThan(0.9); // pins the finding; if data improves, update docs
  });
  it('tagged heights are consistent with tagged levels where both exist (2.5–6 m per storey)', () => {
    for (const f of B.features.filter((x: any) => x.properties.heightSource === 'tag:height' && x.properties.levels)) {
      const per = f.properties.height / f.properties.levels;
      expect(per).toBeGreaterThan(2.5);
      expect(per).toBeLessThan(6);
    }
  });
  it('main plot: 3 existing buildings mapped on it, one tagged 16 storeys', () => {
    const on = B.features.filter((f: any) => f.properties.onMainPlot);
    expect(on).toHaveLength(3);
    expect(on.some((f: any) => f.properties.levels === 16)).toBe(true);
  });
  it('rings are closed and have ≥ 4 positions', () => {
    for (const f of B.features) for (const r of f.geometry.coordinates) {
      expect(r.length).toBeGreaterThanOrEqual(4);
      expect(r[0]).toEqual(r[r.length - 1]);
    }
  });
});

describe('T5 roads: BMA ROW joined by name + proximity', () => {
  const widthsOf = (name: string) => new Set(R.features.filter((f: any) => f.properties.name === name && f.properties.rowWidth != null).map((f: any) => f.properties.rowWidth));
  it('known widths: Ratchadaphisek 40, Rama IV 30 (and 40.6 where BMA says so), Duang Phithak 13, Kasem Rat 38.1, Soi 22 11, Soi 26 11.4', () => {
    expect([...widthsOf('ถนนรัชดาภิเษก')]).toEqual([40]);
    expect(widthsOf('ถนนพระรามที่ 4').has(30)).toBe(true);
    expect([...widthsOf('ถนนดวงพิทักษ์')]).toEqual([13]);
    expect([...widthsOf('ถนนเกษมราษฎร์')]).toEqual([38.1]);
    expect([...widthsOf('ซอยสุขุมวิท 22')]).toEqual([11]);
    expect([...widthsOf('ซอยสุขุมวิท 26')]).toEqual([11.4]);
  });
  it('no join beyond 30 m mean distance; every width carries its source', () => {
    for (const f of R.features.filter((x: any) => x.properties.rowWidth != null)) {
      expect(f.properties.joinMeanDist).toBeLessThanOrEqual(30);
      expect(f.properties.rowSource).toMatch(/BMA/);
    }
  });
  it('roads without BMA evidence keep width null (never invented)', () => {
    const unnamed = R.features.filter((f: any) => !f.properties.name);
    expect(unnamed.length).toBeGreaterThan(0);
    for (const f of unnamed) expect(f.properties.rowWidth).toBeNull();
  });
});

describe('T5 coverage and stations for all four demo sites', () => {
  it('each site has more than 5 surrounding buildings within ≈ 200 m (coverage check)', () => {
    // centroid-in-box proxy: at least some buildings near every site
    for (const s of sites) {
      const ring: LonLat[] = s.geometry.coordinates[0];
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      const near = B.features.filter((f: any) => { const [x, y] = f.geometry.coordinates[0][0]; return Math.abs(x - cx) < 0.002 && Math.abs(y - cy) < 0.002; });
      expect(near.length, `site ${s.properties.siteId}`).toBeGreaterThan(5);
    }
  });
  it('station proxy distances from the context layer: M 104 m, S2 21 m, A 742 m, B 61 m', () => {
    const roads = R.features.filter((f: any) => f.properties.rowWidth != null).map((f: any) => ({ ...f, properties: { kind: 'bma-road', name: f.properties.name, rowWidth: f.properties.rowWidth } }));
    const stations = RAIL.features.filter((f: any) => f.properties.kind === 'station').map((f: any) => ({ ...f, properties: { ...f.properties, kind: 'station' } }));
    const ctx = prepareContext(roads as RoadFeature[], stations as StationFeature[]);
    const d = Object.fromEntries(sites.map((s: any) => [s.properties.siteId, analyseSite(s.geometry.coordinates[0], ctx).stations[0].distance]));
    expect(d.M).toBeCloseTo(104, -1);
    expect(d.S2).toBeCloseTo(21, -1);
    expect(d.A).toBeCloseTo(742, -1);
    expect(d.B).toBeCloseTo(61, -1);
  });
  it('MRT Blue Line present and marked as tunnel (no surface obstruction)', () => {
    const lines = RAIL.features.filter((f: any) => f.properties.kind === 'line' && f.properties.railway === 'subway');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((f: any) => f.properties.tunnel)).toBe(true);
  });
});
