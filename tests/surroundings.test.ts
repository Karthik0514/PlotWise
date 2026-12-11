// Which existing buildings give way to the plot in the 3D surroundings.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { prepareBuildings, replacedBuildings, ExistingBuilding } from '../src/app/surroundings';
import { ringToUtm } from '../src/engine/geo';
import { Ring } from '../src/engine/geom';

const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const sites = read('data/sites.geojson'), raw = read('data/context/buildings.geojson').features;
const all = prepareBuildings(raw);
const box = (id: string, x0: number, y0: number, x1: number, y1: number): ExistingBuilding => ({ id, ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], centre: [(x0 + x1) / 2, (y0 + y1) / 2], box: [x0, y0, x1, y1] });
const plot: Ring = [[0, 0], [60, 0], [60, 60], [0, 60]];
const buildable = [[[[6, 6], [54, 6], [54, 54], [6, 54]]]] as any;

describe('existing buildings on the plot', () => {
  it('leaves out buildings on the plot or reaching into the buildable area, and keeps the neighbours', () => {
    const b = [box('on', 20, 20, 30, 30), box('reaches-in', 50, 10, 90, 30), box('covers', -50, -50, 120, 130), box('brushes', 57, 10, 90, 30), box('next-door', 61, 0, 80, 20), box('far', 500, 500, 520, 520)];
    expect(replacedBuildings(b, plot, buildable)).toEqual(['on', 'reaches-in', 'covers']);
  });
  it('a plot with no buildable area only drops what stands on it', () => {
    expect(replacedBuildings([box('on', 20, 20, 30, 30), box('reaches-in', 50, 10, 90, 30)], plot, [])).toEqual(['on']);
  });
  it('main example: includes the three buildings mapped on it, and nearly all surroundings stay', () => {
    const f = sites.features.find((x: any) => x.properties.siteId === 'M');
    const out = replacedBuildings(all, ringToUtm(f.geometry.coordinates[0]).slice(0, -1), []);
    for (const x of raw.filter((r: any) => r.properties.onMainPlot)) expect(out).toContain(x.properties.osm);
    expect(all.length - out.length).toBeGreaterThan(800);
  });
});
