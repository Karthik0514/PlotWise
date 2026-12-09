// Headless T4 check: envelope renders from the computed plates; panel = data; toggles/edits recompute.
// Usage: node scripts/browser-t4.mjs [url] [screenshotDir]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:5173/trials/t1.html';
const dir = process.argv[3] ?? '.';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1400,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().slice(0, 120)}`); });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => !!window.__t1, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 2000));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const check = (n, ok, d) => res.push(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`);
const t4 = () => page.evaluate(() => window.__t4);
const srcSum = () => page.evaluate(async () => { const env = window.__t1.lastEnv(); const src = await window.__t1.map.getSource('envelope').getData(); const feats = src.features ?? []; const floors = new Set(feats.map((f) => f.properties.floor)); return { features: feats.length, floors: floors.size, sumFloorArea: [...floors].reduce((s, k) => s + feats.find((f) => f.properties.floor === k).properties.floorArea, 0), capacity: env.capacity, maxTopFromFeatures: Math.max(...feats.map((f) => f.properties.top)) }; });
const panel = () => page.evaluate(() => document.getElementById('env').innerText);

await page.evaluate(() => window.__t1.toggleEnv(true));
await wait(3500);
let s = await t4(); let d = await srcSum(); let p = await panel();
check('M envelope computed and verified', s.floors === 83 && Math.abs(s.maxTop - 265.6) < 1e-6 && s.verified, `floors ${s.floors}, maxTop ${s.maxTop}, ${s.ms.toFixed(0)} ms, stopped ${s.stoppedBy}`);
check('rendered source = computed plates', d.floors === s.floors && d.features === s.slabFeatures && Math.abs(d.sumFloorArea - d.capacity) < 1e-6 && Math.abs(d.maxTopFromFeatures - s.maxTop) < 1e-9, `features ${d.features}, Σ floorArea ${d.sumFloorArea.toFixed(1)} = capacity ${d.capacity.toFixed(1)}`);
check('panel shows the same numbers', p.includes(Math.round(s.capacity).toLocaleString('en-US')) && p.includes('265.6 m') && p.includes('153,872'), 'capacity, max top, permitted present');
const rendered = await page.evaluate(() => window.__t1.map.queryRenderedFeatures({ layers: ['envelope-3d'] }).length);
check('envelope drawn on screen', rendered > 0, `${rendered} rendered slab fragments`);
for (const [name, cam] of [['t4_angle1', { bearing: -20, pitch: 55, zoom: 16.2 }], ['t4_angle2', { bearing: 120, pitch: 65, zoom: 16.4 }], ['t4_angle3', { bearing: 230, pitch: 40, zoom: 16.0 }]]) {
  await page.evaluate((c) => window.__t1.map.jumpTo(c), cam); await wait(1800);
  await page.screenshot({ path: `${dir}/${name}.png` });
}
// gap toggle
await page.evaluate(() => document.getElementById('gapMapped').click()); await wait(2500);
const sMapped = await t4();
check('gap "as mapped" gives more capacity than conservative default', sMapped.capacity > s.capacity && sMapped.gapMode === 'as-mapped', `capacity ${s.capacity.toFixed(0)} → ${sMapped.capacity.toFixed(0)}, maxTop ${s.maxTop} → ${sMapped.maxTop}`);
await page.evaluate(() => document.getElementById('gapZero').click()); await wait(2500);
const sBack = await t4();
check('gap toggle back restores default', Math.abs(sBack.capacity - s.capacity) < 1e-6, `capacity ${sBack.capacity.toFixed(0)}`);
// site A: height cap
await page.click('#bA'); await wait(3500);
const sA = await t4(); p = await panel();
check('site A: B-R1 cap → 7 floors, 22.4 m', sA.floors === 7 && Math.abs(sA.maxTop - 22.4) < 1e-9 && sA.stoppedBy === 'height-cap' && /A-LOWRISE/.test(p), `floors ${sA.floors}, stopped ${sA.stoppedBy}`);
// back to M and edit: drag the eastern-most vertex inward → envelope recomputes
await page.click('#bM'); await wait(3500);
const s0 = await t4();
await page.evaluate(() => window.__t1.map.jumpTo({ bearing: 0, pitch: 0, zoom: 17.5 })); await wait(1200);
const pt = await page.evaluate(() => { const f = window.__t1.draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); const r = f.geometry.coordinates[0]; let i = 0; r.slice(0, -1).forEach((q, k) => { if (q[0] > r[i][0]) i = k; }); const pp = window.__t1.map.project(r[i]); const b = document.getElementById('map').getBoundingClientRect(); return [pp.x + b.left, pp.y + b.top]; });
await page.mouse.move(pt[0], pt[1]); await page.mouse.down();
for (let k = 1; k <= 10; k++) { await page.mouse.move(pt[0] - 5 * k, pt[1] + 2 * k); await wait(30); }
await page.mouse.up(); await wait(3500);
const s1 = await t4();
check('editing the plot recomputes the envelope', s1.capacity !== s0.capacity && s1.verified, `capacity ${s0.capacity.toFixed(0)} → ${s1.capacity.toFixed(0)}, floors ${s0.floors} → ${s1.floors}, stopped ${s1.stoppedBy}, ${s1.ms.toFixed(0)} ms`);
const d1 = await srcSum();
check('after edit, rendered source = recomputed plates', d1.floors === s1.floors && Math.abs(d1.sumFloorArea - s1.capacity) < 1e-6, `Σ ${d1.sumFloorArea.toFixed(1)} = ${s1.capacity.toFixed(1)}`);
console.log(res.join('\n'));
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors, no console errors, no HTTP ≥ 400');
await browser.close();
