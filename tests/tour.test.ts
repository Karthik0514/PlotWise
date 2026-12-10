import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { HELP, SECTIONS, STEPS } from '../src/app/tour-steps';

const html = readFileSync('app.html', 'utf8');
const main = readFileSync('src/app/main.ts', 'utf8');
const ui = html + main + readFileSync('src/app/report.ts', 'utf8');
const words = (s = '') => s.split(/\s+/).filter(Boolean).length;

describe('guided tour content', () => {
  it('has unique steps, grouped in section order, with every section covered', () => {
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(STEPS.length);
    const order = STEPS.map((s) => SECTIONS.findIndex((x) => x.id === s.section));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(SECTIONS.length);
  });

  it('points only at controls that exist in the interface', () => {
    const external = /^maplibregl-/; // drawn by the map library
    for (const s of STEPS) {
      const selectors = [...s.target, ...(s.also ?? []), s.open ?? '', s.action ? ('click' in s.action ? s.action.click : s.action.set[0]) : ''];
      for (const sel of selectors) {
        for (const [, id] of sel.matchAll(/#([\w-]+)/g)) expect(ui, `${s.id}: #${id}`).toContain(`id="${id}"`);
        for (const [, c] of sel.matchAll(/\.([a-zA-Z][\w-]*)/g)) if (!external.test(c)) expect(ui, `${s.id}: .${c}`).toMatch(new RegExp(`class="[^"]*\\b${c}\\b`));
        for (const [, a] of sel.matchAll(/\[([\w-]+)=/g)) expect(ui, `${s.id}: [${a}]`).toContain(`${a}="`);
      }
    }
  });

  it('keeps every step short and says what and why', () => {
    for (const s of STEPS) {
      expect(words(s.title), s.id).toBeLessThanOrEqual(8);
      expect(words(s.what), s.id).toBeGreaterThan(5);
      expect(words(s.why), s.id).toBeGreaterThan(5);
      expect(words([s.what, s.why, s.effect, s.example, s.tryIt].join(' ')), s.id).toBeLessThanOrEqual(90);
    }
  });

  it('every "?" button has an explanation and every explanation has a button', () => {
    const used = new Set([...html.matchAll(/data-help="(\w+)"/g), ...main.matchAll(/helpBtn\('(\w+)'\)/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual(Object.keys(HELP).sort());
  });

  it('does not claim approval or legal certainty', () => {
    const all = JSON.stringify([STEPS, HELP, SECTIONS]);
    expect(all).not.toMatch(/guarantee|legally approved|will be approved|fully compliant/i);
  });
});
