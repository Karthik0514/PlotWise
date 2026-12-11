// Headless check of PlotWise (landing + workspace). Usage: node scripts/browser-app.mjs [baseUrl] [screenshotDir]
//   baseUrl defaults to http://localhost:5173/ (dev). For the production build: http://localhost:4173/<repo>/
import puppeteer from 'puppeteer-core';
const base = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const dir = process.argv[3] ?? '.';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1440,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
// returning visitor: the first-visit tour has its own check (scripts/browser-tour.mjs)
await page.evaluateOnNewDocument(() => localStorage.setItem('plotwise.tour.v1', '{"status":"done"}'));
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().slice(0, 120)}`); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const check = (n, ok, d = '') => res.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`);
const settled = async () => { await page.waitForFunction(() => document.getElementById('busy').hidden && window.__app?.model()?.concepts, { timeout: 60000 }); await wait(400); };
const M = () => page.evaluate(() => { const m = window.__app.model(); return m && { site: window.__app.state.site, area: m.a.plot.area, permitted: m.permit.permitted, binding: m.permit.binding, floors: m.env?.floors.length, maxTop: m.env?.maxTop, verified: m.env?.verified, concepts: m.concepts?.map((c) => ({ id: c.id, gfa: c.gfa, storeys: c.storeys, height: c.height, fails: m.checks[c.id].filter((x) => x.status === 'fail').length })), heavyMs: m.heavyMs, row: m.rowWidth, road: m.roadName, zone: m.zone.status, frontage: m.frontageLength }; });
const tab = async (t) => { await page.click(`[data-tab="${t}"]`); await wait(300); };
// textContent (not innerText): collapsed <details> content is not rendered but is part of the page
const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
const site = async (s) => { await page.click(s === 'draw' ? "#bDraw" : `.scard[data-site="${s}"]`); };
const srcCount = (s) => page.evaluate(async (id) => (await window.__app.map.getSource(id).getData()).features.length, s);

// ---------------------------------------------------------------- landing
await page.goto(base, { waitUntil: 'networkidle2', timeout: 90000 });
const land = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, svg: document.querySelectorAll('#heroDraw svg path').length, cta: [...document.querySelectorAll('a.btn')].filter((a) => /Explore a plot/.test(a.textContent)).map((a) => a.getAttribute('href')), cap: document.getElementById('heroCap').textContent, disclaimer: /not permit approvals|not a permit approval/.test(document.body.textContent) }));
check('landing: headline, real hero drawing, CTA → app, disclaimer', land.h1 === 'Know what your land can become.' && land.svg > 200 && land.cta.length >= 2 && land.cta.every((h) => h === 'app.html') && /113,559/.test(land.cap) && land.disclaimer, `${land.svg} paths; caption "${land.cap.slice(0, 60)}…"`);
await page.click('[data-hero="B"]'); await wait(200);
check('landing: hero toggles to concept B', /141,608/.test(await text('heroCap')));
await page.screenshot({ path: `${dir}/app_landing.png` });
await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 90000 }), page.click('.hero-cta a.btn.accent')]);
check('landing CTA opens the workspace', /app\.html$/.test(new URL(page.url()).pathname));

// ---------------------------------------------------------------- workspace: main plot
const t0 = Date.now();
await settled();
let m = await M();
check('main plot loads with envelope and 6 concepts', m.site === 'M' && m.floors === 83 && m.verified && m.concepts.length === 6, `first result ${((Date.now() - t0) / 1000).toFixed(1)} s after navigation; heavy ${m.heavyMs.toFixed(0)} ms`);
check('permitted = 153,872 (P-FAR); concepts within and no checklist fails', Math.round(m.permitted) === 153872 && m.binding.join() === 'P-FAR' && m.concepts.every((c) => c.gfa <= m.permitted && c.fails === 0), JSON.stringify(m.concepts.map((c) => [c.id, Math.round(c.gfa), c.storeys])));
const sum = await page.evaluate(() => document.getElementById('summary').innerText);
check('KPI band: permitted, limiting rule, envelope, best concept, confidence', /153,872/.test(sum) && /Limited by Zone floor area ratio/.test(sum) && /83 floors/.test(sum) && /assumptions/.test(sum), sum.replace(/\n/g, ' | '));
check('site facts carry provenance chips', /Measured/.test(await text('siteInfo')) && /BMA zoning data/.test(await text('siteInfo')) && /BMA width/.test(await text('siteInfo')));
await page.screenshot({ path: `${dir}/app_site.png` });

await tab('rules'); const rules = await text('rulesOut');
check('rules: answer, limit stack, statuses, Thai text, clauses, sources', /How the figure is reached/.test(rules) && /smallest of these/.test(rules) && /Confirmed/.test(rules) && /Sourced — verify/.test(rules) && /ข้อ/.test(rules) && /A-CONNECT/.test(rules) && (await page.$$('details.rule')).length >= 10, `${(await page.$$('details.rule')).length} rule cards`);
await page.click('details.rule[data-rule="B-S1"] summary'); await wait(300);
const hlN = await srcCount('hl');
const hint = await page.evaluate(() => !document.getElementById('mapHint').hidden && document.getElementById('mapHint').textContent);
check('selecting a rule highlights it on the map', hlN > 0 && /setback/.test(hint || ''), `${hlN} highlight feature(s); "${(hint || '').slice(0, 50)}"`);
await page.click('details.rule[data-rule="P-STN37"] summary'); await wait(300);
check('station rule highlights the 500 m ring', (await srcCount('hl')) === 1 && (await page.evaluate(() => window.__app.state.highlight)) === 'P-STN37');
await page.click('#hlClear'); await wait(200);
check('highlight can be cleared', (await srcCount('hl')) === 0 && (await page.evaluate(() => document.getElementById('mapHint').hidden)));
await page.screenshot({ path: `${dir}/app_rules.png` });

await page.click('#navNext'); await wait(300);
check('step navigation: Next goes Rules → Envelope', (await page.evaluate(() => window.__app.state.tab)) === 'envelope');
const envT = await text('envOut');
check('envelope step: answer, drawing, verification, flags', envT.includes('83 floors') && envT.includes('U-H3') && envT.includes('A-HROAD') && (await page.$$('#envOut svg path')).length > 100);
await tab('concepts'); const con = await text('conOut');
check('concepts: comparison cards with drawings, why-text, checklist, floor table', (await page.$$('.ccard-fig svg')).length === 6 && /How much of the permitted area it uses/.test(con) && /Good for\./.test(con) && /Trade-off\./.test(con) && /Concept A uses \d+ %/.test(con) && (await page.evaluate(() => { const d = document.querySelector('.cmpall'); d.open = true; const n = d.querySelectorAll('tbody tr').length, t = d.innerText; d.open = false; return n === 6 && /\bB uses \d+ %/.test(t); })) && /Checklist/.test(con) && /Total floor area/.test(con) && /Not checked/.test(con));
await page.click('details.ck[data-ck="park"] summary'); await wait(200);
const park = await page.evaluate(() => { const d = document.querySelector('details.ck[data-ck="park"]'); return d.open && d.querySelector('.ck-body').innerText; });
check('checklist item expands with meaning and what to verify (parking)', !!park && /What this means/.test(park) && /To verify/.test(park));
await page.click('details.ck[data-ck="perm"] summary'); await wait(200);
check('permeability item explains why it is not checked', /landscape/.test(await page.evaluate(() => document.querySelector('details.ck[data-ck="perm"] .ck-body').innerText)));
await page.screenshot({ path: `${dir}/app_conceptA.png` });
await page.click('.ccard[data-concept="B"]'); await wait(1200);
const nB = await srcCount('concept');
const mm = await M();
const sumB = await page.evaluate(async () => { const fs = (await window.__app.map.getSource('concept').getData()).features; const by = new Map(); for (const f of fs) by.set(f.properties.floor + ':' + f.properties.part, f.properties.floorArea); return [...by.values()].reduce((a, b) => a + b, 0); });
check('concept B selected; rendered floors sum = concept GFA', Math.abs(sumB - mm.concepts[1].gfa) < 1e-6 && (await page.$eval('.ccard[data-concept="B"]', (e) => e.classList.contains('on'))), `${nB} slab features, Σ ${sumB.toFixed(1)} vs ${mm.concepts[1].gfa.toFixed(1)}`);
await page.screenshot({ path: `${dir}/app_conceptB.png` });

// concepts C to F: the map shows each one, and its figures agree with the card, the map and the floor table
for (const id of ['C', 'D', 'E', 'F']) {
  await page.click(`.ccard[data-concept="${id}"]`); await wait(900);
  const r = await page.evaluate(async (id) => {
    const c = window.__app.model().concepts.find((x) => x.id === id), fs = (await window.__app.map.getSource('concept').getData()).features, by = new Map();
    for (const f of fs) by.set(f.properties.floor, f.properties.floorArea);
    const f = (x) => Math.round(x).toLocaleString('en-US'), g = fs.filter((x) => x.properties.floor === 0 && !x.properties.edge);
    return { gfa: c.gfa, map: [...by.values()].reduce((a, b) => a + b, 0), holes: g.reduce((n, x) => n + x.geometry.coordinates.length - 1, 0), blocks: g.length, parts: new Set(fs.map((x) => x.properties.part)).size,
      card: document.querySelector(`.ccard.on[data-concept="${id}"]`)?.innerText.includes(`${f(c.gfa)} m²`), table: [...document.querySelectorAll('#conOut tfoot td')].some((x) => x.textContent === `${f(c.gfa)} m²`), fails: document.querySelectorAll('#conOut .ck-fail').length, checks: document.querySelectorAll('#conOut .ck').length };
  }, id);
  const form = { C: r.blocks === 1 && r.holes === 0, D: r.blocks === 1 && r.holes === 1, E: r.parts === 3, F: r.blocks >= 2 }[id];
  check(`concept ${id}: form on the map; card, map and floor table agree; checklist shown with no fails`, form && Math.abs(r.map - r.gfa) < 1e-6 && r.card && r.table && r.fails === 0 && r.checks >= 9, JSON.stringify(r));
  await page.screenshot({ path: `${dir}/app_concept${id}.png` });
}
await page.click('.ccard[data-concept="B"]'); await wait(700);

// report
await page.click('#bReport'); await wait(600);
const rep = await page.evaluate(() => ({ open: !document.getElementById('report').hidden, t: document.getElementById('report').textContent, svgs: document.querySelectorAll('#report svg path').length }));
check('report: site, limits, rules, envelope, concepts, assumptions, sources', rep.open && /How the permitted floor area is reached/.test(rep.t) && /Key restrictions/.test(rep.t) && /Assumptions and unresolved/.test(rep.t) && /Data sources/.test(rep.t) && /not a permit determination/.test(rep.t) && rep.svgs > 300, `${rep.svgs} drawing paths`);
await page.screenshot({ path: `${dir}/app_report.png` });
await page.keyboard.press('Escape'); await wait(200);
check('report closes with Escape', await page.evaluate(() => document.getElementById('report').hidden));

// view + layers
await page.click('[data-view="2d"]'); await wait(1200);
check('2D view button flattens the map', (await page.evaluate(() => window.__app.map.getPitch())) < 1);
await page.click('[data-view="3d"]'); await wait(1200);
await page.click('#lyEnv'); await wait(100);
check('layer toggle hides the envelope', (await page.evaluate(() => window.__app.map.getLayoutProperty('envelope-3d', 'visibility'))) === 'none');
await page.click('#lyEnv');

// sites
await tab('site');
for (const [s, expect] of [['S2', (x) => Math.round(x.permitted) === 30000 && x.binding.includes('B-R1')], ['A', (x) => x.floors === 7 && x.concepts.every((c) => c.height < 23)], ['B', (x) => x.floors === 7]]) {
  await site(s); await settled(); const x = await M();
  check(`site ${s}`, expect(x) && x.concepts.every((c) => c.fails === 0 && c.gfa <= x.permitted), `permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}, concepts ${x.concepts.map((c) => `${c.id}:${Math.round(c.gfa)}/${c.storeys}fl`).join(' ')}`);
}
// site B: no frontage → explained, gap drawn, what-if computed, station caveat with sensitivity
const sb = await text('siteInfo');
check('no frontage: explained with gap distance, consequence and what-if; gap line on map', /Why is the road frontage 0 m/.test(sb) && /12\.7 m/.test(sb) && /below 23 m and below 10,000/.test(sb) && /if the plot had 12 m of frontage/.test(sb) && (await srcCount('gap')) === 2);
check('station caveat: station point vs platform edge, with computed sensitivity', /mapped station point/.test(sb) && /platform edge/.test(sb) && /more than 500 m away, the permitted floor area would be ≤ 5,000/.test(sb));
await page.screenshot({ path: `${dir}/app_siteB.png` });
await site('M'); await settled();

// inputs: ROW override, gap mode, floor height, road choice
await page.$eval('#rowIn', (el) => { el.value = '20'; el.dispatchEvent(new Event('change')); }); await settled();
let x = await M();
check('ROW override 40 → 20 m changes rules and is labelled', x.row === 20 && /You entered/.test(await text('rowNote')), `permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}`);
await page.click('#rowResetLink'); await settled(); x = await M();
check('ROW reset to BMA', x.row === 40 && x.floors === 83);
await page.evaluate(() => { document.querySelector('details.adv').open = true; });
await page.select('#gapSel', 'as-mapped'); await settled(); x = await M();
check('gap as mapped → taller envelope', x.maxTop > 265.6, `max top ${x.maxTop}`);
await page.select('#gapSel', 'assume-zero'); await page.select('#fhSel', '3'); await settled(); x = await M();
check('floor height 3.0 m → more floors', x.floors > 83, `${x.floors} floors`);
await page.select('#fhSel', '3.2'); await settled();
const roads = await page.$$eval('#roadSel option', (o) => o.map((e) => [e.value, e.textContent]));
const rama3 = roads.find((r) => /Rama III/.test(r[1]));
if (rama3) { await page.select('#roadSel', rama3[0]); await settled(); x = await M(); check('choosing a road with no frontage → access fails, cap applies', x.floors === 7 || x.binding.includes('B-R1'), `${rama3[1]} → permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}`); await page.select('#roadSel', 'auto'); await settled(); }
// drag a vertex (edit) → recompute, stale volumes dimmed meanwhile
await page.evaluate(() => window.__app.map.jumpTo({ pitch: 0, bearing: 0, zoom: 17.3 })); await wait(1200);
const before = await M();
const pt = await page.evaluate(() => { const f = window.__app.draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); const r = f.geometry.coordinates[0]; let i = 0; r.slice(0, -1).forEach((q, k) => { if (q[1] > r[i][1]) i = k; }); const pp = window.__app.map.project(r[i]); const b = document.getElementById('map').getBoundingClientRect(); return [pp.x + b.left, pp.y + b.top]; });
await page.mouse.move(pt[0], pt[1]); await page.mouse.down();
let staleSeen = false;
for (let k = 1; k <= 10; k++) { await page.mouse.move(pt[0] + 2 * k, pt[1] + 4 * k); await wait(30); if (await page.evaluate(() => document.body.classList.contains('is-stale'))) staleSeen = true; }
await page.mouse.up(); await settled();
const after = await M();
check('dragging a corner recomputes everything; stale results dimmed meanwhile', after.area !== before.area && after.verified && staleSeen, `area ${before.area.toFixed(0)} → ${after.area.toFixed(0)}; permitted ${Math.round(after.permitted)}; heavy ${after.heavyMs.toFixed(0)} ms`);
// draw new plot outside the loaded zoning data, ~10 m from Soi Sukhumvit 22 (the reported case)
await site('draw'); await wait(500);
const empty = await text('siteInfo');
check('draw mode shows an empty state with instructions', /Your figures will appear here/.test(empty) && /Click the first corner/.test(await text('drawBar')));
const sq = await page.evaluate(() => { const c = [100.5642, 13.7236]; const d = 0.0004; const R = (v) => Math.round(v * 1e7) / 1e7; window.__app.map.jumpTo({ center: c, zoom: 16.8, pitch: 0, bearing: 0 }); return [[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d, c[1] + d], [c[0] - d, c[1] + d]].map((p) => p.map(R)); });
await wait(1200);
const px = await page.evaluate((pts) => { const b = document.getElementById('map').getBoundingClientRect(); return pts.map((p) => { const q = window.__app.map.project(p); return [q.x + b.left, q.y + b.top]; }); }, sq);
for (const p of [...px, px[0]]) { await page.mouse.click(p[0], p[1]); await wait(250); }
try {
  await settled(); x = await M();
  const si = await text('siteInfo'); const kp = await page.evaluate(() => document.getElementById('summary').innerText);
  check('drawn plot analysed', x && x.area > 1000, x ? `area ${x.area.toFixed(0)}, road ${x.road}, permitted ${Math.round(x.permitted)} (${x.binding}), floors ${x.floors}` : 'no model');
  check('outside zoning data: P.3 shown as assumed, not confirmed (site + KPI)', x.zone === 'outside' && /Zoning not confirmed for this plot/.test(si) && /P\.3 assumed/.test(si) && /zone unconfirmed/.test(kp));
  check('soi named as a soi, not the main road', /Soi Sukhumvit 22/.test(si), (si.match(/Access road.{0,40}/) || [''])[0]);
} catch { check('drawn plot analysed', false, await text('siteInfo')); }
await page.screenshot({ path: `${dir}/app_drawn.png` });
// mobile layout
// (switching to isMobile reloads the page)
await page.setViewport({ width: 390, height: 844, isMobile: true }); await page.waitForSelector('.scard[data-site="M"]', { timeout: 60000 }); await site('M'); await settled();
await page.screenshot({ path: `${dir}/app_mobile.png`, fullPage: false });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('mobile: no horizontal overflow', !overflow);
await page.goto(base, { waitUntil: 'networkidle2' });
check('mobile landing: no horizontal overflow', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
await page.screenshot({ path: `${dir}/app_landing_mobile.png`, fullPage: false });
console.log(res.join('\n'));
console.log(`${res.filter((r) => r.startsWith('PASS')).length}/${res.length} passed`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors, no console errors, no HTTP ≥ 400');
await browser.close();
