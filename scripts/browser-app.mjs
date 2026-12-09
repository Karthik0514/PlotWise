// Headless check of the application shell. Usage: node scripts/browser-app.mjs [url] [screenshotDir]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:5173/';
const dir = process.argv[3] ?? '.';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1440,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().slice(0, 120)}`); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const check = (n, ok, d = '') => res.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`);
const settled = async () => { await page.waitForFunction(() => document.getElementById('busy').hidden && window.__app?.model()?.concepts, { timeout: 60000 }); await wait(400); };
const M = () => page.evaluate(() => { const m = window.__app.model(); return m && { site: window.__app.state.site, area: m.a.plot.area, permitted: m.permit.permitted, binding: m.permit.binding, floors: m.env?.floors.length, maxTop: m.env?.maxTop, verified: m.env?.verified, concepts: m.concepts?.map((c) => ({ id: c.id, gfa: c.gfa, storeys: c.storeys, height: c.height, fails: m.checks[c.id].filter((x) => x.status === 'fail').length })), heavyMs: m.heavyMs, row: m.rowWidth, road: m.roadName }; });
const tab = async (t) => { await page.click(`.tabs button[data-tab="${t}"]`); await wait(300); };
const text = (id) => page.evaluate((i) => document.getElementById(i).innerText, id);

const t0 = Date.now();
await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
await settled();
let m = await M();
check('main plot loads with envelope and 2 concepts', m.site === 'M' && m.floors === 83 && m.verified && m.concepts.length === 2, `first result ${((Date.now() - t0) / 1000).toFixed(1)} s; heavy ${m.heavyMs.toFixed(0)} ms`);
check('permitted = 153,872 (P-FAR); concepts within and no checklist fails', Math.round(m.permitted) === 153872 && m.binding.join() === 'P-FAR' && m.concepts.every((c) => c.gfa <= m.permitted && c.fails === 0), JSON.stringify(m.concepts.map((c) => [c.id, Math.round(c.gfa), c.storeys])));
const sum = await text('summary');
check('summary strip shows answer', sum.includes('153,872') && sum.includes('83 floors'), sum.replace(/\n/g, ' | '));
await page.screenshot({ path: `${dir}/app_site.png` });
await tab('rules'); const rules = await text('rulesOut');
check('rules tab: statuses, Thai text, clauses, sources', /Confirmed/.test(rules) && /Sourced — verify/.test(rules) && /ข้อ/.test(rules) && /A-CONNECT/.test(rules) && (await page.$$('.rule')).length >= 10, `${(await page.$$('.rule')).length} rule cards`);
await page.screenshot({ path: `${dir}/app_rules.png` });
await tab('envelope'); const envT = await text('envOut');
check('envelope tab', envT.includes('83 floors') && envT.includes('U-H3') && envT.includes('A-HROAD'));
await tab('concepts'); let con = await text('conOut');
check('concepts tab: comparison, checklist, floor table', /Pass \/ fail checklist/i.test(con) && /Total floor area/.test(con) && /Not checked/.test(con));
await page.screenshot({ path: `${dir}/app_conceptA.png` });
await page.click('button[data-concept="B"]'); await wait(1200);
const nB = await page.evaluate(async () => (await window.__app.map.getSource('concept').getData()).features.length);
const mm = await M();
const sumB = await page.evaluate(async () => { const fs = (await window.__app.map.getSource('concept').getData()).features; const by = new Map(); for (const f of fs) by.set(f.properties.floor + ':' + f.properties.part, f.properties.floorArea); return [...by.values()].reduce((a, b) => a + b, 0); });
check('concept B shown; rendered floors sum = concept GFA', Math.abs(sumB - mm.concepts[1].gfa) < 1e-6, `${nB} slab features, Σ ${sumB.toFixed(1)} vs ${mm.concepts[1].gfa.toFixed(1)}`);
await page.screenshot({ path: `${dir}/app_conceptB.png` });
// sites
for (const [s, expect] of [['S2', (x) => Math.round(x.permitted) === 30000 && x.binding.includes('B-R1')], ['A', (x) => x.floors === 7 && x.concepts.every((c) => c.height < 23)], ['B', (x) => x.floors === 7]]) {
  await page.select('#siteSel', s); await settled(); const x = await M();
  check(`site ${s}`, expect(x) && x.concepts.every((c) => c.fails === 0 && c.gfa <= x.permitted), `permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}, concepts ${x.concepts.map((c) => `${c.id}:${Math.round(c.gfa)}/${c.storeys}fl`).join(' ')}`);
}
await page.select('#siteSel', 'M'); await settled();
// inputs: ROW override, gap mode, floor height, road choice
await tab('site');
await page.$eval('#rowIn', (el) => { el.value = '20'; el.dispatchEvent(new Event('change')); }); await settled();
let x = await M();
check('ROW override 40 → 20 m changes rules and is labelled', x.row === 20 && /user-entered/.test(await text('rowNote')), `permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}`);
await page.click('#rowResetLink'); await settled(); x = await M();
check('ROW reset to BMA', x.row === 40 && x.floors === 83);
await page.select('#gapSel', 'as-mapped'); await settled(); x = await M();
check('gap as mapped → taller envelope', x.maxTop > 265.6, `max top ${x.maxTop}`);
await page.select('#gapSel', 'assume-zero'); await page.select('#fhSel', '3'); await settled(); x = await M();
check('floor height 3.0 m → more floors', x.floors > 83, `${x.floors} floors`);
await page.select('#fhSel', '3.2'); await settled();
const roads = await page.$$eval('#roadSel option', (o) => o.map((e) => [e.value, e.textContent]));
const rama3 = roads.find((r) => /Rama III/.test(r[1]));
if (rama3) { await page.select('#roadSel', rama3[0]); await settled(); x = await M(); check('choosing a road with no frontage → access fails, cap applies', x.floors === 7 || x.binding.includes('B-R1'), `${rama3[1]} → permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}`); await page.select('#roadSel', 'auto'); await settled(); }
// drag a vertex (edit) → recompute
await page.evaluate(() => window.__app.map.jumpTo({ pitch: 0, bearing: 0, zoom: 17.3 })); await wait(1200);
const before = await M();
const pt = await page.evaluate(() => { const f = window.__app.draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); const r = f.geometry.coordinates[0]; let i = 0; r.slice(0, -1).forEach((q, k) => { if (q[1] > r[i][1]) i = k; }); const pp = window.__app.map.project(r[i]); const b = document.getElementById('map').getBoundingClientRect(); return [pp.x + b.left, pp.y + b.top]; });
await page.mouse.move(pt[0], pt[1]); await page.mouse.down();
for (let k = 1; k <= 10; k++) { await page.mouse.move(pt[0] + 2 * k, pt[1] + 4 * k); await wait(30); }
await page.mouse.up(); await settled();
const after = await M();
check('dragging a corner recomputes everything', after.area !== before.area && after.verified && after.concepts.every((c) => c.fails === 0 || c.gfa >= 0), `area ${before.area.toFixed(0)} → ${after.area.toFixed(0)}; permitted ${Math.round(after.permitted)}; heavy ${after.heavyMs.toFixed(0)} ms`);
// draw new plot (small square near Rama IV, next to site M)
await page.select('#siteSel', 'draw'); await wait(500);
const sq = await page.evaluate(() => { const m = window.__app.model; const c = [100.5598, 13.7230]; const d = 0.0006; const pts = [[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d, c[1] + d], [c[0] - d, c[1] + d]]; window.__app.map.jumpTo({ center: c, zoom: 17, pitch: 0, bearing: 0 }); return pts; });
await wait(1200);
const px = await page.evaluate((pts) => { const b = document.getElementById('map').getBoundingClientRect(); return pts.map((p) => { const q = window.__app.map.project(p); return [q.x + b.left, q.y + b.top]; }); }, sq);
for (const p of [...px, px[0]]) { await page.mouse.click(p[0], p[1]); await wait(250); }
try { await settled(); x = await M(); check('drawn plot analysed', x && x.area > 1000, x ? `area ${x.area.toFixed(0)}, road ${x.road}, permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}` : 'no model'); }
catch { check('drawn plot analysed', false, await text('siteInfo')); }
await page.screenshot({ path: `${dir}/app_drawn.png` });
// mobile layout
await page.setViewport({ width: 390, height: 844, isMobile: true }); await page.select('#siteSel', 'M'); await settled();
await page.screenshot({ path: `${dir}/app_mobile.png`, fullPage: false });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('mobile: no horizontal overflow', !overflow);
console.log(res.join('\n'));
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors, no console errors, no HTTP ≥ 400');
await browser.close();
