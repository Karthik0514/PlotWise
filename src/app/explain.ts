/**
 * Plain-language explanations shown in the interface. They describe what the engine does and what
 * the cited rules say; they add no rule, value or certainty of their own.
 */

/** Short glossary used by the ⓘ tooltips and the "Terms" panel. */
export const GLOSSARY: Record<string, { term: string; text: string }> = {
  far: { term: 'Floor area ratio (FAR)', text: 'Total floor area of all buildings divided by the plot area. In zone พ.3 the ratio may not exceed 7 : 1, so a 10,000 m² plot allows at most 70,000 m² of floor area — before any other rule.' },
  gfa: { term: 'Floor area (GFA)', text: 'In PlotWise, the gross area of every floor plate added together (assumption A-GFA). The legal definition excludes some areas such as parking; those exclusions are not applied here.' },
  setback: { term: 'Setback', text: 'Minimum distance between the building and the plot boundary. For high-rise or very large buildings, Reg. 33 ข้อ ๔ requires 6 m from every boundary; PlotWise applies 6 m to every edge.' },
  frontage: { term: 'Road frontage', text: 'The length of the plot boundary that runs along a public road. PlotWise counts a stretch of boundary as frontage only where it lies within 3 m of the road\'s official right-of-way edge (to allow for mapping error) and runs roughly parallel to it.' },
  row: { term: 'Right-of-way width (ROW)', text: 'The legal width of the road corridor from property line to property line (เขตทาง), not just the carriageway. PlotWise uses the BMA road layer value unless you enter your own.' },
  openspace: { term: 'Open space', text: 'Ground left free of buildings. Two rules apply: the Comprehensive Plan (≥ 4.5 % of floor area in zone พ.3, half of it permeable) and the building regulations (≥ 30 % of the plot for high-rise or large residential buildings). The larger requirement governs.' },
  height: { term: 'Height from road width', text: 'Reg. 55 ข้อ 44: at any point, a building may be no taller than twice its horizontal distance to the far side of the nearest public road. This is what slopes the envelope back from the road.' },
  envelope: { term: 'Permitted envelope', text: 'The 3D volume inside which any compliant building must fit: the plot minus 6 m setbacks, cut floor by floor by the road-height rule and any height cap.' },
  highrise: { term: 'High-rise / special-large building', text: 'High-rise: 23 m or taller. Special-large: 10,000 m² of floor area or more. Both trigger the stricter road-access, setback and open-space rules.' },
  station: { term: 'Station distance', text: 'Condos within 500 m of a mass-transit station are exempt from the road-width size tiers. The law measures from the platform edge; PlotWise only has the mapped station point, so the distance is an approximation.' },
};

/** What each rule means in practice (one or two sentences). */
export const RULE_PLAIN: Record<string, string> = {
  'P-FAR': 'Caps total floor area at 7 × the plot area. Every other limit can only make the figure smaller.',
  'P-USE': 'A condo over 5,000 m² needs a 16 m public road; over 10,000 m² it needs a 30 m road — unless it is within 500 m of a mass-transit station.',
  'P-ROAD36': 'Defines what "on a road of width X" means: enough frontage on that road, the road connecting onward to other public roads of a given width, and a maximum distance.',
  'P-STN37': 'Station distances are measured from the edge of the station platform — not from the station\'s map point.',
  'B-R1': 'A building of 23 m or taller, or of 10,000 m² or more, needs at least 12 m of plot frontage on a public road at least 10 m wide (up to 30,000 m²) or 18 m wide (above 30,000 m²). Without it, the building must stay below both thresholds.',
  'P-OSR': 'Open space of at least 4.5 % of the total floor area, and at least half of that open space must let water soak into the ground.',
  'B-OS': 'Residential high-rise or very large buildings must leave at least 30 % of the plot as open space.',
  'B-OS55': 'Smaller residential buildings must leave open space of at least 30 % of their largest floor.',
  'B-S1': 'High-rise or very large buildings must stand at least 6 m from every plot boundary.',
  'B-S2': 'A 6 m wide fire-engine route must run around the building.',
  'B-H1': 'Building height at any point may not exceed twice the horizontal distance to the far side of the nearest public road — so floors step back as they rise.',
  'P-USE-O': 'Office equivalent of the condo size tiers (not evaluated in this version).',
};

/** Which map highlight each rule uses (see main.ts highlightRule). */
export const RULE_HIGHLIGHT: Record<string, { kind: 'plot' | 'access' | 'station' | 'setback' | 'height' | 'openspace'; caption: string }> = {
  'P-FAR': { kind: 'plot', caption: 'Plot area that the 7 : 1 ratio is applied to' },
  'P-USE': { kind: 'access', caption: 'Access road and measured frontage used for the size tiers' },
  'P-ROAD36': { kind: 'access', caption: 'Access road and measured frontage' },
  'B-R1': { kind: 'access', caption: 'Access road and measured frontage (12 m needed)' },
  'P-STN37': { kind: 'station', caption: '500 m from the station point (the law uses the platform edge)' },
  'P-OSR': { kind: 'openspace', caption: 'Ground left open by the selected concept' },
  'B-OS': { kind: 'openspace', caption: 'Ground left open by the selected concept' },
  'B-OS55': { kind: 'openspace', caption: 'Ground left open by the selected concept' },
  'B-S1': { kind: 'setback', caption: '6 m setback band along every boundary' },
  'B-S2': { kind: 'setback', caption: '6 m band where the fire-engine route is assumed to run' },
  'B-H1': { kind: 'height', caption: 'Far edges of the roads that slope the envelope' },
};

/** Expandable explanation for every checklist item id produced by engine/concepts.ts checklist(). */
export const CHECK_EXPLAIN: Record<string, { means: string; why: string; verify?: string }> = {
  gfa: {
    means: 'The concept\'s total floor area is compared with the permitted floor area from the Rules step.',
    why: 'Floor area drives sales value; exceeding the permitted figure is not approvable.',
  },
  s1: {
    means: 'Every corner of every floor was measured against every plot edge and found to be at least 6 m inside.',
    why: 'Setbacks are among the first things a BMA plan checker measures.',
    verify: 'The plot outline itself is an OpenStreetMap outline, not a surveyed title-deed boundary.',
  },
  h1: {
    means: 'Every corner of every floor was checked against the road-height rule (2 × distance to the far side of the road). It passes on the stated assumptions.',
    why: 'This rule shapes the upper floors; a wrong road width or road status changes the allowed height.',
    verify: 'Assumes the rule applies to every nearby BMA road (A-HROAD), treats small mapped plot-to-road gaps as zero (A-GAP-H) and that those roads are public (A-PUBLICROAD).',
  },
  cap: {
    means: 'The concept\'s height is compared with the height cap set by the road-access rule.',
    why: 'Without qualifying road access the building must stay below 23 m.',
  },
  os: {
    means: 'Open ground = plot area − the concept\'s ground-floor footprint, compared with the larger of the two open-space requirements that apply to this concept.',
    why: 'Open-space shortfalls are a common reason for redesign at permit stage.',
  },
  perm: {
    means: 'At least half of the required open space must be permeable ground (soil, planting, permeable paving) — the Comprehensive Plan requirement.',
    why: 'It depends on the landscape design: driveways, fire routes, drop-offs and podium roofs usually do not count. PlotWise does not design the ground plane, so it cannot check this.',
    verify: 'Check in the landscape plan that the permeable area meets the figure shown; note the 6 m fire-engine route may consume much of the setback band.',
  },
  s2: {
    means: 'A 6 m fire-engine route around the building is assumed to fit inside the 6 m setback band, provided that band is kept uncovered.',
    why: 'If the route cannot run inside the setback band, the building footprint must shrink.',
    verify: 'Interpretation A-S2: confirm the route geometry, turning and surface with the fire-access requirements.',
  },
  access: {
    means: 'The concept\'s floor area and height are compared with the limit set by the road-access rule (frontage and road width).',
    why: 'Road access decides whether a high-rise or a building of 10,000 m² or more is allowed at all.',
    verify: 'Depends on the measured frontage and the road\'s official width; widths of the roads it connects to are unknown (A-CONNECT).',
  },
  use: {
    means: 'The concept\'s floor area is compared with the condo size allowed for this road width or station distance.',
    why: 'Zone พ.3 limits condo size on narrow roads unless the plot is within 500 m of a station.',
    verify: 'Station distance is measured to a station point, not the platform edge (A-PLATFORM).',
  },
  sep: {
    means: 'The two slabs are kept at least 12 m apart, further for taller ones, as a design choice. The legal minimum distance between buildings on the same plot was not researched.',
    why: 'If the required separation is larger, the slabs must move apart or shrink.',
    verify: 'Check the separation and window-to-window distance rules for the building type (A-SEP).',
  },
  towers: {
    means: 'The towers are kept at least 12 m apart, further for taller ones, as a design choice. The legal minimum distance between buildings on the same plot was not researched.',
    why: 'If the required separation is larger, there is room for fewer or smaller towers.',
    verify: 'Check the separation and window-to-window distance rules for the building type (A-SEP).',
  },
  court: {
    means: 'The court is kept at least 14 m wide, and at least half as wide as the building is high, as a design choice. The rules on light wells and facing windows were not researched.',
    why: 'If a wider court is required, the wings must be shallower, lower or further apart.',
    verify: 'Check the light-well, window-to-window and fire-access rules for an enclosed court (A-SEP).',
  },
  park: {
    means: 'Parking requirements were not researched and no parking is placed. The concepts contain no parking floors.',
    why: 'Bangkok condos usually need structured parking, which can take several podium floors and change the massing and the floor-area count.',
    verify: 'Calculate required spaces from the unit mix and the applicable parking regulation, then add podium or basement parking.',
  },
  gfadef: {
    means: 'Floor area here is the gross area of every floor plate. Legal exclusions (for example parking areas) are not applied.',
    why: 'Applying the exclusions would normally allow more built area, not less — but the exact rules were not checked.',
    verify: 'Assumption A-GFA: confirm the floor-area definition used by the BMA for this application.',
  },
};

/** What each massing strategy gives and costs. General design judgement, not a calculation and not law. */
export const TRADEOFF: Record<string, { good: string; cost: string }> = {
  A: { good: 'The podium gives a street front and room for shared uses, and the tower puts homes high up.', cost: 'The podium covers more ground and its deep floors suit homes poorly.' },
  B: { good: 'Long floors with homes on both sides of a corridor, and the area is split over two buildings.', cost: 'Two sets of lifts and stairs, and homes facing each other across the gap.' },
  C: { good: 'The simplest building: one core, one repeated floor and most of the plot left open.', cost: 'A long, wall-like front, and one block alone may not use all the permitted area.' },
  D: { good: 'Low-rise living around a sheltered shared court, with a lot of floor area at modest height.', cost: 'Needs a wide plot, covers more ground, and homes look at each other across the court.' },
  E: { good: 'Slimmer towards the top, so it follows the height rule more closely and can have terraces at each step.', cost: 'Three different floor plans, with structure and pipes to shift at each step, and small top floors.' },
  F: { good: 'More corner homes, light and views between the buildings, and the option to build in phases.', cost: 'Each tower needs its own lifts and stairs, so less of each floor can be sold and building costs rise.' },
};

/** Stage guidance (what the user does at each step). */
export const STAGES: { id: string; n: string; title: string; lead: string }[] = [
  { id: 'site', n: '1', title: 'Site', lead: 'Choose an example plot or draw your own, then confirm the access road and its width. Everything else updates live.' },
  { id: 'rules', n: '2', title: 'Rules', lead: 'How the permitted floor area is reached, which rule limits it, and the legal text behind each figure. Select a rule to see it on the map.' },
  { id: 'envelope', n: '3', title: 'Envelope', lead: 'The 3D volume any compliant building must fit inside, and what stops it growing.' },
  { id: 'concepts', n: '4', title: 'Concepts', lead: 'Up to six massing strategies inside the envelope. Select one to see it on the map with its trade-off and checklist.' },
];
