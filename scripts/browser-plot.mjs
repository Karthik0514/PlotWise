// Headless check of "Your own land": draw, edit, import, and the concepts on drawn plots.
// Usage: node scripts/browser-plot.mjs [baseUrl] [screenshotDir]
import puppeteer from 'puppeteer-core';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const base = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const dir = process.argv[3];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--window-size=1440,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.evaluateOnNewDocument(() => localStorage.setItem('plotwise.tour.v1', '{"status":"done"}'));
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const check = (n, ok, d = '') => { res.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
const shot = async (n) => { if (dir) await page.screenshot({ path: `${dir}/plot_${n}.png` }); };
const settled = async () => { await page.waitForFunction(() => document.getElementById('busy').hidden && window.__app?.model()?.concepts, { timeout: 60000 }); await wait(900); };
const S = () => page.evaluate(() => {
  const a = window.__app, m = a.model(), $ = (i) => document.getElementById(i);
  const ring = a.draw.getSnapshot().find((f) => f.geometry.type === 'Polygon')?.geometry.coordinates[0];
  return {
    site: a.state.site, mode: a.draw.getMode(), ring: JSON.stringify(ring), corners: ring ? ring.length - 1 : 0, handles: a.draw.getSnapshot().filter((f) => f.properties.selectionPoint).length,
    bar: $('drawBar').hidden ? null : $('drawBar').innerText, edit: $('editBar').hidden ? null : $('editBar').innerText, info: $('siteInfo').innerText, kpi: $('summary').innerText, msg: $('importMsg').hidden ? null : $('importMsg').innerText,
    area: m?.a.plot.area, frontage: m?.frontageLength, permitted: m?.permit.permitted, binding: m?.permit.binding.join(), zone: m?.zone.status, foot: m?.env?.footprint.area, floors: m?.env?.floors.length, verified: m?.env?.verified,
    concepts: m?.concepts?.map((c) => ({ id: c.id, gfa: c.gfa, storeys: c.storeys, height: c.height, coverage: c.coverage, stop: c.stop, fails: m.checks[c.id].filter((x) => x.status === 'fail').length })), pitch: a.map.getPitch(),
  };
});
const at = (ll) => page.evaluate((p) => { const b = document.getElementById('map').getBoundingClientRect(), q = window.__app.map.project(p); return [q.x + b.left, q.y + b.top]; }, ll);
const click = async (ll) => { const [x, y] = await at(ll); await page.mouse.move(x, y); await page.mouse.click(x, y); await wait(260); };
const btn = async (name) => { await page.click(`[role]:not([hidden]) > [data-plot="${name}"], [role]:not([hidden]) > .db-b > [data-plot="${name}"]`); await wait(350); };
const enabled = (name) => page.$eval(`#drawBar [data-plot="${name}"]`, (e) => !e.disabled);
const flat = async (c, zoom = 17.3) => { await page.evaluate((c, zoom) => window.__app.map.jumpTo({ center: c, zoom, pitch: 0, bearing: 0 }), c, zoom); await wait(900); };

await page.goto(`${base}app.html`, { waitUntil: 'networkidle2', timeout: 90000 }); await settled();
const start = await S();
check('"Your own land" is the first thing on the Site step, above the examples', await page.evaluate(() => document.getElementById('ownPlot').getBoundingClientRect().top < document.getElementById('siteCards').getBoundingClientRect().top && /Draw my plot/.test(document.getElementById('bDraw').innerText)));
check('the estimate / not a legal boundary note is always visible there', await page.evaluate(() => /estimate, not a verified legal boundary/.test(document.getElementById('ownPlot').innerText)));
await shot('1_start');

// a frame on the road edge in front of the main plot: s along the road, t into the land (metres)
const road = await page.evaluate(() => { const m = window.__app.model(), s = m.a.frontage.bestByRoad[m.roadId], e = s.edges.map((i) => m.a.plot.edges[i]).sort((x, y) => y.length - x.length)[0]; return { p: e.from, q: e.to, gap: s.gapMean }; });
const K = [111320 * Math.cos((road.p[1] * Math.PI) / 180), 110600];
const d = [(road.q[0] - road.p[0]) * K[0], (road.q[1] - road.p[1]) * K[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], n = [-u[1], u[0]];
const ll = (s, t) => [road.p[0] + (u[0] * s + n[0] * t) / K[0], road.p[1] + (u[1] * s + n[1] * t) / K[1]];
const edge = -Math.max(0, road.gap) + 0.6; // just inside the land side of the mapped road edge
const centre = ll(35, 45);

// ------------------------------------------------------------ drawing
await page.click('#bDraw'); await wait(900);
let s = await S();
check('Draw my plot: instruction on the map, flat view, old figures gone', /Click the first corner/.test(s.bar) && /yellow band/.test(s.bar) && s.pitch < 1 && !s.area && !s.edit, s.bar?.split('\n')[1]);
check('Undo and Finish wait until they can be used; Cancel is always there', !(await enabled('undo')) && !(await enabled('finish')) && (await enabled('cancel')));
await btn('cancel'); await settled(); s = await S();
check('Cancel brings back the plot that was there', s.site === 'M' && s.ring === start.ring && s.permitted === start.permitted && !s.bar);

await page.click('#bDraw'); await wait(900); await flat(centre);
const quad = [ll(4, edge), ll(60, edge), ll(66, 88), ll(0, 92)];
await click(quad[0]); s = await S(); check('first corner: told to click the next one', /next corner/.test(s.bar), s.bar.split('\n')[1]);
await click(quad[1]); await click(ll(90, 60)); s = await S();
check('three corners: can be closed', /3 corners placed/.test(s.bar) && (await enabled('finish')));
await shot('2_drawing');
await btn('undo'); s = await S(); check('Undo takes back the last corner', /Keep going/.test(s.bar) && !(await enabled('finish')), s.bar.split('\n')[1]);
await click(quad[2]); await page.mouse.move(...(await at(ll(30, 50)))); await page.keyboard.press('Backspace'); await wait(250); s = await S(); const afterBack = s.bar;
await click(quad[2]); await click(quad[3]); s = await S();
check('Backspace also undoes a corner', /Keep going/.test(afterBack) && /4 corners placed/.test(s.bar));
await click(quad[0]); await settled(); s = await S();
const first = s;
check('clicking the first corner closes the outline and calculates everything', s.site === 'draw' && s.corners === 4 && s.area > 4500 && s.area < 6000 && s.verified && s.concepts.length === 6 && !s.bar, `${s.area.toFixed(0)} m², frontage ${s.frontage.toFixed(1)} m, ≤ ${s.permitted.toFixed(0)} m² (${s.binding}), ${s.floors} floors`);
check('road frontage is recognised when the road-side corners follow the yellow band', s.frontage > 45 && s.binding === 'P-FAR');
const fine = (c) => c.fails === 0 && c.gfa > 0.85 * s.permitted && c.gfa <= s.permitted;
check('A and B stand on the drawn plot and use most of the permitted area; no concept fails or exceeds anything', s.concepts.slice(0, 2).every(fine) && s.concepts.every((c) => c.fails === 0 && c.gfa <= s.permitted), s.concepts.map((c) => `${c.id} ${c.gfa.toFixed(0)} m² / ${c.storeys} storeys`).join(', '));
await shot('3_closed');
await page.evaluate(() => window.__app.goTab('concepts')); await wait(500);
const card = await page.evaluate(async () => {
  const out = [];
  for (const id of ['A', 'B']) {
    document.querySelector(`.ccard[data-concept="${id}"]`).click(); await new Promise((r) => setTimeout(r, 500));
    const c = window.__app.model().concepts.find((x) => x.id === id), t = document.querySelector(`.ccard[data-concept="${id}"]`).innerText, f = (x) => Math.round(x).toLocaleString('en-US');
    const feats = (await window.__app.map.getSource('concept').getData()).features, by = new Map(); for (const x of feats) by.set(x.properties.floor, x.properties.floorArea);
    out.push({ card: t.includes(`${f(c.gfa)} m²`) && t.includes(`${c.storeys} storeys`) && document.querySelector('#conOut .cmpall tr.on').textContent.includes(`${f(c.coverage)} m²`), map: Math.abs([...by.values()].reduce((a, b) => a + b, 0) - c.gfa) < 1e-6 && by.size === c.storeys, top: Math.abs(Math.max(...feats.map((x) => x.properties.top)) - c.height) < 1e-6, table: [...document.querySelectorAll('#conOut tfoot td')].some((x) => x.textContent === `${f(c.gfa)} m²`) });
  }
  return out;
});
check('card, 3D model, floor table and calculation agree for both concepts', card.every((c) => c.card && c.map && c.top && c.table), JSON.stringify(card));
await shot('4_conceptB'); await page.click('.ccard[data-concept="A"]'); await wait(900); await shot('4_conceptA');
check('the share each concept uses is explained', /How much of the permitted area/.test(await page.$eval('#conOut .why', (e) => e.innerText)) && (await page.$$('#conOut .cmpall > p')).length === 6, (await page.$eval('#conOut .why', (e) => e.innerText)).replace(/\s+/g, ' ').slice(0, 130));
await page.evaluate(() => window.__app.goTab('site')); await wait(300);

// ------------------------------------------------------------ editing
await flat(centre); s = await S();
check('corner handles and edit buttons are offered', s.handles === 4 && /Drag a white corner/.test(s.edit));
await page.mouse.click(...(await at(ll(-45, 45)))); await wait(400); s = await S();
check('clicking beside the plot does not take the handles away', s.handles === 4);
const [cx, cy] = await at(quad[2]), [tx, ty] = await at(ll(50, 70));
await page.mouse.move(cx, cy); await page.mouse.down(); for (let k = 1; k <= 8; k++) { await page.mouse.move(cx + ((tx - cx) * k) / 8, cy + ((ty - cy) * k) / 8); await wait(40); } await page.mouse.up(); await settled(); s = await S();
check('dragging a corner updates area, limits, setback, envelope and concepts', s.area < first.area - 500 && s.permitted < first.permitted && s.foot < first.foot && s.concepts[0].gfa !== first.concepts[0].gfa && s.concepts.every((c) => c.fails === 0), `${first.area.toFixed(0)} → ${s.area.toFixed(0)} m²; permitted ${first.permitted.toFixed(0)} → ${s.permitted.toFixed(0)}`);
await btn('undo'); await settled(); s = await S(); check('Undo restores the outline before the drag', s.ring === first.ring && Math.abs(s.permitted - first.permitted) < 1e-6);
await page.mouse.click(...(await at(ll(32, edge)))); await settled(); s = await S();
check('clicking a green dot adds a corner', s.corners === 5, `${s.corners} corners`);
await btn('remove'); s = await S(); check('Remove corner asks for a click', /Click a corner to remove it/.test(s.edit));
await page.mouse.click(...(await at(ll(32, edge)))); await settled(); s = await S();
check('clicking a corner then removes it', s.corners === 4, `${s.corners} corners`);
await btn('remove').catch(() => {}); s = await S(); if (/Click a corner/.test(s.edit)) await btn('remove');
await page.mouse.click(...(await at(quad[3])), { button: 'right' }); await settled(); s = await S();
const tri = s.corners; await btn('remove'); await page.mouse.click(...(await at(quad[0]))); await wait(400); s = await S();
check('right-click removes too; three corners is the minimum', tri === 3 && s.corners === 3 && /at least three/.test(await page.$eval('#toast', (e) => e.textContent)));
await btn('remove'); await btn('reset'); await settled(); s = await S(); check('Reset outline returns to the outline as first drawn', s.ring === first.ring && s.site === 'draw');

// crossing outline
const [ax, ay] = await at(quad[2]), [bx, by] = await at(ll(-30, 40));
await page.mouse.move(ax, ay); await page.mouse.down(); for (let k = 1; k <= 8; k++) { await page.mouse.move(ax + ((bx - ax) * k) / 8, ay + ((by - ay) * k) / 8); await wait(40); } await page.mouse.up(); await wait(1200); s = await S();
check('a corner cannot be dragged across another side', s.corners === 4 && s.verified && s.area > 0 && s.concepts.every((c) => c.fails === 0), `${s.area?.toFixed(0)} m²`);
await btn('undo'); await settled(); s = await S(); check('Undo brings the outline back', s.ring === first.ring && s.verified);
await page.click('#bDraw'); await wait(700); await flat(centre);
for (const q of [quad[0], quad[2], quad[1], quad[3]]) await click(q);
await btn('finish'); await wait(1500); s = await S();
check('an outline drawn crossing itself gives a reason instead of wrong figures', !s.area && /crosses itself/.test(s.info) && /needs a correction/.test(s.kpi) && !!s.edit, s.info.replace(/\s+/g, ' ').slice(0, 110));
await btn('remove'); await page.mouse.click(...(await at(quad[1]))); await settled(); s = await S();
check('removing the corner fixes it and the figures appear', s.corners === 3 && s.area > 0 && s.verified);
await page.evaluate((r) => { const a = window.__app; a.importFile(new File([JSON.stringify({ type: 'Polygon', coordinates: [JSON.parse(r)] })], 'first.geojson')); }, first.ring); await settled(); s = await S();

// examples and back
await page.click('.scard[data-site="S2"]'); await settled(); s = await S();
check('an example can be opened at any time', s.site === 'S2' && Math.round(s.permitted) === 30000 && /Your plot is kept/.test(await page.$eval('#ownLead', (e) => e.innerText)));
await page.click('#bMine'); await settled(); s = await S(); check('Back to my plot restores it exactly', s.site === 'draw' && Math.abs(s.permitted - first.permitted) < 0.5);

// just short of the road
await page.click('#bDraw'); await wait(700); await flat(centre);
for (const q of [ll(4, edge + 5), ll(60, edge + 5), ll(66, 88), ll(0, 92)]) await click(q);
await page.keyboard.press('Enter'); await settled(); s = await S();
check('Enter closes the outline', s.site === 'draw' && s.corners === 4 && !s.bar);
check('a plot drawn just short of the road is told so', s.frontage === 0 && /may simply stop short/.test(s.info) && /edge of the yellow band/.test(s.info), s.info.match(/It ends [^.]*\.[^.]*\./)?.[0]);
await page.click('#bDraw'); await wait(600); await page.keyboard.press('Escape'); await settled(); s = await S();
check('Escape cancels drawing and keeps the plot', s.site === 'draw' && s.frontage === 0 && !s.bar);

// small plot: concept B cannot fit, and says so
await page.click('#bDraw'); await wait(700); await flat(centre);
for (const q of [ll(10, edge), ll(48, edge), ll(48, 38), ll(10, 38)]) await click(q);
await btn('finish'); await settled(); await page.evaluate(() => window.__app.goTab('concepts')); await wait(300); s = await S();
const b = s.concepts[1], con = await page.$eval('#conOut', (e) => e.innerText);
check('small plot: A fits, B says plainly that it does not', s.concepts[0].gfa > 0 && b.gfa === 0 && b.stop === 'no-fit' && /Does not fit on this plot/.test(con), `A ${s.concepts[0].gfa.toFixed(0)} m²; B: ${con.match(/Concept B does not fit[^\n]*/)?.[0]}`);
await page.click('.ccard[data-concept="B"]'); await wait(400);
check('no checklist or 0 m² result is shown for a concept that does not fit', !(await page.$('#conOut .checklist')) && /do not fit inside the setbacks/.test(await page.$eval('#conOut', (e) => e.innerText)));
await shot('5_small');
await page.click('#bReport'); await wait(500); check('the report opens and says so too', /do not fit inside the setbacks/.test(await page.$eval('#report', (e) => e.innerText))); await page.keyboard.press('Escape');
await page.click('.ccard[data-concept="A"]'); await page.evaluate(() => window.__app.goTab('site')); await wait(300);

// ------------------------------------------------------------ import
const tmp = mkdtempSync(join(tmpdir(), 'plotwise-'));
const input = await page.$('#importFile');
const load = async (name, body) => { const f = join(tmp, name); writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body)); await input.uploadFile(f); await wait(700); };
const feature = (ring) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }] });
await load('my-land.geojson', feature(quad)); await settled(); s = await S();
check('a GeoJSON polygon is imported and analysed', s.site === 'draw' && s.corners === 4 && Math.abs(s.area - first.area) < 60 && /my-land\.geojson imported/.test(s.msg) && s.concepts.every((c) => c.fails === 0), s.msg?.replace(/\s+/g, ' '));
await shot('6_import');
const kept = s.ring;
for (const [name, body, want] of [
  ['notes.geojson', 'hello', /not valid GeoJSON/], ['plot.kml.json', '<kml></kml>', /KML/], ['line.geojson', { type: 'LineString', coordinates: quad }, /no polygon, only LineString/],
  ['two.geojson', { type: 'FeatureCollection', features: [...feature(quad).features, ...feature(quad).features] }, /2 polygons/], ['swapped.geojson', feature(quad.map(([x, y]) => [y, x])), /wrong order/],
  ['utm.geojson', feature([[668000, 1517000], [668100, 1517000], [668100, 1517100]]), /map projection/], ['bow.geojson', feature([quad[0], quad[2], quad[1], quad[3]]), /crosses itself/], ['london.geojson', feature([[-0.1, 51.5], [-0.09, 51.5], [-0.09, 51.51]]), /km from the area/],
]) { await load(name, body); s = await S(); check(`import refused, plot unchanged: ${name}`, want.test(s.msg) && s.ring === kept, s.msg?.split('was not imported.')[1]?.trim().slice(0, 90)); }
await shot('7_import_error');
await load('<b>x.geojson'.replace(/[<>]/g, '_'), 'x'); await page.click('.scard[data-site="M"]'); await settled(); s = await S();
check('choosing an example clears the message and shows the original example', s.msg === null && s.site === 'M' && s.ring === start.ring && s.permitted === start.permitted);

// the station highlight flies to a flat map; the concepts must be back in 3D afterwards
await page.evaluate(() => { window.__app.goTab('rules'); document.querySelector('#rulesOut [data-hl="P-STN37"]').click(); }); await wait(1300);
const pitch = () => page.evaluate(() => window.__app.map.getPitch());
const away = await pitch(); await page.evaluate(() => window.__app.goTab('concepts')); await wait(1300);
check('after the station highlight the concepts are shown in 3D again', away < 1 && (await pitch()) > 50, `${away.toFixed(0)}° → ${(await pitch()).toFixed(0)}°`);
await shot('10_M_A'); await page.click('.ccard[data-concept="B"]'); await wait(900); await shot('10_M_B'); await page.evaluate(() => window.__app.goTab('site'));

// ------------------------------------------------------------ phone
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await page.waitForSelector('#bDraw', { timeout: 60000 }); await settled();
await page.evaluate(() => document.getElementById('bDraw').scrollIntoView({ block: 'center' })); await page.click('#bDraw'); await wait(1200);
const inView = await page.evaluate(() => { const r = document.getElementById('drawBar').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
check('phone: the instruction and the map come into view', inView);
await flat(centre, 16.6); await shot('8_phone_draw');
for (const q of quad) { const [x, y] = await at(q); await page.touchscreen.tap(x, y); await wait(350); }
s = await S(); check('phone: corners can be placed by tapping', /4 corners placed/.test(s.bar), s.bar?.split('\n')[1]);
await btn('finish'); await settled(); s = await S();
check('phone: Finish closes the plot; no sideways scrolling', s.corners === 4 && s.verified && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
await shot('9_phone_done');

console.log(`${res.filter(Boolean).length}/${res.length} passed`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page or console errors');
await browser.close();
process.exit(res.every(Boolean) && !errors.length ? 0 : 1);
