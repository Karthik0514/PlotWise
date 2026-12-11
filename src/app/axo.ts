/**
 * Axonometric line drawing of stacked floor plates → SVG string (pure; no DOM).
 * Used for the landing hero, the concept cards and the printable report. It draws exactly the
 * polygons it is given (engine output); it never simplifies or invents geometry.
 *
 * Coordinates: local metres (x east, y north, z up). The viewer stands in direction `azimuth`
 * (radians, 0 = east, π/2 = north) and looks down at `elevation`.
 */
export type XY = number[];
export interface AxoFloor { base: number; top: number; polygons: XY[][][]; part?: string }
export interface AxoPalette { top: string; wallA: string; wallB: string; stroke: string }
export interface AxoOptions {
  width: number;
  height: number;
  azimuth: number;
  elevation?: number;
  padding?: number;
  ring?: XY[];
  footprint?: XY[][][];
  envelope?: AxoFloor[];
  palettes?: Record<string, AxoPalette>;
  /** Draw every n-th envelope floor outline (1 = all). */
  envelopeEvery?: number;
  strokeWidth?: number;
  title?: string;
  className?: string;
  /** Fixed metres→pixels scale (to draw several drawings at the same scale); default fits the view. */
  scale?: number;
}

export const AXO_DEFAULT_PALETTE: Record<string, AxoPalette> = {
  podium: { top: '#f4f1ea', wallA: '#c9c2b4', wallB: '#ddd7cb', stroke: '#3d3a33' },
  tower: { top: '#fbfaf6', wallA: '#4d6283', wallB: '#9aaac0', stroke: '#1b2433' },
  slab: { top: '#fbfaf6', wallA: '#4d6283', wallB: '#9aaac0', stroke: '#1b2433' },
  courtyard: { top: '#f6faf7', wallA: '#4f7568', wallB: '#9dbbb0', stroke: '#1d3029' },
  'lower tier': { top: '#fbfaf6', wallA: '#7c8da6', wallB: '#bcc7d6', stroke: '#1b2433' },
  'middle tier': { top: '#fbfaf6', wallA: '#627695', wallB: '#a9b7ca', stroke: '#1b2433' },
  'upper tier': { top: '#fbfaf6', wallA: '#4d6283', wallB: '#9aaac0', stroke: '#1b2433' },
  default: { top: '#fbfaf6', wallA: '#4d6283', wallB: '#9aaac0', stroke: '#1b2433' },
};

const signed = (r: XY[]) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function inRing(p: XY, r: XY[]) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}
const centroid = (r: XY[]): XY => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

export function axoSvg(floors: AxoFloor[], o: AxoOptions): string {
  const el = o.elevation ?? Math.PI / 6;
  const f = [Math.cos(o.azimuth), Math.sin(o.azimuth)]; // towards the viewer
  const rt = [-f[1], f[0]]; // screen right
  const se = Math.sin(el), ce = Math.cos(el);
  const P = (x: number, y: number, z: number): XY => [x * rt[0] + y * rt[1], (x * f[0] + y * f[1]) * se - z * ce];
  const near = (x: number, y: number) => x * f[0] + y * f[1];
  const pal = { ...AXO_DEFAULT_PALETTE, ...(o.palettes ?? {}) };
  const sw = o.strokeWidth ?? 0.6;

  // ---- components: a polygon belongs to the column of the lower polygon containing its centroid
  type Item = { floor: AxoFloor; poly: XY[][]; comp: number };
  const items: Item[] = [];
  const comps: { ground: XY[]; near: number }[] = [];
  for (const fl of [...floors].sort((a, b) => a.base - b.base)) {
    for (const poly of fl.polygons) {
      if (!poly.length || poly[0].length < 3) continue;
      const c = centroid(poly[0]);
      let comp = comps.findIndex((k) => inRing(c, k.ground));
      if (comp < 0) { comp = comps.length; comps.push({ ground: poly[0], near: near(c[0], c[1]) }); }
      items.push({ floor: fl, poly, comp });
    }
  }
  const order = comps.map((_, i) => i).sort((a, b) => comps[a].near - comps[b].near);

  // ---- collect drawing primitives (projected), then fit to the view box
  type Prim = { pts: XY[][]; fill: string; stroke: string; sw: number; opacity?: number; dash?: string; fillRule?: boolean };
  const ground: Prim[] = [], body: Prim[] = [], cage: Prim[] = [];
  if (o.ring) ground.push({ pts: [o.ring.map((p) => P(p[0], p[1], 0))], fill: '#ece8df', stroke: '#1b2433', sw: sw * 1.6 });
  if (o.footprint) for (const poly of o.footprint) ground.push({ pts: poly.map((r) => r.map((p) => P(p[0], p[1], 0))), fill: 'none', stroke: '#b5652b', sw: sw * 1.1, dash: '3 2.5' });

  // light from the upper left of the screen: walls facing screen-left are lighter
  for (const ci of order) {
    for (const it of items.filter((x) => x.comp === ci)) {
      const pp = pal[it.floor.part ?? 'default'] ?? pal.default;
      const { base: z0, top: z1 } = it.floor;
      const walls: { n: number; prim: Prim }[] = [];
      for (const ring0 of it.poly) {
        const ring = ring0.length > 1 && ring0[0][0] === ring0[ring0.length - 1][0] && ring0[0][1] === ring0[ring0.length - 1][1] ? ring0.slice(0, -1) : ring0;
        const outer = ring === it.poly[0] || ring0 === it.poly[0];
        const ccw = signed(ring) > 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          let nx = b[1] - a[1], ny = -(b[0] - a[0]); // outward for a CCW outer ring
          if (ccw !== outer) { nx = -nx; ny = -ny; }
          const L = Math.hypot(nx, ny);
          if (!L) continue;
          const facing = (nx * f[0] + ny * f[1]) / L;
          if (facing <= 1e-6) continue;
          const side = (nx * rt[0] + ny * rt[1]) / L; // −1 = faces screen-left
          walls.push({
            n: near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2),
            prim: { pts: [[P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)]], fill: side < 0 ? pp.wallB : pp.wallA, stroke: pp.stroke, sw: sw * 0.45 },
          });
        }
      }
      walls.sort((x, y) => x.n - y.n);
      for (const w of walls) body.push(w.prim);
      body.push({ pts: it.poly.map((r) => r.map((p) => P(p[0], p[1], z1))), fill: pp.top, stroke: pp.stroke, sw, fillRule: true });
    }
  }
  if (o.envelope) {
    const every = Math.max(1, o.envelopeEvery ?? 1);
    const env = o.envelope;
    env.forEach((fl, i) => {
      if (i % every !== 0 && i !== env.length - 1) return;
      for (const poly of fl.polygons) cage.push({ pts: poly.map((r) => r.map((p) => P(p[0], p[1], fl.top))), fill: 'none', stroke: '#b5652b', sw: sw * 0.8, opacity: 0.55 });
    });
  }

  const all = [...ground, ...body, ...cage].flatMap((p) => p.pts.flat());
  if (!all.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" class="${o.className ?? ''}"></svg>`;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = o.padding ?? 12;
  const k = o.scale ?? Math.min((o.width - 2 * pad) / Math.max(1e-9, x1 - x0), (o.height - 2 * pad) / Math.max(1e-9, y1 - y0));
  const ox = (o.width - (x1 - x0) * k) / 2 - x0 * k;
  const oy = o.scale ? o.height - pad - y1 * k : (o.height - (y1 - y0) * k) / 2 - y0 * k;
  const d = (pts: XY[][]) => pts.map((r) => 'M' + r.map((p) => `${(p[0] * k + ox).toFixed(1)} ${(p[1] * k + oy).toFixed(1)}`).join('L') + 'Z').join('');
  const path = (p: Prim) => `<path d="${d(p.pts)}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="${p.sw}" stroke-linejoin="round"${p.fillRule ? ' fill-rule="evenodd"' : ''}${p.opacity != null ? ` opacity="${p.opacity}"` : ''}${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" role="img"${o.className ? ` class="${o.className}"` : ''}>${o.title ? `<title>${o.title.replace(/[<&]/g, '')}</title>` : ''}`
    + `<g class="axo-ground">${ground.map(path).join('')}</g><g class="axo-cage">${cage.map(path).join('')}</g><g class="axo-body">${body.map(path).join('')}</g></svg>`;
}

/** Viewer azimuth for a 3/4 view of the frontage: outward normal of the front edge, turned by `turn` rad. */
export function frontAzimuth(frontDir: XY, ccw = true, turn = -0.55): number {
  const [dx, dy] = frontDir;
  const nx = ccw ? dy : -dy, ny = ccw ? -dx : dx;
  return Math.atan2(ny, nx) + turn;
}

/** UTM floors → local metres around `origin`. */
export function toLocal<F extends { base: number; top: number; polygons: number[][][][] }>(floors: F[], origin: XY, part?: (f: F) => string | undefined): AxoFloor[] {
  return floors.map((f) => ({ base: f.base, top: f.top, part: part?.(f), polygons: f.polygons.map((poly) => poly.map((r) => r.map((p) => [p[0] - origin[0], p[1] - origin[1]]))) }));
}
