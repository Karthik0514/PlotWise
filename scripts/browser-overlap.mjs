// Headless check of the road-overlap warning. Usage: node scripts/browser-overlap.mjs [baseUrl] [screenshotDir]
import puppeteer from 'puppeteer-core';
const base = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const dir = process.argv[3] ?? '.';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1440,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.evaluateOnNewDocument(() => localStorage.setItem('plotwise.tour.v1', '{"status":"done"}'));
const errors = [], res = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (n, ok, d = '') => res.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`);
const settled = async () => { await page.waitForFunction(() => document.getElementById('busy').hidden && window.__app?.model()?.concepts, { timeout: 60000 }); await wait(500); };
const S = () => page.evaluate(async () => {
  const a = window.__app, m = a.model(), $ = (i) => document.getElementById(i), n = async (s) => (await a.map.getSource(s).getData()).features.length;
  return { warn: !$('rowWarn').hidden, warnText: $('rowWarn').innerText, legend: !$('lgOverlap').hidden, red: await n('overlap'), used: m?.a.plot.area, drawn: m?.drawn.area, over: m?.overlap?.area ?? null, permitted: m?.permit.permitted, frontage: m?.frontageLength, floors: m?.env?.floors.length, verified: m?.env?.verified,
    ring: JSON.stringify(a.draw.getSnapshot().find((f) => f.geometry.type === 'Polygon')?.geometry.coordinates[0]), kpi: $('summary').innerText, note: $('roadNote').innerText, info: $('siteInfo').innerText,
    pass: m?.checks ? Object.values(m.checks).flat().filter((x) => x.status === 'pass').length : 0, fail: m?.checks ? Object.values(m.checks).flat().filter((x) => x.status === 'fail').length : 0 };
});
const WARNING = 'Your drawn plot overlaps the mapped road right-of-way. Public road land may have been included in the plot. Verify the legal property boundary before relying on this result.';

await page.goto(`${base}app.html`, { waitUntil: 'networkidle2', timeout: 90000 });
await settled();
const ok = await S();
check('valid plot: no warning, no red area, figures as before', !ok.warn && !ok.legend && ok.red === 0 && Math.round(ok.permitted) === 153872 && ok.floors === 83 && !/Provisional/.test(ok.kpi));

// drag a front corner into the road with the mouse, as a user would
await page.evaluate(() => { const a = window.__app; a.set3d(false); }); await wait(1200);
const grab = await page.evaluate(() => {
  const a = window.__app, m = a.model(), r = m.a.plot.utmRing, i = m.frontEdge, j = (i + 1) % r.length, b = document.getElementById('map').getBoundingClientRect();
  const snap = a.draw.getSnapshot().find((f) => f.geometry.type === 'Polygon').geometry.coordinates[0].slice(0, -1);
  const e = m.a.plot.edges[i]; const px = (ll) => { const p = a.map.project(ll); return [p.x + b.left, p.y + b.top]; };
  const P = px(e.from), Q = px(e.to), L = Math.hypot(Q[0] - P[0], Q[1] - P[1]), mpp = e.length / L;
  return { from: P, out: [-(Q[1] - P[1]) / L, (Q[0] - P[0]) / L], mpp, n: snap.length };
});
const orig = await page.evaluate(() => { const a = window.__app, m = a.model(), e = m.a.plot.edges[m.frontEdge], r = a.draw.getSnapshot().find((f) => f.geometry.type === 'Polygon').geometry.coordinates[0]; return { i: r.findIndex((p) => Math.abs(p[0] - e.from[0]) < 1e-9 && Math.abs(p[1] - e.from[1]) < 1e-9), ll: e.from }; });
const drag = async (from, to) => {
  await page.mouse.move(...from); await page.mouse.down();
  await page.evaluate(() => { window.__t = []; let l = performance.now(); const f = () => { const n = performance.now(); window.__t.push(n - l); l = n; window.__r = requestAnimationFrame(f); }; window.__r = requestAnimationFrame(f); });
  let live = false;
  for (let k = 1; k <= 20; k++) { await page.mouse.move(from[0] + ((to[0] - from[0]) * k) / 20, from[1] + ((to[1] - from[1]) * k) / 20); await wait(25); live ||= await page.evaluate(() => !document.getElementById('rowWarn').hidden); }
  await page.mouse.up();
  const t = await page.evaluate(() => { cancelAnimationFrame(window.__r); return window.__t.sort((a, b) => a - b); });
  await settled();
  return { live, median: t[t.length >> 1], p95: t[Math.floor(t.length * 0.95)] };
};
const to = [grab.from[0] + (grab.out[0] * 18) / grab.mpp, grab.from[1] + (grab.out[1] * 18) / grab.mpp];
const d1 = await drag(grab.from, to);
const bad = await S();
check('dragging a corner 18 m into the road shows the warning while dragging', bad.warn && d1.live, `frames: median ${d1.median.toFixed(0)} ms, 95th ${d1.p95.toFixed(0)} ms (software rendering)`);
check('exact warning text, approximate area, "not surveyed" explanation', bad.warnText.includes(WARNING) && /About [\d,]+ m² of the outline/.test(bad.warnText) && /surveyed legal boundary/.test(bad.warnText) && /provisional/.test(bad.warnText), `${bad.over?.toFixed(0)} m²`);
const order = await page.evaluate(() => window.__app.map.getStyle().layers.map((l) => l.id));
check('overlap drawn in red above the 3D volumes, and named in the legend', bad.red >= 2 && bad.legend && order.indexOf('overlap-fill') > Math.max(order.indexOf('envelope-3d'), order.indexOf('concept-3d')));
check('road land is not counted: used + overlap = drawn', bad.over > 300 && Math.abs(bad.used + bad.over - bad.drawn) < 1, `${bad.drawn?.toFixed(0)} drawn − ${bad.over?.toFixed(0)} road = ${bad.used?.toFixed(0)} used; permitted ${Math.round(bad.permitted)}`);
check('frontage comes from the road edge; note says overlap, not gap', bad.frontage > 60 && /Overlaps the road/.test(bad.note) && !/does not reach/.test(bad.note), `${bad.frontage?.toFixed(1)} m`);
check('results marked provisional; no checklist item is a plain pass; envelope verified', /Provisional/.test(bad.kpi) && /overlaps road/.test(bad.kpi) && bad.pass === 0 && bad.fail === 0 && bad.verified);
await page.screenshot({ path: `${dir}/ov_site.png` });
await page.evaluate(() => { window.__app.set3d(true); }); await wait(1500); await page.screenshot({ path: `${dir}/ov_site3d.png` });
await page.evaluate(() => { window.__app.set3d(false); }); await wait(1500);

await page.click('#rowWarn .help'); await wait(250);
const pop = await page.evaluate(() => !document.getElementById('termPop').hidden && document.getElementById('termPop').innerText);
check('"?" explains the overlap in plain words', /strip of land set aside for a public road/.test(pop || '') && /Touching the road edge is fine/.test(pop || ''));
await page.screenshot({ path: `${dir}/ov_help.png` });
await page.keyboard.press('Escape');
for (const t of ['rules', 'envelope', 'concepts']) {
  await page.click(`[data-tab="${t}"]`); await wait(300);
  check(`${t}: warning still visible at the top, in short form`, await page.evaluate(() => { const e = document.getElementById('rowWarn'), r = e.getBoundingClientRect(); return r.height > 0 && r.height < 190 && e.classList.contains('compact'); }));
}
await page.click('[data-tab="limits"]'); await wait(200);
check('caveats list the overlap as unresolved', /U-ROWOVERLAP/.test(await page.$eval('#limOut', (e) => e.textContent)));
await page.click('#bReport'); await wait(600);
const rep = await page.$eval('#report', (e) => e.innerText);
check('report carries the warning, the areas and the open item', rep.includes(WARNING) && /Inside the mapped road/i.test(rep) && /U-ROWOVERLAP/.test(rep));
await page.screenshot({ path: `${dir}/ov_report.png` });
await page.keyboard.press('Escape'); await page.click('[data-tab="site"]'); await wait(200);

const same = await S();
check('the outline itself is never changed by PlotWise', same.ring === bad.ring);
const again = await page.evaluate((to) => { const a = window.__app, b = document.getElementById('map').getBoundingClientRect(), r = a.draw.getSnapshot().find((f) => f.geometry.type === 'Polygon').geometry.coordinates[0]; const px = (ll) => { const p = a.map.project(ll); return [p.x + b.left, p.y + b.top]; }; return { from: px(r[to.i]), to: px(to.ll) }; }, orig);
await drag(again.from, again.to);
const back = await S();
check('dragging back out clears the warning and the red area', !back.warn && back.red === 0 && !/Provisional/.test(back.kpi) && Math.abs(back.permitted - ok.permitted) < 3000, `permitted ${Math.round(back.permitted)}`);

// whole plot inside the road
const inRoad = await page.evaluate(async () => {
  const a = window.__app, f = (await a.map.getSource('row').getData()).features.find((x) => x.properties.width === 40), c = f.geometry.coordinates[0];
  const mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], R = (p) => p.map((v) => Math.round(v * 1e8) / 1e8);
  const ring = [[0.1, 0.3], [0.9, 0.3], [0.9, 0.7], [0.1, 0.7]].map(([u, v]) => R(mid(mid(c[0], c[1], u), mid(c[3], c[2], u), v)));
  const s = a.draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); a.draw.clear();
  a.draw.addFeatures([{ id: s.id, type: 'Feature', properties: { mode: 'polygon' }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }]); a.onEdit(true);
  await new Promise((r) => setTimeout(r, 1500));
  return { model: !!a.model(), warn: !document.getElementById('rowWarn').hidden, t: document.getElementById('rowWarn').innerText, kpi: document.getElementById('summary').innerText };
});
check('plot entirely inside a road: warning, and no figures instead of wrong ones', !inRoad.model && inRoad.warn && /No usable land is left/.test(inRoad.t) && /No figures/.test(inRoad.kpi));

await page.click('.scard[data-site="S2"]'); await settled(); const s2 = await S();
check('Duang Phithak example: about 50 m² in the road, warned, limit unchanged', s2.warn && Math.abs(s2.over - 50) < 5 && Math.round(s2.permitted) === 30000 && s2.fail === 0, `${s2.over?.toFixed(1)} m², frontage ${s2.frontage?.toFixed(1)} m`);
await page.screenshot({ path: `${dir}/ov_s2.png` });
for (const id of ['A', 'B', 'M']) { await page.click(`.scard[data-site="${id}"]`); await settled(); const x = await S(); check(`site ${id}: no warning`, !x.warn && x.red === 0); }

await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await page.waitForSelector('.scard[data-site="S2"]', { timeout: 60000 }); await settled(); await page.click('.scard[data-site="S2"]'); await settled();
check('phone: warning fits, no sideways scroll', await page.evaluate(() => { const r = document.getElementById('rowWarn').getBoundingClientRect(); return r.width > 250 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }));
await page.evaluate(() => document.getElementById('rowWarn').scrollIntoView({ block: 'center' })); await wait(300);
await page.screenshot({ path: `${dir}/ov_phone.png` });
console.log(res.join('\n'));
console.log(`${res.filter((r) => r.startsWith('PASS')).length}/${res.length} passed`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page or console errors');
await browser.close();
