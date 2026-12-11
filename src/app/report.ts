/**
 * Developer summary / printable report. Built from the same model the workspace shows; it adds no
 * figure of its own. Unverified items are labelled as such, never as confirmed.
 */
import type { Model } from './main';
import type { Concept } from '../engine/concepts';
import type { Flag } from '../engine/rules/types';
import { RULES } from '../engine/rules/catalog';
import { LIMIT_NAME, limitRows } from './insights';
import { TRADEOFF, CHECK_EXPLAIN } from './explain';
import { SOURCES, sourceKey, STATUS_LABEL, RULE_SHORT, CHECK_LABEL, widthText } from './labels';
import { icon, LOGO } from './icons';

const fmt = (x: number, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const le = (i: boolean) => (i ? '≤' : '<');

export interface ReportInput {
  model: Model;
  siteName: string;
  siteFeat?: { properties: any };
  settings: { gapMode: string; stationBoundary: string; floorHeight: number; road: string; rowSource: string };
  conceptAxo: (m: Model, c: Concept, w: number, h: number, every?: number) => string;
  envelopeAxo: (m: Model, w: number, h: number) => string;
  ruleApplied: (id: string, m: Model) => string;
  whyShare: (c: Concept, permitted: number) => string;
  roadShort: (th: string) => string;
  flags: Flag[];
}

const ORDER = ['P-FAR', 'P-USE', 'B-R1', 'P-ROAD36', 'P-STN37', 'P-OSR', 'B-OS', 'B-OS55', 'B-S1', 'B-S2', 'B-H1'];

export function renderReport(r: ReportInput): string {
  const m = r.model, p = m.permit, env = m.env!, cs = m.concepts!, alt = cs.slice(2), altFit = alt.filter((c) => c.floors.length > 0);
  const side = m.roadId ? m.a.frontage.bestByRoad[m.roadId] : undefined;
  const st = m.a.stations[0];
  const today = new Date().toISOString().slice(0, 10);
  const bind = p.binding.map((b) => LIMIT_NAME[b] ?? b).join(' and ');
  const prov = (k: string, t: string) => `<span class="rp-prov p-${k}">${esc(t)}</span>`;
  const statusTxt = (s: keyof typeof STATUS_LABEL) => `<span class="rp-prov p-${s.toLowerCase()}">${STATUS_LABEL[s][0]}</span>`;
  return `
  <div class="rp-bar no-print">
    <div class="rp-bar-l">${LOGO}<b>PlotWise</b><span>Feasibility summary</span></div>
    <div class="rp-bar-r"><button type="button" class="btn" id="rpPrint">${icon('print')}Print or save as PDF</button><button type="button" class="btn ghost" id="rpClose">${icon('close')}Close</button></div>
  </div>
  <article class="rp-page">
    <header class="rp-head">
      <div class="rp-brand">${LOGO}<span>PlotWise</span></div>
      <div class="rp-meta">Condominium feasibility summary · generated ${today} · data snapshot 2026-12-09</div>
      <h1>${esc(r.siteName)}</h1>
      <p class="rp-lede">Permitted floor area <b>${le(p.permittedInclusive)} ${fmt(p.permitted)} m²</b>, limited by <b>${esc(bind)}</b>. The permitted envelope allows ${env.floors.length} floors up to ${fmt(env.maxTop, 1)} m; ${cs.some((c) => c.gfa) ? `the largest of the massing concepts that fit reaches ${fmt(Math.max(...cs.map((c) => c.gfa)))} m²` : 'no massing concept fits on the plot'}.</p>
      <p class="rp-warn">${icon('alert')}Feasibility estimate, not a permit determination. Plot outlines are OpenStreetMap land-use outlines, not surveyed title-deed parcels. Verify with a licensed architect and the BMA before relying on any figure.</p>
      ${m.overlap ? `<p class="rp-warn">${icon('alert')}<span><b>Provisional: the plot overlaps the road right-of-way.</b> Your drawn plot overlaps the mapped road right-of-way. Public road land may have been included in the plot. Verify the legal property boundary before relying on this result. About ${fmt(m.overlap.area!)} m² of the ${fmt(m.drawn.area)} m² outline lies inside ${esc([...new Set(m.overlap.roads.map((x) => r.roadShort(x.roadName)))].join(' and '))}; every figure here uses only the ${fmt(m.a.plot.area)} m² outside it. Neither the BMA road map nor the outline is a surveyed legal boundary.</span></p>` : ''}
    </header>

    <section class="rp-kpis">
      <div><span>Plot area</span><b>${fmt(m.a.plot.area)} m²</b><small>${fmt(m.a.plot.area / 1600, 2)} rai · ${m.overlap ? 'outside the mapped road, provisional' : 'measured from outline'}</small></div>
      <div class="hl"><span>Permitted floor area</span><b>${le(p.permittedInclusive)} ${fmt(p.permitted)} m²</b><small>${m.overlap ? 'provisional · ' : ''}limited by ${esc(bind)}</small></div>
      <div><span>Envelope</span><b>${env.floors.length} floors · ${fmt(env.maxTop, 1)} m</b><small>${fmt(env.capacity)} m² of plates</small></div>
      <div><span>FAR ceiling</span><b>${fmt(p.theoreticalMax)} m²</b><small>7 × plot area</small></div>
    </section>

    <h2>1. Site and zoning</h2>
    <table class="rp-t">
      <tr><td>Plot</td><td>${fmt(m.drawn.area)} m² as drawn, ${m.drawn.vertexCount} corners, perimeter ${fmt(m.drawn.perimeter, 1)} m</td><td>${prov('measured', 'Measured')} ${r.siteFeat ? prov('unverified', 'OSM outline, not a parcel') : prov('user', 'Drawn by user')}</td></tr>
      ${m.overlap ? `<tr><td>Inside the mapped road</td><td>${fmt(m.overlap.area!)} m² not counted${m.overlap.parts > 1 ? `, nor ${fmt(m.overlap.cutOffArea)} m² on the other side of the road` : ''}; ${fmt(m.a.plot.area)} m² used</td><td>${prov('unverified', 'Provisional')}</td></tr>` : ''}
      <tr><td>Zone</td><td>${m.zone.status === 'inside' ? `${esc(m.zone.subzone ?? '')} — FAR ${m.zone.far}, open space ${m.zone.osr} %` : `P.3 assumed — ${m.zone.status === 'partial' ? 'plot crosses the edge of the loaded zoning data' : 'outside the loaded zoning data'}`}</td><td>${m.zone.status === 'inside' ? prov('mapped', 'BMA zoning data') : prov('unverified', 'Not confirmed')}</td></tr>
      <tr><td>Access road</td><td>${esc(r.roadShort(m.roadName))}, right-of-way ${widthText(m.rowWidth)} m${m.rowSource === 'user' ? ` (BMA value ${widthText(m.bmaWidth)} m)` : ''}</td><td>${m.rowSource === 'user' ? prov('user', 'User-entered width') : prov('mapped', 'BMA width')}</td></tr>
      <tr><td>Road frontage</td><td>${side ? `${fmt(side.length, 1)} m` : `0 m — plot edge ${fmt(m.gap, 1)} m from the road's right-of-way edge`}${m.overlap && side ? ' along the mapped road edge' : ''}</td><td>${m.overlap ? prov('unverified', 'Provisional') : prov('measured', 'Measured')}</td></tr>
      <tr><td>Nearest station</td><td>${st ? `${esc(st.name)}, ${fmt(st.distance)} m to the station point (${p.station.status} 500 m)` : 'none in data'}</td><td>${st ? prov('assumed', 'Station point, not platform edge') : ''}</td></tr>
    </table>
    ${m.stationIf && m.stationIf.changes ? `<p class="rp-note">${icon('branch')}Sensitivity: ${esc(m.stationIf.label)}, the permitted floor area would be ${le(m.stationIf.inclusive)} ${fmt(m.stationIf.permitted)} m².</p>` : ''}
    ${!side && m.frontIf && m.frontIf.changes ? `<p class="rp-note">${icon('branch')}Comparison: ${esc(m.frontIf.label)}, the permitted floor area would be ${le(m.frontIf.inclusive)} ${fmt(m.frontIf.permitted)} m².</p>` : ''}

    <h2>2. How the permitted floor area is reached</h2>
    <table class="rp-t rp-keep">
      <thead><tr><th>Limit</th><th>Value here</th><th>Why</th></tr></thead>
      ${limitRows(p).map((l) => `<tr${l.binding ? ' class="bind"' : ''}><td>${esc(l.name)} <code>${l.ruleId}</code></td><td class="n">${l.maxGfa == null ? 'no cap' : `${le(l.inclusive)} ${fmt(l.maxGfa)} m²`}</td><td>${esc(l.reason)}${l.binding ? ' — <b>limiting</b>' : ''}</td></tr>`).join('')}
      <tr class="tot"><td colspan="2">Permitted (smallest)</td><td class="n"><b>${le(p.permittedInclusive)} ${fmt(p.permitted)} m²</b></td></tr>
    </table>

    <section data-rp="rules">
    <h2>3. Key restrictions</h2>
    <table class="rp-t rp-rules">
      <thead><tr><th>Rule</th><th>Applied here</th><th>Status</th><th>Source</th></tr></thead>
      ${ORDER.map((id) => { const rr = RULES[id]; if (!rr) return ''; return `<tr><td><b>${esc(RULE_SHORT[id] ?? rr.title)}</b><br><span class="th" lang="th">${esc(rr.thai)}</span></td><td>${r.ruleApplied(id, m)}</td><td>${statusTxt(rr.status)}</td><td><code>${id}</code><br>${esc(rr.clause)}<br><a href="${SOURCES[sourceKey(rr.source)].url}">${esc(sourceKey(rr.source))}</a></td></tr>`; }).join('')}
    </table>
    </section>

    <h2>4. Permitted envelope</h2>
    <div class="rp-two">
      <figure>${r.envelopeAxo(m, 360, 300)}<figcaption>Computed floor plates; dashed line = 6 m setback.</figcaption></figure>
      <table class="rp-t">
        <tr><td>Floors</td><td>${env.floors.length} × ${env.floorHeight} m, up to ${fmt(env.maxTop, 1)} m</td></tr>
        <tr><td>Stopped by</td><td>${{ 'road-plane': 'height-from-road-width rule (B-H1)', 'height-cap': `height cap ${p.heightCap ? `${le(p.heightCap.inclusive)} ${p.heightCap.value} m` : ''}`, 'empty-footprint': 'setbacks leave no footprint', 'max-height': '400 m safety limit' }[env.stoppedBy]}</td></tr>
        <tr><td>Footprint after setbacks</td><td>${fmt(env.footprint.area)} m²</td></tr>
        <tr><td>Plate capacity</td><td>${fmt(env.capacity)} m² (${env.capacity > p.permitted ? 'more than permitted — floor-area rule binds' : 'less than permitted — geometry binds'})</td></tr>
        <tr><td>Verification</td><td>${env.verified ? 'every plate corner re-checked against setback and road-height rule' : 'FAILED — do not rely on this envelope'}</td></tr>
        <tr><td>Roads for height rule</td><td>${env.farEdges.map((f) => `${esc(r.roadShort(f.road))} (${widthText(f.rowWidth)} m)`).join(', ') || '—'}</td></tr>
      </table>
    </div>

    <div class="rp-break"></div>
    <h2>5. Concepts</h2>
    <p class="rp-small">Massing studies, not designs: no cores, units, structure or parking. Floor area = gross plate area (A-GFA).</p>
    <div class="rp-concepts">
      ${cs.slice(0, 2).map((c) => { const items = m.checks![c.id]; return `<section class="rp-c">
        <div class="rp-c-h"><span class="rp-id">${c.id}</span><b>${esc(c.name)}</b></div>
        ${!c.floors.length ? `<p class="rp-small">${esc(c.notes.join(' '))}</p></section>` : `<figure>${r.conceptAxo(m, c, 300, 260, 4)}</figure>
        <div class="rp-c-k"><div><span>Floor area</span><b>${fmt(c.gfa)} m²</b></div><div><span>Of permitted</span><b>${fmt((100 * c.gfa) / p.permitted, 1)} %</b></div><div><span>Storeys · height</span><b>${c.storeys} · ${fmt(c.height, 1)} m</b></div><div><span>Ground covered</span><b>${fmt(c.coverage)} m²</b></div></div>
        <p class="rp-small">${esc(c.description)} It ${esc(r.whyShare(c, p.permitted))}</p>
        <table class="rp-t rp-ck">${items.map((x) => `<tr><td><span class="rp-ck-s s-${x.status}">${CHECK_LABEL[x.status]}</span></td><td><b>${esc(x.label)}</b><br><span class="rp-small">${esc(x.detail)}${x.status === 'unverified' || x.status === 'assumed' ? (CHECK_EXPLAIN[x.id]?.verify ? ` To verify: ${esc(CHECK_EXPLAIN[x.id].verify!)}` : '') : ''}</span></td></tr>`).join('')}</table>
      </section>`}`; }).join('')}
    </div>

    <div class="rp-break"></div>
    <section data-rp="alternatives">
    <h2>Further strategies</h2>
    <div class="rp-concepts rp-alt">
      ${alt.map((c) => `<section class="rp-c">
        <div class="rp-c-h"><span class="rp-id">${c.id}</span><b>${esc(c.name)}</b></div>
        ${!c.floors.length ? `<p class="rp-small"><b>Unavailable.</b> ${esc(c.notes.join(' '))}</p>` : `<figure>${r.conceptAxo(m, c, 300, 220, 4)}</figure>
        <p><b>${fmt(c.gfa)} m²</b> · ${fmt((100 * c.gfa) / p.permitted, 0)} % of permitted · ${c.storeys} storeys, ${fmt(c.height, 1)} m · ${fmt(c.coverage)} m² ground</p>
        <p class="rp-small">${esc(c.description)} It ${esc(r.whyShare(c, p.permitted))}</p>
        <p class="rp-small"><b>Good for.</b> ${esc(TRADEOFF[c.id].good)} <b>Trade-off.</b> ${esc(TRADEOFF[c.id].cost)}</p>`}
      </section>`).join('')}
    </div>
    ${altFit.length ? `<div class="rp-keep"><h3>Checklist for the further strategies</h3>
    <table class="rp-t rp-ck rp-matrix"><thead><tr><th>Check</th>${altFit.map((c) => `<th>${c.id}</th>`).join('')}</tr></thead>
      ${[...new Map(altFit.flatMap((c) => m.checks![c.id].map((x) => [x.id, x.label] as const)))].map(([id, label]) => `<tr><td>${esc(label)}</td>${altFit.map((c) => { const x = m.checks![c.id].find((y) => y.id === id); return `<td>${x ? `<span class="rp-ck-s s-${x.status}">${CHECK_LABEL[x.status]}</span>` : '—'}</td>`; }).join('')}</tr>`).join('')}
    </table><p class="rp-small">What each check means and what to verify is the same as for concepts A and B. Distances between towers and across the court are design choices (A-SEP).</p></div>` : ''}
    </section>

    <div class="rp-break"></div>
    <section data-rp="assumptions">
    <h2>6. Assumptions and unresolved items</h2>
    <table class="rp-t">${r.flags.map((f) => `<tr><td><code>${esc(f.id)}</code></td><td>${f.kind === 'unresolved' ? 'Unresolved' : f.kind === 'missing-input' ? 'Missing input' : 'Assumption'}</td><td>${esc(f.message)}</td></tr>`).join('')}</table>
    <p class="rp-small">Settings used: plot-to-road gap ${r.settings.gapMode === 'assume-zero' ? 'treated as mapping error (conservative)' : 'used as mapped'}; 500 m boundary ${r.settings.stationBoundary}; floor-to-floor ${r.settings.floorHeight} m; access road ${r.settings.road === 'auto' ? 'chosen automatically' : 'chosen by user'}.</p>
    </section>

    <h2>7. Data sources and limits</h2>
    <ul class="rp-list">
      <li>Road right-of-way widths and zoning: Bangkok Metropolitan Administration GIS (ROAD_BMA; zoning sub-zone P.3-27 only), snapshot 2026-12-09.</li>
      <li>Plot outlines, buildings and stations: OpenStreetMap contributors (ODbL), snapshot 2026-12-09. About 96 % of surrounding buildings have no height data.</li>
      <li>Legal text: ${Object.values(SOURCES).map((s) => esc(s.name)).join('; ')}. Read from Association of Siamese Architects consolidations; the Royal Gazette site refused automated access.</li>
      <li>Not checked: parking, unit mix, cores, structure, building separation, fire-code details, EIA thresholds, airport or other height controls.</li>
    </ul>
    <footer class="rp-foot">PlotWise · feasibility estimate, not a permit approval · ${today}</footer>
  </article>`;
}
