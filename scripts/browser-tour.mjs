// Headless check of the guided tour and "?" help. Usage: node scripts/browser-tour.mjs [baseUrl] [screenshotDir]
import puppeteer from 'puppeteer-core';
const base = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const dir = process.argv[3];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], res = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (n, ok, d = '') => { res.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}  ${d}`); };
let page;
async function open(w, h, mobile = false, url = 'app.html') {
  const ctx = await browser.createBrowserContext(); // fresh storage = first visit
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error ' + m.text()); });
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
  await page.goto(base + url, { waitUntil: 'networkidle2', timeout: 90000 });
  await settled();
}
const settled = async () => { await page.waitForFunction(() => document.getElementById('busy')?.hidden && window.__app?.model()?.concepts, { timeout: 60000 }); await wait(350); };
const id = () => page.evaluate(() => window.__app.tour.stepId());
const act = async (a) => { await page.evaluate((x) => document.querySelector(`[data-tour-act="${x}"]`).click(), a); await wait(60); };
const real = async (a) => { await page.click(`[data-tour-act="${a}"]`); await wait(120); }; // real mouse click
const work = () => page.evaluate(() => JSON.stringify(window.__app.snapshot().work));
const cam = () => page.evaluate(() => { const m = window.__app.map, c = m.getCenter(); return [c.lng, c.lat, m.getZoom(), m.getPitch(), m.getBearing()]; });
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-3);
const live = () => page.evaluate(() => document.querySelector('.tour-live')?.innerText ?? '');
const record = () => page.evaluate(() => JSON.parse(localStorage.getItem('plotwise.tour.v1')));
const help = async (from) => { await page.click('#bHelp'); await wait(80); await page.click(`#helpMenu [data-tour-from="${from}"]`); await wait(150); };
/** Geometry of the current step: are the outlined controls and the card on screen, and not covering each other? */
const geo = () => page.evaluate(() => {
  const q = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const card = q(document.querySelector('.tour-card')), rings = [...document.querySelectorAll('.tour-rings i')].map(q);
  const W = innerWidth, H = innerHeight, over = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const nav = q(document.querySelector('.tour-nav'));
  return { rings: rings.length, cardOn: card[0] >= -1 && card[1] >= -1 && card[2] <= W + 1 && card[3] <= H + 1, navOn: nav[3] <= H + 1, overlap: rings.length ? Math.round(over(card, rings[0])) : 0, acts: ['next', 'back', 'skip', 'exit'].filter((a) => document.querySelector(`[data-tour-act="${a}"]`)).length, count: document.querySelector('.tour-count')?.textContent ?? '' };
});
async function walk(label, shots) {
  const bad = [], ids = [];
  for (let i = 0; i < 60; i++) {
    const s = await id();
    if (s === 'done') break;
    ids.push(s);
    await page.waitForFunction(() => document.querySelectorAll('.tour-rings i').length > 0, { timeout: 15000 }).catch(() => {});
    await wait(150);
    const g = await geo();
    if (!g.rings || !g.cardOn || !g.navOn || g.overlap > 0 || g.acts !== 4 || g.count !== `Step ${ids.length} of ${total}`) bad.push(s + JSON.stringify(g));
    if (s === 'rp-print') { const on = await page.evaluate(() => { const r = document.getElementById('rpClose').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }); if (!on) bad.push('report Close button off screen'); }
    if (dir && shots) { await wait(700); await page.screenshot({ path: `${dir}/${shots}_${String(ids.length).padStart(2, '0')}_${s}.png` }); }
    await act('next');
  }
  check(`${label}: every step outlines its control, card on screen and not covering it, 4 actions, progress text`, !bad.length && ids.length === total, `${ids.length} steps${bad.length ? ' BAD ' + bad.join(' ') : ''}`);
  return ids;
}

// ------------------------------------------------------------ first visit
await open(1440, 900);
check('first visit opens the welcome card', (await id()) === 'welcome');
if (dir) await page.screenshot({ path: `${dir}/tour_00_welcome.png` });
const total = await page.evaluate(() => Number(document.querySelector('.tour-note').textContent.match(/\d+/)[0]));
const start = await work();
await real('next');
check('Start goes to step 1', (await id()) === 'steps');
await real('next'); await real('next');
check('Next moves on (real mouse clicks)', (await id()) === 'cards');
await real('back');
check('Back moves back', (await id()) === 'kpis');
await real('skip'); await real('skip');
check('Skip this step moves on', (await id()) === 'draw');
await real('section');
check('Skip section goes to the next section', (await id()) === 'answer');
await real('exit'); await settled();
check('Exit closes the tour', (await id()) === null && await page.evaluate(() => document.querySelector('.tour').hidden && !document.body.classList.contains('tour-on')));
check('dismissal remembered with the step', (await record()).status === 'dismissed' && (await record()).step === 'answer');
await page.reload({ waitUntil: 'networkidle2' }); await settled();
check('does not open again after a reload', (await id()) === null);
await help('answer');
check('Help menu continues from the same step', (await id()) === 'answer');
await page.keyboard.press('Escape'); await wait(150);
check('Escape closes the tour', (await id()) === null);

// ------------------------------------------------------------ full walkthrough
await help(''); await real('next');
const ids = await walk('desktop 1440×900', 'tour');
check('ends on the recap', (await id()) === 'done');
if (dir) await page.screenshot({ path: `${dir}/tour_99_done.png` });
check('completion remembered', (await record()).status === 'done');
check('recap lists nothing as skipped after a full run', await page.evaluate(() => !document.querySelector('.tour-missed')));
await real('exit'); await settled();
check('after the tour the app is as it was', (await work()) === start && await page.evaluate(() => document.getElementById('report').hidden && window.__app.state.tab === 'site' && window.__app.state.highlight === null));
await page.reload({ waitUntil: 'networkidle2' }); await settled();
check('completed tour does not reopen; Help offers a restart only', (await id()) === null && await page.evaluate(() => { document.getElementById('bHelp').click(); const t = document.getElementById('helpMenu').innerText; document.getElementById('bHelp').click(); return /Take the guided tour/.test(t) && !/Continue/.test(t); }));

// ------------------------------------------------------------ trying things inside the tour
await help('steps'); await real('next'); await real('next'); await settled();
await real('try'); await wait(400); await settled(); await wait(200);
check('plot card: result shown before → after', /5,000 m²/.test(await live()) && /153,872/.test(await live()), (await live()).replace(/\s+/g, ' '));
if (dir) await page.screenshot({ path: `${dir}/try_cards.png` });
await real('next'); await settled();
check('moving on restores the sample', (await work()) === start);
await real('next'); await settled(); await wait(900);
const pt = await page.evaluate(() => { const m = window.__app.map, b = document.getElementById('map').getBoundingClientRect(); const r = window.__app.snapshot().work.ring.slice(0, -1).map((p) => m.project(p)); const c = document.querySelector('.tour-card').getBoundingClientRect(); const q = r.map((p) => [p.x + b.left, p.y + b.top]).filter((p) => p[0] < c.left - 60 && p[0] > b.left + 60 && p[1] < b.bottom - 80); return q.sort((x, y) => x[0] - y[0])[0]; });
await page.mouse.move(pt[0], pt[1]); await page.mouse.down(); for (let k = 1; k <= 8; k++) { await page.mouse.move(pt[0] - 4 * k, pt[1] + 2 * k); await wait(30); } await page.mouse.up(); await settled(); await wait(200);
check('a corner can really be dragged during the tour', (await work()) !== start && /goes back to normal/.test(await live()), (await live()).replace(/\s+/g, ' '));
if (dir) await page.screenshot({ path: `${dir}/try_edit.png` });
await real('next'); await settled();
check('dragged outline restored', (await work()) === start);
await real('next'); await real('next');
check('on the right-of-way step', (await id()) === 'row');
await page.click('#rowIn', { count: 3 }); await page.keyboard.type('8'); await page.keyboard.press('Enter'); await wait(500); await settled(); await wait(200);
check('typing a width by hand works and explains the change', /< 10,000 m²/.test(await live()), (await live()).replace(/\s+/g, ' '));
if (dir) await page.screenshot({ path: `${dir}/try_row.png` });
await real('next'); await settled();
check('width restored', (await work()) === start);
const at1 = await id(); const p0 = await page.$eval('#zoneSel', (e) => { const r = e.getBoundingClientRect(); return [r.left + 20, r.top + 10]; });
const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).className, p0);
check('explain-only steps do not let clicks through', at1 === 'zone' && hit === 'tour-block', hit);
await page.keyboard.press('ArrowRight'); await wait(100);
check('arrow keys move between steps', (await id()) === 'advanced');
await real('exit'); await settled();
await help('volume'); await real('next'); await real('next'); await wait(700);
await page.click('[data-view="2d"]'); await wait(900);
check('camera step: 2D works', (await cam())[3] < 1);
await real('next'); await wait(900);
check('3D view back after the camera step', (await cam())[3] > 50);
await page.click('#lyCtx'); await wait(150);
check('layers step: surroundings switch off', (await page.evaluate(() => window.__app.map.getLayoutProperty('ctx-3d', 'visibility'))) === 'none');
await wait(500); if (dir) await page.screenshot({ path: `${dir}/try_layers.png` });
await real('next'); await wait(200);
check('layers restored', (await page.evaluate(() => window.__app.map.getLayoutProperty('ctx-3d', 'visibility') ?? 'visible')) === 'visible');
await real('try'); await wait(400);
check('concept step: B goes on the map', (await page.evaluate(() => window.__app.state.concept)) === 'B');
await real('next'); await wait(300);
check('concept A restored', (await page.evaluate(() => window.__app.state.concept)) === 'A');
// keyboard: focus stays in the card and the highlighted control
const where = new Set(); for (let k = 0; k < 30; k++) { await page.keyboard.press('Tab'); where.add(await page.evaluate(() => (document.activeElement.closest('.tour-card') ? 'card' : document.activeElement.closest('.checklist') ? 'target' : 'outside:' + document.activeElement.outerHTML.slice(0, 60)))); }
check('Tab stays within the card and the highlighted control', where.size === 2 && where.has('card') && where.has('target'), [...where].join(','));
await page.keyboard.press('Escape'); await settled();

// ------------------------------------------------------------ the user's own work is safe
await page.click('#bDraw'); await wait(400);
await wait(500); await page.evaluate(() => window.__app.map.jumpTo({ center: [100.5642, 13.7236], zoom: 16.8, pitch: 0, bearing: 0 })); await wait(1000);
const c = await page.evaluate(() => { const b = document.getElementById('map').getBoundingClientRect(); return [b.left + b.width / 2 - 60, b.top + b.height / 2]; });
const corners = [[-70, -70], [70, -70], [80, 70], [-70, 70]].map(([x, y]) => [c[0] + x, c[1] + y]);
for (const q of corners.slice(0, 2)) { await page.mouse.click(...q); await wait(250); }
await help('');
check('tour refuses to start half-way through drawing', (await id()) === null && /Finish or cancel your outline first/.test(await page.$eval('#toast', (e) => e.textContent)));
for (const q of [...corners.slice(2), corners[0]]) { await page.mouse.click(...q); await wait(250); }
await settled();
await page.$eval('#rowIn', (e) => { e.value = '14'; e.dispatchEvent(new Event('change')); }); await wait(400); await settled();
await page.evaluate(() => { document.querySelector('details.adv').open = true; }); await page.select('#fhSel', '3.5'); await settled();
await page.click('[data-tab="concepts"]'); await page.click('.ccard[data-concept="B"]'); await wait(300); await page.click('#lyStn');
await page.evaluate(() => window.__app.map.jumpTo({ center: [100.5640, 13.7230], zoom: 16.4, pitch: 30, bearing: 12 })); await wait(300);
const mine = await work(), myCam = await cam(), myView = await page.evaluate(() => { const v = window.__app.snapshot().view; return JSON.stringify([v.tab, v.layers, v.advOpen]); });
const myModel = await page.evaluate(() => window.__app.model().permit.permitted + '|' + window.__app.model().env.floors.length);
await help(''); await real('next'); await settled();
check('tour switches to the sample plot', (await work()) === start && JSON.parse(mine).site === 'draw');
await act('next'); await act('next'); await act('try'); await wait(400); await settled();
await real('exit'); await wait(400); await settled();
check('own drawn plot, settings and concept restored exactly', (await work()) === mine);
check('own camera, step and layers restored', near(await cam(), myCam) && (await page.evaluate(() => { const v = window.__app.snapshot().view; return JSON.stringify([v.tab, v.layers, v.advOpen]); })) === myView);
check('same result as before the tour', (await page.evaluate(() => window.__app.model().permit.permitted + '|' + window.__app.model().env.floors.length)) === myModel, myModel);

// ------------------------------------------------------------ "?" help
await page.click('[data-tab="site"]'); await wait(200);
let n = 0, shown = 0;
for (const tab of ['site', 'rules', 'concepts']) {
  await page.evaluate((t) => { window.__app.goTab(t); document.querySelector('details.adv').open = true; }, tab); await wait(250);
  const hs = await page.$$('.help');
  for (const h of hs) { if (!(await h.evaluate((e) => e.checkVisibility()))) continue; await h.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(60); await h.click(); n++; const ok = await h.evaluate((e) => { const p = document.getElementById('termPop'), r = p.getBoundingClientRect(); return !p.hidden && p.innerText.length > 60 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && e.getAttribute('aria-expanded') === 'true'; }); if (ok) shown++; await h.click(); if (!(await page.$eval('#termPop', (e) => e.hidden))) shown--; }
}
check('every "?" opens its own explanation on screen and closes again, without starting the tour', n > 14 && shown === n && (await id()) === null, `${shown}/${n}`);
await page.evaluate(() => window.__app.goTab('site')); await page.evaluate(() => document.querySelector('#fRow .help').scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(100); await page.click('#fRow .help'); await wait(80);
if (dir) await page.screenshot({ path: `${dir}/help_row.png` });
await page.keyboard.press('Escape'); check('Escape closes the explanation', await page.$eval('#termPop', (e) => e.hidden));
await page.click('#bHelp'); await wait(100); if (dir) await page.screenshot({ path: `${dir}/help_menu.png` });

// ------------------------------------------------------------ other screen sizes
for (const [w, h, m] of [[1280, 640, false], [1920, 1080, false], [1000, 760, false], [390, 844, true]]) {
  await open(w, h, m); await act('next');
  await walk(`${w}×${h}${m ? ' touch' : ''}`, m ? 'phone' : w === 1280 ? 'short' : undefined);
  check(`${w}×${h}: no sideways scrolling`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
}
console.log(`${res.filter(Boolean).length}/${res.length} passed`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page or console errors');
await browser.close();
process.exit(res.every(Boolean) && !errors.length ? 0 : 1);
