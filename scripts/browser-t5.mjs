// Headless T5 check: baked context loads, 3D toggle works, no errors; screenshot + rough frame timing.
// Usage: node scripts/browser-t5.mjs [url] [screenshot.png]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:5173/trials/t1.html';
const shot = process.argv[3] ?? 't5.png';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1400,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url().slice(0, 120)}`); });
page.on('request', (r) => requests.push(r.url()));
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => !!window.__t1 && !!window.__t5, { timeout: 30000 });
await page.evaluate(() => window.__t1.toggle3d(true));
await new Promise((r) => setTimeout(r, 3500));
const info = await page.evaluate(async () => {
  const m = window.__t1.map;
  const rendered = m.queryRenderedFeatures({ layers: ['ctx-buildings-3d'] }).length;
  // rough frame timing while rotating (software GL in headless — NOT representative of a real GPU)
  const times = [];
  await new Promise((res) => { let last = performance.now(), n = 0; const step = () => { const t = performance.now(); times.push(t - last); last = t; m.setBearing(m.getBearing() + 1); if (++n < 60) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
  times.sort((a, b) => a - b);
  return { t5: window.__t5, visible: m.getLayoutProperty('ctx-buildings-3d', 'visibility'), pitch: m.getPitch(), renderedBuildingFeatures: rendered, medianFrameMs: +times[30].toFixed(1) };
});
await page.evaluate(() => window.__t1.map.setBearing(-20));
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: shot });
const external = [...new Set(requests.map((u) => new URL(u).host))];
console.log(JSON.stringify({ ...info, hostsContacted: external }, null, 1));
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors, no console errors, no HTTP ≥ 400');
await browser.close();
