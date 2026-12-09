/**
 * Zone พ.3 rule data with citations. Values and tags mirror docs/RESEARCH.md.
 * CP56 = กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖ (Royal Gazette 130/41ก, 16 May 2013).
 */
import type { Flag, RoadTierWidth, RuleRef } from './types';

const CP56 = 'กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖ (ราชกิจจานุเบกษา ๑๓๐/๔๑ก)';
const R33 = 'กฎกระทรวง ฉบับที่ ๓๓ (พ.ศ. ๒๕๓๕) แก้ไขโดย ฉบับที่ ๕๐ (พ.ศ. ๒๕๔๐)';
const R55 = 'กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) แก้ไขถึง ฉบับที่ ๖๘ (พ.ศ. ๒๕๖๓)';

export const ZONE_P3 = {
  code: 'พ.3',
  far: 7,
  osrPercent: 4.5,
  permeableShareOfOpenSpace: 0.5,
} as const;

export const RULES: Record<string, RuleRef> = {
  'P-FAR': {
    id: 'P-FAR', title: 'Floor area ratio ≤ 7:1', clause: 'CP56 ข้อ ๒๐ (๑)',
    thai: 'มีอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินไม่เกิน ๗ : ๑', source: CP56, status: 'CONFIRMED',
  },
  'P-OSR': {
    id: 'P-OSR', title: 'Open space ≥ 4.5 % of total floor area; ≥ 50 % of it permeable', clause: 'CP56 ข้อ ๒๐ (๒)',
    thai: 'อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวมไม่น้อยกว่าร้อยละสี่จุดห้า … พื้นที่น้ำซึมผ่านได้ … ไม่น้อยกว่าร้อยละห้าสิบของพื้นที่ว่าง',
    source: CP56, status: 'CONFIRMED',
  },
  'P-USE': {
    id: 'P-USE', title: 'Condo > 5,000 m² needs 16 m road; > 10,000 m² needs 30 m road; or ≤ 500 m from a station',
    clause: 'CP56 ข้อ ๒๐ (๙)',
    thai: 'อาคารอยู่อาศัยรวมที่มีพื้นที่อาคารรวมเกิน ๕,๐๐๐ ตารางเมตร เว้นแต่ … เขตทางไม่น้อยกว่า ๑๖ เมตร … ๓๐ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตรจากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน',
    source: CP56, status: 'CONFIRMED',
  },
  'P-USE-O': {
    id: 'P-USE-O', title: 'Office > 5,000 m² business area needs 16 m road; > 10,000 m² needs 30 m; or ≤ 500 m from a station',
    clause: 'CP56 ข้อ ๒๐ (๑๑)', thai: 'สำนักงานที่มีพื้นที่ประกอบการเกิน ๕,๐๐๐ ตารางเมตร เว้นแต่ …',
    source: CP56, status: 'SOURCED',
  },
  'P-ROAD36': {
    id: 'P-ROAD36', title: 'What "on a road of width X" requires (frontage, connecting roads, distance)', clause: 'CP56 ข้อ ๓๖ (แก้คำผิด ๙ ต.ค. ๒๕๕๖)',
    thai: 'ที่ดินแปลงใดแปลงหนึ่งซึ่งมีด้านใดด้านหนึ่งกว้างไม่น้อยกว่า … ติดถนนสาธารณะซึ่งใช้เป็นทางเข้าออก … ยาวต่อเนื่องกันโดยตลอดจนไปเชื่อมต่อกับถนนสาธารณะอื่น …',
    source: CP56, status: 'SOURCED',
  },
  'P-STN37': {
    id: 'P-STN37', title: 'Station distance measured from the platform edge', clause: 'CP56 ข้อ ๓๗',
    thai: 'ให้วัดระยะจากแนวเขตชานชาลาสถานีรถไฟฟ้าขนส่งมวลชน', source: CP56, status: 'SOURCED',
  },
  'B-R1': {
    id: 'B-R1', title: 'High-rise / ≥ 10,000 m²: 12 m frontage on road ≥ 10 m (≤ 30,000 m²) or ≥ 18 m (> 30,000 m²)',
    clause: 'Reg. 33 ข้อ ๒',
    thai: 'ต้องมีด้านหนึ่งด้านใดของที่ดินนั้นยาวไม่น้อยกว่า 12.00 เมตร ติดถนนสาธารณะที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร … 18.00 เมตร',
    source: R33, status: 'CONFIRMED',
  },
  'B-OS': {
    id: 'B-OS', title: 'High-rise / special-large open space ≥ 30 % of site (residential), 10 % (other)', clause: 'Reg. 33 ข้อ ๖',
    thai: 'ที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร', source: R33, status: 'CONFIRMED',
  },
  'B-OS55': {
    id: 'B-OS55', title: 'Residential open space ≥ 30 % of the largest floor area (non-high-rise)', clause: 'Reg. 55 ข้อ ๓๓ (๑)',
    thai: 'ที่ว่างไม่น้อยกว่า 30 ใน 100 ส่วนของพื้นที่ชั้นที่มากที่สุดของอาคาร', source: R55, status: 'SOURCED',
  },
  'B-S1': {
    id: 'B-S1', title: 'High-rise / special-large: outermost part ≥ 6 m from other land and public roads (above and below ground)',
    clause: 'Reg. 33 ข้อ ๔ (แก้ไขโดย Reg. 50)',
    thai: 'ส่วนที่เป็นขอบเขตนอกสุดของอาคารสูงหรืออาคารขนาดใหญ่พิเศษไม่ว่าจะอยู่ในระดับเหนือพื้นดินหรือต่ำกว่าระดับพื้นดิน ต้องห่างจากเขตที่ดินของผู้อื่นหรือถนนสาธารณะไม่น้อยกว่า 6.00 เมตร',
    source: R33, status: 'CONFIRMED',
  },
  'B-S2': {
    id: 'B-S2', title: 'High-rise: ≥ 6 m uncovered fire-engine road around the building', clause: 'Reg. 33 ข้อ ๓',
    thai: 'ต้องจัดให้มีถนนที่มีผิวการจราจรกว้างไม่น้อยกว่า 6.00 เมตร ที่ปราศจากสิ่งปกคลุมโดยรอบอาคาร',
    source: R33, status: 'CONFIRMED',
  },
  'B-H1': {
    id: 'B-H1', title: 'Height ≤ 2 × distance to the far side of the nearest road', clause: 'Reg. 55 ข้อ ๔๔',
    thai: 'ความสูงของอาคาร … ต้องไม่เกินสองเท่าของระยะราบ วัดจากจุดนั้นไปตั้งฉากกับแนวเขตด้านตรงข้ามของถนนสาธารณะที่อยู่ใกล้อาคารนั้นที่สุด',
    source: R55, status: 'SOURCED',
  },
};

/** Clause 36 tier conditions (read from the Gazette text; tag SOURCED). */
export const ROAD_TIERS: Record<RoadTierWidth, { minFrontage: number; connecting: [number, number]; maxDistance: number }> = {
  10: { minFrontage: 12, connecting: [10, 8], maxDistance: 200 },
  12: { minFrontage: 12, connecting: [12, 8], maxDistance: 200 },
  16: { minFrontage: 16, connecting: [16, 12], maxDistance: 300 },
  30: { minFrontage: 30, connecting: [30, 16], maxDistance: 500 },
};

export const USE_TIERS = { noRoadMax: 5000, tier16Max: 10000, stationRadius: 500 } as const;

export const BC = {
  highRiseHeight: 23, // ตั้งแต่ 23.00 เมตร
  specialLargeGfa: 10000, // ตั้งแต่ 10,000 ตารางเมตร
  r1Gfa: 30000, // ไม่เกิน 30,000 ตารางเมตร
  r1RoadSmall: 10,
  r1RoadLarge: 18,
  r1Frontage: 12,
  osResidential: 0.3,
  osOther: 0.1,
  os55Residential: 0.3,
} as const;

/** Flags — each one is documented in DECISIONS.md. */
export const FLAGS = {
  connecting: (tier: number): Flag => ({
    id: 'A-CONNECT', kind: 'assumption',
    message: `Connecting-road widths unknown: assumed to meet the ${tier} m tier (clause 36 / Reg. 33 ข้อ 2). Not verified.`,
  }),
  frontage: (): Flag => ({
    id: 'M-FRONTAGE', kind: 'missing-input',
    message: 'Frontage length not measured: road-tier and Reg. 33 access tests treated as NOT met (conservative).',
  }),
  boundary500: (b: string): Flag => ({
    id: 'A-500', kind: 'assumption',
    message: `Station distance is exactly 500 m. "ภายในระยะ ๕๐๐ เมตร" read as ${b === 'inclusive' ? '≤ 500 m (inclusive)' : '< 500 m (exclusive)'}. Interpretation, not settled law.`,
  }),
  platformProxy: (): Flag => ({
    id: 'A-PLATFORM', kind: 'assumption',
    message: 'Distance measured from a station node/entrance, not the platform edge required by clause 37.',
  }),
  noStation: (): Flag => ({
    id: 'M-STATION', kind: 'missing-input',
    message: 'No station distance: station exception not applied (conservative).',
  }),
  office: (): Flag => ({
    id: 'A6', kind: 'assumption',
    message: 'Office tiers use "พื้นที่ประกอบการ" (business area); treated as equal to total floor area.',
  }),
  permeable: (): Flag => ({
    id: 'A-PERMEABLE', kind: 'assumption',
    message: 'Permeable planting (≥ 50 % of open space) computed on the required minimum open space; the clause refers to the open space provided.',
  }),
  accessStrip: (): Flag => ({
    id: 'A-STRIP', kind: 'assumption',
    message: 'Reg. 33 ข้อ 2 also needs a 12 m-wide open access strip from the road to the building: assumed satisfied when frontage ≥ 12 m.',
  }),
};
