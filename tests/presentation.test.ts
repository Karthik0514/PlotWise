// Tests for the presentation layer: explanations derived from the engine, the axonometric renderer,
// the landing-page hero data and the coverage of the plain-language texts.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { analyseSite, prepareContext } from '../src/engine/site';
import { permittedGfa } from '../src/engine/rules/calc';
import { checklist, ConceptId, CONCEPT_PARAMS } from '../src/engine/concepts';
import { RULES } from '../src/engine/rules/catalog';
import type { PermitInput } from '../src/engine/rules/types';
import { zoneCheck, limitRows, stationWhatIf, frontageWhatIf, dependsOnStation, gapToRoad, arabic } from '../src/app/insights';
import { axoSvg, frontAzimuth } from '../src/app/axo';
import { TRADEOFF, CHECK_EXPLAIN, RULE_PLAIN, RULE_HIGHLIGHT, GLOSSARY } from '../src/app/explain';
import { roadShort, widthText } from '../src/app/labels';
import { buildHero } from '../src/landing/hero-build';

const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const zones = JSON.parse(readFileSync('data/context/zone.geojson', 'utf8'));
const ctx = prepareContext(fc.features.filter((f: any) => f.properties.kind.endsWith('road')), fc.features.filter((f: any) => f.properties.kind === 'station'));
const ring = (id: string) => fc.features.find((f: any) => f.properties.siteId === id).geometry.coordinates[0];
const square = (c: [number, number], d: number) => [[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d, c[1] + d], [c[0] - d, c[1] + d], [c[0] - d, c[1] - d]] as [number, number][];
const input = (over: Partial<PermitInput['road']> = {}, stationDistance: number | null = 100): PermitInput => ({
  siteArea: 7659, buildingType: 'condo',
  road: { name: 'x', rowWidth: 11, frontageLength: 0, connectingRoadWidths: null, distanceToRoad: 9.9, ...over },
  station: { distance: stationDistance, measuredFrom: 'station-proxy' }, stationBoundary: 'inclusive',
});

describe('zoning coverage (does the loaded BMA zoning data confirm the zone?)', () => {
  it('example plots M, S2, A, B lie inside the loaded sub-zone P.3-27', () => {
    for (const id of ['M', 'S2', 'A', 'B']) {
      const z = zoneCheck(ring(id), zones);
      expect(z.status, id).toBe('inside');
      expect(z.subzone).toBe('P.3-27');
      expect(z.subzoneTh).toBe('พ.๓-๒๗');
      expect(z.far).toBe(7);
    }
  });
  it('a plot beyond the data is "outside" — never silently confirmed', () => {
    expect(zoneCheck(square([100.5642, 13.7236], 0.0004), zones).status).toBe('outside');
  });
  it('a plot straddling the data edge is "partial"', () => {
    const z = zoneCheck(square([100.553, 13.7236], 0.0004), zones);
    expect(z.status).toBe('partial');
    expect(z.cornersInside).toBeGreaterThan(0);
    expect(z.cornersInside).toBeLessThan(4);
  });
  it('Thai digits are converted for display', () => expect(arabic('พ.๓-๒๗')).toBe('พ.3-27'));
});

describe('why the permitted figure (the reported case: 7,659 m², FAR ceiling 53,611 m², permitted < 10,000 m²)', () => {
  const p = permittedGfa(input());
  it('the road-access rule B-R1 binds, not the FAR', () => {
    expect(p.theoreticalMax).toBeCloseTo(7 * 7659, 6);
    expect(p.binding).toEqual(['B-R1']);
    expect(p.permitted).toBe(10000);
    expect(p.permittedInclusive).toBe(false);
    expect(p.heightCap).toEqual({ value: 23, inclusive: false, ruleId: 'B-R1' });
  });
  it('limit rows list every limit and mark exactly the binding one', () => {
    const rows = limitRows(p);
    expect(rows.map((r) => r.ruleId)).toEqual(['P-FAR', 'P-USE', 'B-R1']);
    expect(rows.filter((r) => r.binding).map((r) => r.ruleId)).toEqual(['B-R1']);
    expect(rows.find((r) => r.ruleId === 'P-USE')!.maxGfa).toBeNull(); // station waives the tiers
    expect(rows.find((r) => r.ruleId === 'P-USE')!.flagIds).toContain('A-PLATFORM');
  });
  it('what-if frontage: 12 m on this 11 m road lifts the cap to 30,000 — re-running the same engine', () => {
    const w = frontageWhatIf(input(), p)!;
    expect(w.changes).toBe(true);
    expect(w.permitted).toBe(permittedGfa(input({ frontageLength: 12, distanceToRoad: 0 })).permitted);
    expect(w.permitted).toBe(30000);
  });
  it('what-if frontage is not offered when frontage already meets 12 m', () => {
    expect(frontageWhatIf(input({ frontageLength: 40, distanceToRoad: 0 }), permittedGfa(input({ frontageLength: 40, distanceToRoad: 0 })))).toBeNull();
  });
  it('station sensitivity: without the station exception the 5,000 m² condo cap would bind', () => {
    const w = stationWhatIf(input(), p)!;
    expect(w.changes).toBe(true);
    expect(w.permitted).toBe(5000);
    expect(w.binding).toEqual(['P-USE']);
    expect(dependsOnStation(input(), p)).toBe(true);
  });
  it('station sensitivity reports "no change" when the station does not matter (main plot, FAR binds)', () => {
    const big = input({ rowWidth: 40, frontageLength: 90, distanceToRoad: 0 });
    const pb = permittedGfa({ ...big, siteArea: 21982 });
    const w = stationWhatIf({ ...big, siteArea: 21982 }, pb)!;
    expect(w.changes).toBe(false);
    expect(dependsOnStation({ ...big, siteArea: 21982 }, pb)).toBe(false);
  });
  it('the engine result itself is unchanged by the explanations (no legal input is modified)', () => {
    const i = input();
    const copy = JSON.parse(JSON.stringify(i));
    stationWhatIf(i, p); frontageWhatIf(i, p);
    expect(i).toEqual(copy);
  });
});

describe('frontage gap geometry', () => {
  it('matches the frontage module gap for site B (12.7 m from Ratchadaphisek)', () => {
    const a = analyseSite(ring('B'), ctx);
    const n = a.frontage.nearest[0];
    const road = ctx.bma.find((r) => r.id === n.roadId)!;
    const g = gapToRoad(a.plot.utmRing, road.lines, n.rowWidth!)!;
    expect(g.gap).toBeCloseTo(n.gap!, 6);
    expect(Math.hypot(g.plot[0] - g.edge[0], g.plot[1] - g.edge[1])).toBeCloseTo(g.gap, 6);
  });
});

describe('axonometric renderer', () => {
  const box = (b: number, t: number) => ({ base: b, top: t, polygons: [[[[0, 0], [10, 0], [10, 10], [0, 10]]]] });
  it('draws a top face and only the walls facing the viewer', () => {
    const svg = axoSvg([box(0, 3)], { width: 100, height: 100, azimuth: -Math.PI / 4 });
    const body = svg.split('<g class="axo-body">')[1];
    expect((body.match(/<path/g) ?? []).length).toBe(3); // 2 visible walls + top
  });
  it('draws exactly the polygons it is given (vertex count preserved)', () => {
    const svg = axoSvg([box(0, 3)], { width: 100, height: 100, azimuth: 0.3 });
    const top = svg.split('<g class="axo-body">')[1].match(/<path d="([^"]+)"/g)!.pop()!;
    expect((top.match(/[ML]/g) ?? []).length).toBe(4);
  });
  it('stacks floors bottom-up and fits the view box', () => {
    const svg = axoSvg([box(0, 3), box(3, 6), box(6, 9)], { width: 200, height: 300, azimuth: 1 });
    const nums = [...svg.matchAll(/d="([^"]+)"/g)].flatMap((m) => m[1].match(/-?\d+(\.\d+)?/g)!.map(Number));
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(300);
  });
  it('front azimuth faces the outward normal of a CCW front edge', () => {
    // edge along +x on a CCW ring: outward normal is −y (south); turn 0 → azimuth −π/2
    expect(frontAzimuth([1, 0], true, 0)).toBeCloseTo(-Math.PI / 2, 9);
  });
});

describe('landing hero data is real engine output', () => {
  it('committed hero.json equals a fresh build from the engine', () => {
    const committed = JSON.parse(readFileSync('src/landing/hero.json', 'utf8'));
    const fresh = JSON.parse(JSON.stringify(buildHero(fc)));
    expect(committed.figures).toEqual(fresh.figures);
    expect(committed.concepts.map((c: any) => c.floors.length)).toEqual(fresh.concepts.map((c: any) => c.floors.length));
    expect(committed.envelope.length).toBe(fresh.envelope.length);
  });
  it('hero figures match the app results for the main plot', () => {
    const h = JSON.parse(readFileSync('src/landing/hero.json', 'utf8'));
    expect(h.figures.permitted).toBe(153872);
    expect(h.figures.floors).toBe(83);
    expect(h.figures.concepts.map((c: any) => c.gfa)).toEqual([113559, 141608]);
  });
});

describe('every rule and checklist item has a plain-language explanation', () => {
  it('rules shown in the app', () => {
    for (const id of ['P-FAR', 'P-USE', 'B-R1', 'P-ROAD36', 'P-STN37', 'P-OSR', 'B-OS', 'B-OS55', 'B-S1', 'B-S2', 'B-H1']) {
      expect(RULES[id], id).toBeTruthy();
      expect(RULE_PLAIN[id], id).toBeTruthy();
    }
    for (const id of Object.keys(RULE_HIGHLIGHT)) expect(RULES[id], id).toBeTruthy();
  });
  it('checklist items (both concepts, incl. parking and permeability) — unchecked/assumed items say what to verify', () => {
    const fake = { id: 'B' as ConceptId, name: '', description: '', floors: [], gfa: 1, coverage: 0, height: 0, storeys: 0, notes: [] };
    const items = (['B', 'D', 'F'] as const).flatMap((id) => checklist({ ...fake, id }, {
      plot: [[0, 0], [100, 0], [100, 100], [0, 100]], setbacks: [6, 6, 6, 6], envelope: { farEdges: [] } as any, siteArea: 10000,
      permitted: 10, permittedInclusive: true, permittedBinding: ['P-FAR'],
      requiredOpenSpace: () => ({ required: 1, binding: 'B-OS', permeableMin: 1 }) as any, heightCap: null,
      access: { status: 'pass', detail: '' }, use: { status: 'assumed', detail: '' },
    }));
    for (const id of ['sep', 'court', 'towers']) expect(items.map((x) => x.id)).toContain(id);
    for (const id of 'ABCDEF') { expect(TRADEOFF[id].good.length).toBeGreaterThan(30); expect(TRADEOFF[id].cost.length).toBeGreaterThan(30); }
    for (const it of items) {
      expect(CHECK_EXPLAIN[it.id], it.id).toBeTruthy();
      if (it.status === 'unverified' || it.status === 'assumed') expect(CHECK_EXPLAIN[it.id].verify ?? CHECK_EXPLAIN[it.id].why, it.id).toBeTruthy();
    }
    expect(CHECK_EXPLAIN.park.verify).toMatch(/parking/i);
    expect(CHECK_EXPLAIN.perm.verify).toMatch(/permeable/i);
    expect(CONCEPT_PARAMS.slabGap).toBe(12);
  });
  it('glossary covers FAR, setbacks, frontage, open space and height', () => {
    for (const k of ['far', 'setback', 'frontage', 'openspace', 'height']) expect(GLOSSARY[k]?.text.length).toBeGreaterThan(40);
  });
});

describe('road names', () => {
  it('a soi keeps its number and is never shown as the main road', () => {
    expect(roadShort('ซอยสุขุมวิท 22 (ซอยสายน้ำทิพย์)')).toBe('Soi Sukhumvit 22');
    expect(roadShort('ถนนรัชดาภิเษก')).toBe('Ratchadaphisek');
    expect(roadShort('ซอยปลูกจิต')).toBe('ซอยปลูกจิต');
  });
});

describe('road widths on screen and in the report', () => {
  it('every width in the data shows at most 2 decimals and stays within 5 mm of the stored value', () => {
    const widths = fc.features.map((f: any) => f.properties.rowWidth).filter((w: any) => w != null) as number[];
    expect(widths.length).toBeGreaterThan(0);
    for (const w of widths) { expect(widthText(w)).toMatch(/^\d+(\.\d{1,2})?$/); expect(Math.abs(Number(widthText(w)) - w)).toBeLessThanOrEqual(0.005 + 1e-9); }
    expect(widthText(40.800000000000004)).toBe('40.8');
    expect(widthText(31.25)).toBe('31.25');
    expect(widthText(13)).toBe('13');
  });
});
