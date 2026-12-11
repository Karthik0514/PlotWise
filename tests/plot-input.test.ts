import { describe, it, expect } from 'vitest';
import { outlineProblem, parseBoundary } from '../src/app/plot-input';
import type { LonLat } from '../src/engine/geo';

const area = { west: 100.54, south: 13.71, east: 100.58, north: 13.74 };
const open: LonLat[] = [[100.56, 13.72], [100.5606, 13.72], [100.5606, 13.7207], [100.56, 13.7207]];
const ring = [...open, open[0]];
const poly = (r: unknown) => JSON.stringify({ type: 'Polygon', coordinates: [r] });
const fail = (text: string) => { const x = parseBoundary(text, area); expect(x.ok).toBe(false); return x.ok ? '' : x.error; };
const good = (text: string) => { const x = parseBoundary(text, area); expect(x).toMatchObject({ ok: true }); return x as Extract<typeof x, { ok: true }>; };

describe('outlineProblem', () => {
  it('accepts a normal plot and names a crossing or tiny one', () => {
    expect(outlineProblem(ring)).toBeNull();
    expect(outlineProblem([open[0], open[2], open[1], open[3], open[0]])).toMatch(/crosses itself/);
    expect(outlineProblem([[100.56, 13.72], [100.56001, 13.72], [100.56001, 13.72001], [100.56, 13.72]])).toBeTruthy();
  });
});

describe('parseBoundary', () => {
  it('reads a bare polygon, a feature and a collection, with the corners unchanged', () => {
    const geometry = { type: 'Polygon', coordinates: [ring] }, f = { type: 'Feature', properties: {}, geometry };
    for (const g of [geometry, f, { type: 'FeatureCollection', features: [f] }]) expect(good(JSON.stringify(g)).ring).toEqual(ring);
  });
  it('closes an open ring and ignores a height value', () => {
    const x = good(poly(open.map((c) => [...c, 12])));
    expect(x.ring).toEqual(ring);
  });
  it('explains each kind of unusable file', () => {
    expect(fail('hello')).toMatch(/not valid GeoJSON/);
    expect(fail('<kml/>')).toMatch(/KML/);
    expect(fail('{"type":"LineString","coordinates":[[100.56,13.72],[100.57,13.72]]}')).toMatch(/no polygon/);
    expect(fail(poly(ring.map(([x, y]) => [y, x])))).toMatch(/wrong order/);
    expect(fail(poly([[668000, 1517000], [668100, 1517000], [668100, 1517100], [668000, 1517000]]))).toMatch(/projection/);
    expect(fail(poly([[0, 51], [0.001, 51], [0.001, 51.001], [0, 51]]))).toMatch(/km from the area/);
    expect(fail(poly([open[0], open[2], open[1], open[3], open[0]]))).toMatch(/crosses itself/);
  });
  it('never throws on malformed input', () => {
    for (const t of ['', 'null', '[]', '{}', '{"type":"Polygon"}', '{"type":"Polygon","coordinates":[[]]}', '{"type":"Polygon","coordinates":[[["a","b"],[null,1],[1],[2,3]]]}', '{"type":"FeatureCollection","features":[null]}', '{"type":"Feature","geometry":null}']) fail(t);
  });
});
