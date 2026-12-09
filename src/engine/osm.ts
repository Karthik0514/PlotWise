/** Pure helpers for OSM-derived context data (used by scripts/bake-context.ts and tests). */

/** Storey height used to turn building:levels into metres — assumption A-LEVELH. */
export const LEVEL_HEIGHT_M = 3.2;
/** Untagged buildings get this many storeys — assumption A-HEIGHT-EST (an estimate, not data). */
export const DEFAULT_LEVELS = 2;

export type HeightSource = 'tag:height' | 'tag:building:levels' | 'estimated';

/** "45", "45 m", "45.5 metres" → 45 / 45.5. Other units (feet etc.) → null (not guessed). */
export function parseHeight(v: string | undefined | null): number | null {
  if (!v) return null;
  const m = v.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(m|meters?|metres?)?$/i);
  return m ? +m[1] : null;
}

export function heightOf(t: Record<string, string>): { height: number; source: HeightSource; levels: number | null } {
  const lvRaw = t['building:levels'] ? parseFloat(t['building:levels']) : NaN;
  const lv = Number.isFinite(lvRaw) && lvRaw > 0 ? lvRaw : null;
  const h = parseHeight(t.height);
  if (h != null && h > 0) return { height: h, source: 'tag:height', levels: lv };
  if (lv != null) return { height: lv * LEVEL_HEIGHT_M, source: 'tag:building:levels', levels: lv };
  return { height: DEFAULT_LEVELS * LEVEL_HEIGHT_M, source: 'estimated', levels: null };
}

/**
 * Road-name key for joining OSM to BMA: drops bracketed alternative names, a leading
 * "ถนน"/"ซอย", whitespace; folds ฏ→ฎ (BMA spells ถนนเกษมราษฏร์, OSM ถนนเกษมราษฎร์).
 */
export function foldName(s: string | null | undefined): string {
  return (s ?? '').replace(/\(.*?\)/g, '').trim().replace(/^(ถนน|ซอย)/, '').replace(/ฏ/g, 'ฎ').replace(/\s+/g, '');
}
