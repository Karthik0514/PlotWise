// Display labels shared by the workspace and the report (no logic, no DOM).
import type { RuleStatus } from '../engine/rules/types';
import type { CheckStatus } from '../engine/concepts';

export const ROAD_EN: [string, string][] = [['รัชดาภิเษก', 'Ratchadaphisek'], ['พระรามที่ 4', 'Rama IV'], ['พระรามที่ 3', 'Rama III'], ['สุนทรโกษา', 'Sunthon Kosa'], ['ดวงพิทักษ์', 'Duang Phithak'], ['เกษมราษฎร์', 'Kasem Rat'], ['เกษมราษฏร์', 'Kasem Rat'], ['สุขุมวิท', 'Sukhumvit'], ['พระราม 4', 'Rama IV'], ['ริมทางรถไฟ', 'Rim Thang Rot Fai']];
/** English name for a BMA road name. A soi keeps its number (ซอยสุขุมวิท 22 → Soi Sukhumvit 22), so
 *  it is never mistaken for the main road; unknown names stay in Thai. */
export const roadEn = (th: string): string | undefined => {
  const soi = th.match(/^ซอย\s*(สุขุมวิท|พระรามที่ 4|พระราม 4|รัชดาภิเษก)\s*(\d+)?/);
  if (soi) { const base = ROAD_EN.find(([k]) => soi[1].includes(k) || k.includes(soi[1]))?.[1]; return base ? `Soi ${base}${soi[2] ? ` ${soi[2]}` : ''}` : undefined; }
  if (th.startsWith('ซอย')) return undefined;
  return ROAD_EN.find(([k]) => th.includes(k))?.[1];
};
export const roadLabel = (th: string) => { const en = roadEn(th); return en ? `${en} (${th})` : th; };
export const roadShort = (th: string) => roadEn(th) ?? th;
/** A road width for display, at most 2 decimals (the BMA data holds 40.800000000000004). Never used in a calculation. */
export const widthText = (w: number) => String(Number(w.toFixed(2)));

export const SOURCES: Record<string, { name: string; url: string }> = {
  CP56: { name: 'Bangkok Comprehensive Plan 2013 (กฎกระทรวงผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖), ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf' },
  R33: { name: 'Ministerial Regulation No. 33 (1992) as amended, ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf' },
  R55: { name: 'Ministerial Regulation No. 55 (2000) as amended to No. 68, ASA consolidation', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68.pdf' },
};
export const sourceKey = (s: string) => (s.includes('ผังเมือง') ? 'CP56' : s.includes('๓๓') ? 'R33' : 'R55');
export const STATUS_LABEL: Record<RuleStatus, [string, string]> = {
  CONFIRMED: ['Confirmed', 'Read in the legal text and cross-checked by a second independent route.'],
  SOURCED: ['Sourced — verify', 'Read in one copy of the legal text only; not yet cross-checked.'],
  INTERPRETATION: ['Interpretation', 'Our reading where the text is silent or ambiguous.'],
};
export const RULE_SHORT: Record<string, string> = {
  'P-FAR': 'Floor area ratio 7 : 1', 'P-USE': 'Condo size vs road width', 'B-R1': 'Road access for large buildings', 'P-ROAD36': 'What counts as "on a road"',
  'P-STN37': 'How station distance is measured', 'P-OSR': 'Open space — Comprehensive Plan', 'B-OS': 'Open space 30 % — high-rise', 'B-OS55': 'Open space — low-rise',
  'B-S1': '6 m setback from boundaries', 'B-S2': 'Fire-engine route', 'B-H1': 'Height from road width', 'P-USE-O': 'Office size vs road width',
};
export const CHECK_LABEL: Record<CheckStatus, string> = { pass: 'Pass', fail: 'Fail', assumed: 'Pass, assumed', unverified: 'Not checked' };
