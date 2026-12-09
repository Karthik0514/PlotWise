// Headless browser diagnostic for a trial page: console, failed requests, map state, screenshot.
// Usage: node scripts/browser-check.mjs [url] [screenshot.png]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] ?? 'http://localhost:5173/trials/t1.html';
const shot = process.argv[3] ?? 'browser-check.png';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1400,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const log = [];
page.on('console', (m) => log.push(`console.${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => log.push(`PAGEERROR: ${e.message}`));
page.on('requestfailed', (r) => log.push(`REQFAILED: ${r.url().slice(0, 140)} — ${r.failure()?.errorText}`));
page.on('response', (r) => { if (r.status() >= 400) log.push(`HTTP ${r.status()}: ${r.url().slice(0, 140)}`); });
const reqs = { total: 0, tiles: 0 };
page.on('request', (r) => { reqs.total++; if (/tiles\.openfreemap|\.pbf|\/tiles\//.test(r.url())) reqs.tiles++; });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 }).catch((e) => log.push('GOTO: ' + e.message));
await new Promise((r) => setTimeout(r, 4000));
const state = await page.evaluate(() => {
  const el = document.getElementById('map');
  const t1 = window.__t1;
  const m = t1?.map;
  const canvas = el?.querySelector('canvas');
  return {
    mapDiv: el ? { w: el.clientWidth, h: el.clientHeight } : null,
    canvas: canvas ? { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight } : null,
    t1Ready: !!t1,
    styleLoaded: m ? m.isStyleLoaded() : null,
    center: m ? m.getCenter() : null, zoom: m ? m.getZoom() : null,
    bounds: m ? m.getBounds().toArray() : null,
    layers: m ? m.getStyle()?.layers?.length : null,
    ours: m ? ['row-fill', 'bma-line', 'stn', 'frontage'].map((id) => `${id}:${!!m.getLayer(id)}`) : null,
    drawFeatures: t1 ? t1.draw.getSnapshot().length : null,
    panelHasArea: /m²/.test(document.getElementById('out')?.textContent ?? ''),
  };
});
await page.screenshot({ path: shot });
console.log(JSON.stringify({ state, reqs }, null, 1));
console.log(log.slice(0, 40).join('\n') || '(no console output / errors)');
await browser.close();
