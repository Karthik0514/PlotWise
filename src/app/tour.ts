/**
 * Guided tour: dims the page, outlines the real control and explains it, one step at a time.
 *
 * It never touches the engine. It works through TourHost (implemented in main.ts), runs on the sample
 * plot, and puts the user's own plot, settings and camera back when it closes. Whatever the user tries
 * inside a step is undone when they move on, so every step starts from the same known state.
 */
import './tour.css';
import { icon } from './icons';
import { SECTIONS, STEPS, TourStep, SectionId } from './tour-steps';

/** Everything that affects the result. */
export interface Work { site: string; ring: number[][] | null; road: string; rows: [string, number][]; gapMode: string; stationBoundary: string; floorHeight: number; concept: string }
/** Everything that only affects what is shown. */
export interface View { tab: string; is3d: boolean; layers: Record<string, boolean>; layersOpen: boolean; advOpen: boolean; camera: { center: [number, number]; zoom: number; pitch: number; bearing: number } | null }
export interface Snapshot { work: Work; view: View }
export interface Headline { permitted: string; limitedBy: string; floors: string }

export interface TourHost {
  sample(): Snapshot;
  snapshot(): Snapshot;
  restore(s: Snapshot): void;
  /** True while the user is part-way through drawing an outline. */
  drawing(): boolean;
  /** Current result, or null while it is being recomputed. */
  headline(): Headline | null;
  goTab(t: string): void;
  highlight(rule: string | null): void;
  openReport(): void;
  closeReport(): void;
  fit(): void;
  /** Keep this many pixels at the right of the map clear when framing the plot. */
  makeRoom(px: number): void;
  setLayersOpen(open: boolean): void;
  drawOwn(): void;
  toast(msg: string): void;
}

// ---------------------------------------------------------------- persistence
const KEY = 'plotwise.tour.v1';
export interface TourRecord { status: 'done' | 'dismissed' | 'started'; step?: string }
export function readRecord(): TourRecord | null {
  try { const r = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return r && typeof r.status === 'string' ? r : null; } catch { return null; }
}
function writeRecord(r: TourRecord) { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* storage blocked: the tour still works, it just is not remembered */ } }

/** Position of a step that can be resumed, or null. */
export function resumeStep(): { id: string; n: number } | null {
  const r = readRecord();
  const i = r && r.status !== 'done' ? STEPS.findIndex((s) => s.id === r.step) : -1;
  return i > 0 ? { id: STEPS[i].id, n: i + 1 } : null;
}

// ---------------------------------------------------------------- geometry helpers
interface Box { l: number; t: number; r: number; b: number }
const boxOf = (e: Element): Box => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
const cut = (a: Box, b: Box): Box => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
const grow = (a: Box, p: number): Box => ({ l: a.l - p, t: a.t - p, r: a.r + p, b: a.b + p });
const seen = (a: Box) => a.r - a.l > 4 && a.b - a.t > 4;
const inside = (a: Box, b: Box) => a.l >= b.l && a.t >= b.t && a.r <= b.r && a.b <= b.b;
const roundRect = ({ l, t, r, b }: Box, q: number) => `M${l + q} ${t}H${r - q}A${q} ${q} 0 0 1 ${r} ${t + q}V${b - q}A${q} ${q} 0 0 1 ${r - q} ${b}H${l + q}A${q} ${q} 0 0 1 ${l} ${b - q}V${t + q}A${q} ${q} 0 0 1 ${l + q} ${t}Z`;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(Math.max(a, b), x));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const WELCOME = -1;
const DONE = STEPS.length;
const PAD = 6, GAP = 14, EDGE = 12;
const sectionTitle = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.title;

export function createTour(host: TourHost) {
  let at: number | null = null; // null = closed, WELCOME, 0…n-1, DONE
  let user: Snapshot; // the user's own state, put back on exit
  let sample: Snapshot;
  let skipped = new Set<string>();
  let raf = 0, frame = 0;
  let before: Headline | null = null; // result of the untouched sample, which every step starts from
  let arrived = false; // target found and scrolled to
  let opened: HTMLDetailsElement | null = null; // <details> this step opened
  let reportOpen = false;
  let returnFocus: HTMLElement | null = null;
  let lastLayout = '', lastLive = '';

  const root = document.createElement('div');
  root.className = 'tour no-print';
  root.hidden = true;
  root.innerHTML = '<div class="tour-dim"></div><div class="tour-block"></div><div class="tour-rings" aria-hidden="true"></div><div class="tour-card" role="dialog" tabindex="-1" aria-labelledby="tourTitle" aria-describedby="tourBody"></div>';
  document.body.append(root);
  const [dim, block, rings, card] = [...root.children] as HTMLElement[];
  const step = (): TourStep | null => (at !== null && at >= 0 && at < DONE ? STEPS[at] : null);
  const sheet = () => window.innerWidth < 900; // phones and small tablets: the card is a bottom sheet

  // -------------------------------------------------------------- open, move, close
  function start(from?: string) {
    if (at !== null) return;
    if (host.drawing()) { host.toast('Finish or cancel your outline first, so the tour can keep it safe'); return; }
    returnFocus = document.activeElement as HTMLElement | null;
    host.closeReport();
    user = host.snapshot();
    sample = host.sample();
    skipped = new Set();
    root.hidden = false;
    document.body.classList.add('tour-on');
    document.addEventListener('keydown', onKey, true);
    host.makeRoom(sheet() ? 0 : Math.min(380, window.innerWidth * 0.26));
    host.restore(sample);
    const i = from ? STEPS.findIndex((s) => s.id === from) : WELCOME;
    go(i < 0 ? WELCOME : i);
    raf = requestAnimationFrame(tick);
  }

  function leaveStep() {
    const s = step();
    if (opened) { opened.open = false; opened = null; }
    if (!s) return;
    const now = host.snapshot();
    const changed = !same(now.work, sample.work) || now.view.is3d !== sample.view.is3d || !same(now.view.layers, sample.view.layers);
    if (changed) host.restore({ work: sample.work, view: { ...sample.view, tab: now.view.tab } });
    else if (s.moves) host.fit();
  }

  function go(to: number) {
    leaveStep();
    at = clamp(to, WELCOME, DONE);
    const s = step();
    arrived = false; lastLayout = ''; lastLive = '';
    if (!s?.report && reportOpen) { host.closeReport(); reportOpen = false; }
    if (s) {
      writeRecord({ status: 'started', step: s.id });
      if (s.tab && host.snapshot().view.tab !== s.tab) host.goTab(s.tab);
      host.highlight(s.highlight ?? null);
      host.setLayersOpen(s.id === 'layers' || sample.view.layersOpen);
    } else {
      host.highlight(null);
      if (at === DONE) writeRecord({ status: 'done' });
    }
    render();
    layout();
    card.focus({ preventScroll: true });
  }

  function close(then?: () => void) {
    if (at === null) return;
    if (at !== DONE) writeRecord({ status: 'dismissed', step: step()?.id });
    if (opened) { opened.open = false; opened = null; }
    at = null;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('tour-on');
    root.hidden = true;
    if (reportOpen) { host.closeReport(); reportOpen = false; }
    host.highlight(null);
    host.makeRoom(0);
    host.restore(user);
    (returnFocus && returnFocus !== document.body && returnFocus.isConnected && returnFocus.offsetParent ? returnFocus : document.getElementById('bHelp'))?.focus({ preventScroll: true });
    then?.();
  }

  const next = () => { const s = step(); if (s) skipped.delete(s.id); go(at! + 1); };
  const skip = () => { const s = step(); if (s) skipped.add(s.id); go(at! + 1); };
  function skipSection() {
    const s = step(); if (!s) return;
    let i = at!;
    while (i < DONE && STEPS[i].section === s.section) skipped.add(STEPS[i++].id);
    go(i);
  }

  // -------------------------------------------------------------- the card
  function progress() {
    const i = at!;
    return `<div class="tour-bar" role="progressbar" aria-label="Tour progress" aria-valuemin="1" aria-valuemax="${DONE}" aria-valuenow="${i + 1}">${SECTIONS.map((sec) => {
      const idx = STEPS.map((s, k) => (s.section === sec.id ? k : -1)).filter((k) => k >= 0);
      const done = idx.filter((k) => k <= i).length / idx.length;
      return `<span style="flex:${idx.length}"><i style="width:${100 * done}%"></i></span>`;
    }).join('')}</div>`;
  }

  function render() {
    const s = step();
    card.classList.toggle('is-center', !s);
    card.scrollTop = 0;
    if (at === WELCOME) {
      card.innerHTML = `
        <h2 id="tourTitle">Find out what a plot can become</h2>
        <div id="tourBody">
          <p>PlotWise takes a plot of land in Bangkok and works out how much the rules allow you to build, the 3D space it must fit inside, and up to six building concepts that fit.</p>
          <p>This tour shows you each part of the screen, using a sample plot. You can try the controls safely: your own plot and settings come back when you leave.</p>
        </div>
        <div class="tour-toc" role="group" aria-label="Start from a section">${SECTIONS.map((x) => `<button type="button" data-tour-section="${x.id}"><b>${x.title}</b><span>${STEPS.filter((q) => q.section === x.id).length}</span></button>`).join('')}</div>
        <p class="tour-note">${DONE} short steps. Skip any step or section, and replay the tour from Help.</p>
        <div class="tour-nav"><button type="button" class="btn ghost" data-tour-act="exit">Not now</button><button type="button" class="btn accent" data-tour-act="next">Start the tour${icon('right')}</button></div>`;
      return;
    }
    if (at === DONE) {
      const missed = STEPS.filter((x) => skipped.has(x.id));
      const ownWork = !same(user.work, sample.work);
      card.innerHTML = `
        <h2 id="tourTitle">You're ready to explore</h2>
        <div id="tourBody"><ol class="tour-recap">${SECTIONS.filter((x) => x.id !== 'start').map((x) => `<li><b>${x.title}</b><span>${x.recap}</span></li>`).join('')}</ol>
        <p>PlotWise gives a feasibility estimate, not a permit. Have the open items checked by a licensed architect before you commit.</p></div>
        ${missed.length ? `<div class="tour-missed"><b>Steps you skipped</b><div>${missed.map((x) => `<button type="button" class="linkbtn" data-tour-step="${x.id}">${x.title}</button>`).join('')}</div></div>` : ''}
        <div class="tour-nav"><button type="button" class="btn ghost" data-tour-act="back">${icon('left')}Back</button>${ownWork ? '' : '<button type="button" class="btn" data-tour-act="own">Draw my own plot</button>'}<button type="button" class="btn accent" data-tour-act="exit">${ownWork ? 'Back to my plot' : 'Explore the sample'}</button></div>`;
      return;
    }
    const x = s!;
    const nextSection = SECTIONS[SECTIONS.findIndex((q) => q.id === x.section) + 1];
    const lastInSection = STEPS[at! + 1]?.section !== x.section;
    card.innerHTML = `
      <div class="tour-top"><span class="tour-sec">${sectionTitle(x.section)}</span><span class="tour-count">Step ${at! + 1} of ${DONE}</span><button type="button" class="tour-exit" data-tour-act="exit">${icon('close')}Exit tour</button></div>
      ${progress()}
      <h2 id="tourTitle">${x.title}</h2>
      <div id="tourBody">
        <p>${x.what}</p>
        <dl>
          <dt>Why it matters</dt><dd>${x.why}</dd>
          ${x.effect ? `<dt>What happens</dt><dd>${x.effect}</dd>` : ''}
          ${x.example ? `<dt>Example</dt><dd>${x.example}</dd>` : ''}
        </dl>
      </div>
      ${x.tryIt ? `<div class="tour-try"><p><b>Try it.</b> ${x.tryIt}</p>${x.action ? `<button type="button" class="btn sm" data-tour-act="try">${x.action.label}</button>` : ''}${x.watch ? '<div class="tour-live" role="status"></div>' : ''}</div>` : ''}
      <div class="tour-nav"><button type="button" class="btn ghost" data-tour-act="back">${icon('left')}Back</button><button type="button" class="btn ghost" data-tour-act="skip">Skip this step</button><button type="button" class="btn primary" data-tour-act="next">${at! + 1 === DONE ? 'Finish' : 'Next'}${icon('right')}</button></div>
      ${!lastInSection ? `<button type="button" class="linkbtn tour-skipsec" data-tour-act="section">Skip the rest of ${sectionTitle(x.section)}${nextSection ? ` and go to ${nextSection.title}` : ''}</button>` : ''}`;
  }

  function act() {
    const a = step()?.action; if (!a) return;
    if ('click' in a) { document.querySelector<HTMLElement>(a.click)?.click(); return; }
    const el = document.querySelector<HTMLInputElement>(a.set[0]); if (!el) return;
    el.value = a.set[1];
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.tourSection) return go(STEPS.findIndex((s) => s.section === b.dataset.tourSection));
    if (b.dataset.tourStep) return go(STEPS.findIndex((s) => s.id === b.dataset.tourStep));
    switch (b.dataset.tourAct) {
      case 'next': return next();
      case 'back': return go(at! - 1);
      case 'skip': return skip();
      case 'section': return skipSection();
      case 'try': return act();
      case 'own': return close(() => host.drawOwn());
      case 'exit': return close();
    }
  });

  /** How the headline result moved since the step began. */
  function live() {
    const el = card.querySelector('.tour-live'); if (!el) return;
    const h = host.headline();
    // only the untouched sample counts as "before": "Try it" may be pressed while its result is still being calculated
    if (h && same(host.snapshot().work, sample.work)) before = h;
    const html = !h ? 'Recalculating…'
      : !before || same(h, before) ? `Now: <b>${h.permitted}</b> permitted, ${h.floors}. Limited by ${h.limitedBy}.`
      : `<s>${before.permitted}</s> ${icon('arrow')} <b>${h.permitted}</b> permitted, ${h.floors}. Limited by ${h.limitedBy}.<small>The sample goes back to normal when you move on.</small>`;
    if (html !== lastLive) { lastLive = html; el.innerHTML = html; el.classList.toggle('moved', !!h && !!before && !same(h, before)); }
  }

  // -------------------------------------------------------------- following the target
  const scroller = (e: Element) => (e.closest('#report') ?? (sheet() ? null : e.closest('#panelScroll'))) as HTMLElement | null;

  function bring(e: Element) {
    const box = boxOf(e), sc = scroller(e), h = box.b - box.t;
    if (sc) {
      const port = boxOf(sc), bar = sc.id === 'report' ? 74 : 20, room = port.b - port.t;
      const offset = sc.id === 'report' || h > room - 2 * bar ? bar : (room - h) / 2;
      sc.scrollTo({ top: sc.scrollTop + box.t - port.t - offset, behavior: 'instant' });
    } else if (sheet()) window.scrollTo({ top: window.scrollY + box.t - 20, behavior: 'instant' });
  }

  function tick() {
    if (at === null) return;
    frame++;
    const s = step();
    if (s?.report && !reportOpen && host.headline()) { host.openReport(); reportOpen = true; card.focus({ preventScroll: true }); }
    if (frame % 6 === 0) live();
    layout();
    raf = requestAnimationFrame(tick);
  }

  function layout() {
    const s = step();
    const W = window.innerWidth, H = window.innerHeight;
    const ch = card.offsetHeight, cw = card.offsetWidth;
    const screen: Box = { l: 0, t: 0, r: W, b: H };
    let holes: Box[] = [], ringed: Box[] = [];
    if (s) {
      const els = s.target.map((q) => document.querySelector(q)).filter((e): e is HTMLElement => !!e);
      if (s.open) {
        const d = document.querySelector<HTMLDetailsElement>(s.open);
        // the panel re-renders after each recalculation: open the new element too
        if (d && d !== opened) { if (!d.open) { d.open = true; opened = d; } else if (!opened?.isConnected) opened = d; }
      }
      if (els.length && !arrived) { arrived = true; bring(els[0]); }
      const port = sheet() ? { ...screen, b: H - ch - 4 } : screen;
      const visible = (e: Element) => { const sc = scroller(e); return cut(boxOf(e), sc ? cut(boxOf(sc), port) : port); };
      ringed = els.map((e) => cut(grow(visible(e), PAD), grow(port, -3))).filter((b, i) => seen(b) && seen(visible(els[i])));
      // a recalculation can change the page height and push the control out of view: bring it back
      if (els.length && !ringed.length && frame % 20 === 0) bring(els[0]);
      const also = (s.also ?? []).map((q) => document.querySelector(q)).filter((e): e is Element => !!e).map(visible).filter(seen);
      holes = [...also, ...ringed];
    }
    // ---- card position
    let x = 0, y = 0;
    if (s && !sheet()) {
      const a = ringed[0];
      if (!a) { x = EDGE; y = H - ch - EDGE; } else if (s.overPanel) { const p = boxOf(document.getElementById('panelScroll')!); x = clamp(p.l + GAP, EDGE, W - cw - EDGE); y = clamp(p.t + GAP, EDGE, H - ch - EDGE); } else {
        const sum = s.also?.includes('#summary') ? boxOf(document.getElementById('summary')!).b + EDGE : EDGE;
        const fits = { left: a.l >= cw + GAP + EDGE, right: W - a.r >= cw + GAP + EDGE, below: H - a.b >= ch + GAP + EDGE, above: a.t >= ch + GAP + EDGE };
        const order = (a.b < H * 0.35 ? ['below', 'right', 'left'] : ['left', 'right', 'below', 'above']) as (keyof typeof fits)[];
        let side = order.find((k) => fits[k]);
        if (!side) {
          // nothing fits (a wide, tall report section): show its top part and sit below it
          side = 'below';
          const bottom = Math.max(a.t + 60, H - ch - GAP - EDGE);
          holes = holes.map((b) => (b === a ? { ...b, b: bottom } : b));
          ringed = ringed.map((b, i) => (i === 0 ? { ...b, b: bottom } : b));
        }
        const r = ringed[0];
        if (side === 'left' || side === 'right') { x = side === 'left' ? r.l - cw - GAP : r.r + GAP; y = clamp(r.t, Math.max(EDGE, Math.min(sum, H - ch - EDGE)), H - ch - EDGE); }
        else { x = clamp((r.l + r.r - cw) / 2, EDGE, W - cw - EDGE); y = side === 'below' ? r.b + GAP : r.t - ch - GAP; y = clamp(y, EDGE, H - ch - EDGE); }
      }
    }
    const key = JSON.stringify([at, W, H, holes, ringed, Math.round(x), Math.round(y)]);
    if (key === lastLayout) return;
    lastLayout = key;
    // holes are cut with the even-odd rule, so one hole inside another would be filled again
    const cutouts = holes.filter((b, i) => !holes.some((o, j) => j !== i && inside(b, o) && !(inside(o, b) && j > i)));
    const path = `path(evenodd, "M0 0H${W}V${H}H0Z${cutouts.map((b) => roundRect(b, ringed.includes(b) ? 9 : 0)).join('')}")`;
    dim.style.clipPath = path;
    block.style.clipPath = s?.tryIt ? path : 'none';
    rings.innerHTML = ringed.map((b) => `<i style="left:${b.l}px;top:${b.t}px;width:${b.r - b.l}px;height:${b.b - b.t}px"></i>`).join('');
    card.style.transform = s && !sheet() ? `translate(${Math.round(x)}px, ${Math.round(y)}px)` : '';
  }

  // the dimmed area still scrolls the panel or report that holds the highlighted control
  block.addEventListener('wheel', (e) => {
    const t = step() && document.querySelector(step()!.target[0]); const sc = t && scroller(t);
    if (sc) sc.scrollBy({ top: e.deltaY, behavior: 'instant' });
  }, { passive: true });

  // -------------------------------------------------------------- keyboard
  const focusable = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), summary, canvas[tabindex]';
  function onKey(e: KeyboardEvent) {
    const inCard = card.contains(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      const pop = document.getElementById('termPop')!;
      if (!pop.hidden) pop.hidden = true; else close();
      return;
    }
    if (inCard && e.key === 'ArrowRight' && at !== DONE) { e.preventDefault(); next(); return; }
    if (inCard && e.key === 'ArrowLeft' && at! > WELCOME) { e.preventDefault(); go(at! - 1); return; }
    if (document.activeElement === card && e.key === 'Enter') { e.preventDefault(); if (at === DONE) close(); else next(); return; }
    if (e.key === 'Tab') {
      // keep focus in the card, plus the highlighted control when the step invites using it
      const s = step();
      const zones = [card, ...(s?.tryIt ? s.target.map((q) => document.querySelector<HTMLElement>(q)).filter((x): x is HTMLElement => !!x) : [])];
      const list = zones.flatMap((z) => [...z.querySelectorAll<HTMLElement>(focusable)]).filter((x) => x.checkVisibility());
      if (!list.length) return;
      e.preventDefault();
      const i = list.indexOf(document.activeElement as HTMLElement);
      list[(i + (e.shiftKey ? -1 : 1) + list.length + (i < 0 && e.shiftKey ? 1 : 0)) % list.length].focus();
    }
  }

  return {
    start,
    close: () => close(),
    /** Opens the tour on a first visit only. */
    startIfNew() { if (!readRecord()) start(); },
    isOpen: () => at !== null,
    stepId: () => (at === null ? null : at === WELCOME ? 'welcome' : at === DONE ? 'done' : STEPS[at].id),
  };
}
