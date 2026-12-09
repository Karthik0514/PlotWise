// Headless interaction smoke test of the T1 page (does NOT replace a manual test).
// Usage: node scripts/browser-interact.mjs [url] [screenshotDir]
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
await new Promise((r) => setTimeout(r, 2500));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => page.evaluate(() => { const a = window.__t1.analyse(); const f = window.__t1.draw.getSnapshot().find((x) => x.geometry.type === 'Polygon'); return { area: a ? +a.plot.area.toFixed(1) : null, verts: a?.plot.vertexCount ?? null, frontage: a ? +(a.frontage.sides[0]?.length ?? 0).toFixed(1) : null, panel: document.getElementById('out').innerText.slice(0, 4000), ring: f ? f.geometry.coordinates[0] : null }; });
const px = (ll) => page.evaluate((ll) => { const p = window.__t1.map.project(ll); const r = document.getElementById('map').getBoundingClientRect(); return [p.x + r.left, p.y + r.top]; }, ll);
const results = [];
const check = (name, ok, detail) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);

let s0 = await state();
check('load main plot', s0.area === 21981.8 && s0.frontage === 89.7, `area ${s0.area}, frontage ${s0.frontage}, verts ${s0.verts}`);

// 1. drag a vertex on the frontage edge away from the road (west ~ 15 px)
const ring = s0.ring;
// pick the vertex with max longitude (on the Ratchadaphisek side)
let vi = 0; ring.slice(0, -1).forEach((p, i) => { if (p[0] > ring[vi][0]) vi = i; });
const [x, y] = await px(ring[vi]);
await page.mouse.move(x, y); await page.mouse.down(); 
for (let k = 1; k <= 10; k++) { await page.mouse.move(x - 4 * k, y + 1 * k); await wait(30); }
await page.mouse.up(); await wait(600);
const s1 = await state();
check('drag vertex updates area live', s1.area !== s0.area && s1.verts === s0.verts, `area ${s0.area} → ${s1.area}, frontage ${s0.frontage} → ${s1.frontage}`);
check('panel reflects drag', s1.panel.includes(s1.area.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })), 'panel shows new area');
await page.screenshot({ path: `${dir}/t1_drag.png` });

// 2. click a midpoint to add a vertex (midpoint of edge 0 of the current ring)
const r1 = s1.ring; const mid = [(r1[0][0] + r1[1][0]) / 2, (r1[0][1] + r1[1][1]) / 2];
const [mx, my] = await px(mid);
await page.mouse.click(mx, my); await wait(600);
const s2 = await state();
check('click midpoint adds vertex', s2.verts === s1.verts + 1, `verts ${s1.verts} → ${s2.verts}`);

// 3. right-click a vertex to delete it
const r2 = s2.ring; const [dx, dy] = await px(r2[2]);
await page.mouse.click(dx, dy, { button: 'right' }); await wait(600);
const s3 = await state();
check('right-click deletes vertex', s3.verts === s2.verts - 1, `verts ${s2.verts} → ${s3.verts}`);

// 4. reset
await page.click('#bReset'); await wait(1200);
const s4 = await state();
check('reset restores source outline', s4.area === 21981.8 && s4.verts === s0.verts, `area ${s4.area}, verts ${s4.verts}`);

// 5. switch sites
await page.click('#bS2'); await wait(1500);
const s5 = await state();
check('secondary site: B-R1 30,000', /30,000/.test(s5.panel) && /B-R1/.test(s5.panel), `area ${s5.area}, frontage ${s5.frontage}`);
await page.click('#bA'); await wait(1500);
const s6 = await state();
check('site A: no frontage message', /No frontage found/.test(s6.panel), `area ${s6.area}`);

// 6. draw a new plot
await page.click('#bDraw'); await wait(500);
const pts = [[400, 300], [600, 300], [620, 480], [420, 500]];
for (const [a, b] of pts) { await page.mouse.click(a, b); await wait(250); }
await page.mouse.click(400, 300); await wait(900);
const s7 = await state();
check('draw new plot', s7.verts === 4 && s7.area > 0 && /user/.test(s7.panel), `verts ${s7.verts}, area ${s7.area}`);
await page.screenshot({ path: `${dir}/t1_drawn.png` });

console.log(results.join('\n'));
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors, no console errors, no HTTP ≥ 400');
await browser.close();
