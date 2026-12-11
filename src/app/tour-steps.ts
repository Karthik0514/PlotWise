/**
 * Guided-tour steps and contextual help, as plain data (no DOM, no engine imports).
 * The text describes controls that exist in app.html / main.ts and rules already stated in explain.ts;
 * it adds no rule, figure or certainty of its own. tests/tour.test.ts checks every target still exists.
 */

export interface Info {
  title: string;
  /** What the control does. */
  what: string;
  /** Why a property developer would use it. */
  why: string;
  /** What changes in the result or on the map. */
  effect?: string;
  /** A plain-language worked example. */
  example?: string;
}

/** "?" buttons beside individual controls: data-help="<key>". The tour reuses some of these texts. */
export const HELP = {
  permitted: {
    title: 'Permitted floor area',
    what: 'The most floor area the checked rules allow on this plot, counting every storey.',
    why: 'It is the first number to compare with the price of the land.',
    effect: 'It is always the smallest of several limits. The line below it names the rule that sets it.',
  },
  envelope: {
    title: 'Permitted envelope',
    what: 'The tallest and widest space a building may occupy. It is a limit, not a design.',
    why: 'A real building usually has fewer floors than the envelope, because it runs out of permitted floor area first.',
  },
  best: {
    title: 'Best concept',
    what: 'The largest of the example buildings PlotWise fits inside the envelope.',
    why: 'It shows how much of the permitted floor area a simple building shape can actually use.',
  },
  draw: {
    title: 'Using your own land',
    what: 'Draw my plot lets you click round your boundary on the map. Import GeoJSON loads one outline from a file, for example from a surveyor or a GIS.',
    why: 'Every figure is then calculated for your land instead of an example.',
    effect: 'Your plot is kept while you look at the examples, until you reload the page.',
    example: 'No file? Trace the land from its title deed (chanote), using nearby streets and buildings as a guide.',
  },
  boundary: {
    title: 'Plot boundary and road edge',
    what: 'Your plot ends where the public road begins. The yellow band on the map is that road land, the right-of-way, and it is wider than the tarmac.',
    why: 'Draw into the band and you count land that is not yours. Stop short of it and you lose road frontage.',
    effect: 'Put your road-side corners on the edge of the band. Up to 3 m of error is allowed.',
    example: 'Only a title deed or a land survey shows the true boundary. An outline drawn here is an estimate.',
  },
  whyLower: {
    title: 'FAR ceiling and permitted area',
    what: 'The FAR ceiling is 7 times the plot area. It is only one of several limits, and the smallest limit wins.',
    why: 'Road access or the width of the road often allows less than FAR does.',
    example: 'Without 12 m of frontage on a wide enough road, a plot must stay below 10,000 m², however large it is.',
    effect: 'The Rules step shows every limit side by side.',
  },
  share: {
    title: 'Why a concept uses less',
    what: 'The permitted area is a maximum. A building reaches it only if its shape, height and spacing all fit on the plot.',
    why: 'A large unused share can mean room for a second building, or a height rule that bites first.',
    effect: 'Concept sizes are PlotWise design choices. An architect can shape a building that uses more.',
  },
  road: {
    title: 'Access road',
    what: 'The public road PlotWise uses to test road access. Automatic picks the road your plot touches for the longest distance.',
    why: 'Road access decides whether a tall or very large building is allowed at all.',
    effect: 'Choosing a road your plot does not touch counts as no frontage, which can cut the permitted floor area sharply.',
    example: 'Frontage is the length of your boundary that runs along the road. A high-rise needs at least 12 m of it.',
  },
  rowOverlap: {
    title: 'Plot overlapping the road',
    what: 'The right-of-way is the strip of land set aside for a public road, including its footpaths. Part of your outline lies inside that strip, shown in red on the map.',
    why: 'Public road land cannot be built on or counted as plot area, so including it would overstate what you can build.',
    effect: 'PlotWise calculates on the part outside the road and marks every figure provisional. Your outline stays as drawn.',
    example: 'Touching the road edge is fine, and is how a plot gets its frontage. A gap means something lies between. Only a title deed or land survey shows where the real boundary is.',
  },
  row: {
    title: 'Right-of-way width',
    what: 'The legal width of the road corridor from boundary to boundary, not just the tarmac. The city\'s figure is filled in for you.',
    why: 'Wider roads allow larger and taller buildings. Enter your own figure if a survey says otherwise.',
    effect: 'It changes the road-access tests and the height the envelope can reach. Your figure is labelled "You entered".',
  },
  zone: {
    title: 'Zone applied',
    what: 'The city-plan zone whose rules are used. This version has one: P.3 Commercial.',
    why: 'The zone sets the floor area ratio and the minimum open space.',
    effect: 'If your plot is outside the loaded zoning data, P.3 is only an assumption and PlotWise says so.',
  },
  type: {
    title: 'Building type',
    what: 'The kind of building being tested. This version covers condominiums only.',
    why: 'Different uses have different size limits, so these results do not apply to an office or hotel.',
  },
  gap: {
    title: 'Small gap to the road',
    what: 'Map outlines rarely line up perfectly. This decides whether a gap of up to 5 m between plot and road is real or a mapping error.',
    why: 'Keep the cautious setting until a survey shows the gap is real.',
    effect: 'Use as mapped allows slightly taller buildings, because the plot sits further from the road.',
  },
  stationBoundary: {
    title: 'The 500 m station line',
    what: 'Condos within 500 m of a station are exempt from some road-width limits. This sets whether exactly 500 m counts as within.',
    why: 'It only matters for a plot almost exactly 500 m away.',
    effect: 'For most plots, changing it makes no difference.',
  },
  floorHeight: {
    title: 'Floor-to-floor height',
    what: 'The height of one storey, from one floor to the next.',
    why: 'Lower storeys fit more floors under the same height limit. Higher ones feel more spacious.',
    effect: 'It changes the number of floors in the envelope and concepts. The floor-area limit stays the same.',
  },
  layers: {
    title: 'Layers',
    what: 'Switches for what the map draws. The colours double as the map\'s legend.',
    why: 'Hide what you do not need when you are presenting or checking one thing.',
    effect: 'Layers change the picture only, never the calculation.',
  },
  stack: {
    title: 'How the figure is reached',
    what: 'Each bar is a separate limit on floor area. The shortest one wins.',
    why: 'It shows which rule is holding your plot back, so you know what is worth investigating.',
    example: 'Floor area ratio (FAR) 7 : 1 means 7 m² of floor for every 1 m² of land. A 10,000 m² plot could have up to 70,000 m².',
  },
  rules: {
    title: 'Rule cards',
    what: 'One card for each rule. Open it for the plain meaning, the original Thai text, the clause and a link to the source.',
    why: 'You can hand the exact clause to your architect or lawyer to check.',
    effect: 'Opening a card highlights what the rule measures on the map.',
  },
  checklist: {
    title: 'Compliance checklist',
    what: 'Each line tests the selected concept against one requirement. Open a line to see what it means and what to verify.',
    why: 'It separates what was checked from what still needs a professional.',
  },
} satisfies Record<string, Info>;
export type HelpKey = keyof typeof HELP;

export type SectionId = 'start' | 'site' | 'rules' | 'envelope' | 'concepts' | 'report' | 'help';
export const SECTIONS: { id: SectionId; title: string; recap: string }[] = [
  { id: 'start', title: 'The basics', recap: 'Four steps, with the answer always at the top.' },
  { id: 'site', title: 'Site', recap: 'Pick or draw a plot, then confirm its road.' },
  { id: 'rules', title: 'Rules', recap: 'The smallest limit sets your floor area.' },
  { id: 'envelope', title: 'Envelope', recap: 'The space a building must fit inside.' },
  { id: 'concepts', title: 'Concepts', recap: 'Up to six example buildings, each with a checklist.' },
  { id: 'report', title: 'Report', recap: 'Everything on paper, with its assumptions.' },
  { id: 'help', title: 'Caveats and help', recap: 'What to verify, and where to find help.' },
];

/** An action the tour can perform on the real control, for people who would rather watch. */
export type TryAction = { label: string; click: string } | { label: string; set: [selector: string, value: string] };

export interface TourStep extends Info {
  id: string;
  section: SectionId;
  /** Elements to outline. Listed most important first: the card is placed beside the first one. */
  target: string[];
  /** Further areas left undimmed, without an outline (for example the map while a setting is tried). */
  also?: string[];
  tab?: 'site' | 'rules' | 'envelope' | 'concepts' | 'limits';
  /** Step shown on top of the open report. */
  report?: boolean;
  /** Rule highlighted on the map during the step. */
  highlight?: string;
  /** <details> opened for the step. */
  open?: string;
  /** Invitation to use the highlighted control; without it the control is shown but not clickable. */
  tryIt?: string;
  action?: TryAction;
  /** Show the headline result and how it moves while the user experiments. */
  watch?: boolean;
  /** Place the card over the side panel, so the whole map stays visible. */
  overPanel?: boolean;
  /** The step lets the user move the map: frame the plot again afterwards. */
  moves?: boolean;
}

export const STEPS: TourStep[] = [
  // ---------------------------------------------------------------- the basics
  {
    id: 'steps', section: 'start', tab: 'site', target: ['.steps'],
    title: 'Four steps, in order',
    what: 'Site, Rules, Envelope and Concepts follow how a project is assessed: the land, the law, the space it leaves, then a building.',
    why: 'You can jump to any step, or use the Next button at the bottom of the side panel.',
  },
  {
    id: 'kpis', section: 'start', tab: 'site', target: ['#summary'],
    title: 'The answer stays in view',
    what: 'This band shows the permitted floor area, plot size, envelope, best concept and how many assumptions the result rests on.',
    why: 'The first figure is the one to compare with the land price.',
    effect: 'Every figure here updates as you change the plot or a setting.',
  },
  // ---------------------------------------------------------------- site
  {
    id: 'cards', section: 'site', tab: 'site', target: ['#siteCards'], also: ['.mapwrap', '#summary'],
    title: 'Choose a plot',
    what: 'Four real Bangkok plots, each with a different situation. Your own land has its own panel just above.',
    why: 'Comparing them shows how much location and road access matter.',
    tryIt: 'Pick Behind Rama IV, which does not touch a road, and watch the result.',
    action: { label: 'Pick it for me', click: '.scard[data-site="A"]' }, watch: true, moves: true,
  },
  {
    id: 'draw', section: 'site', tab: 'site', target: ['#ownPlot'],
    title: 'Use your own land',
    what: HELP.draw.what,
    why: HELP.draw.why,
    effect: 'While you draw, the map tells you what to click next. Undo and Cancel are always there.',
  },
  {
    id: 'edit', section: 'site', tab: 'site', target: ['.mapwrap'], also: ['#summary'],
    title: 'Adjust the outline',
    what: 'Drag a white corner to move it. Click a green dot to add one. Buttons at the bottom of the map remove a corner, undo or reset.',
    why: 'Match the outline to your land survey as closely as you can.',
    example: 'When FAR is the limit, 100 m² more land can allow up to 700 m² more floor area.',
    tryIt: 'Drag a white corner and watch the figures follow.', watch: true, moves: true,
  },
  {
    id: 'facts', section: 'site', tab: 'site', target: ['#siteInfo .facts'],
    title: 'What PlotWise knows about the plot',
    what: 'Area, zone, access road, road frontage and nearest station. 1 rai is 1,600 m².',
    why: 'The small label beside each value says where it came from: measured here, city data, entered by you or assumed.',
    effect: 'Treat anything marked assumed or approximate as a question for your surveyor.',
  },
  { id: 'road', section: 'site', tab: 'site', target: ['#fRoad'], also: ['.mapwrap'], ...HELP.road },
  {
    id: 'row', section: 'site', tab: 'site', target: ['#fRow'], also: ['.mapwrap', '#summary'], ...HELP.row,
    tryIt: 'Type 8 and press Enter. A road that narrow cannot serve a tall building.',
    action: { label: 'Set 8 m for me', set: ['#rowIn', '8'] }, watch: true,
  },
  {
    id: 'zone', section: 'site', tab: 'site', target: ['#fZone', '#fType'],
    title: 'Zone and building type',
    what: 'These decide which set of rules applies. This version has one zone, P.3 Commercial, and one use, condominium.',
    why: 'Check that your land really is in this zone before relying on any figure.',
    effect: HELP.zone.effect,
  },
  {
    id: 'advanced', section: 'site', tab: 'site', target: ['details.adv'], open: 'details.adv',
    title: 'Advanced settings',
    what: 'Three judgement calls: whether a small gap to the road is real, whether exactly 500 m from a station counts, and how tall each storey is.',
    why: 'You can leave these alone at first. They are here for testing how sensitive a result is.',
    effect: 'Lower storeys fit more floors, but do not raise the floor-area limit. Each setting has its own ? button.',
  },
  // ---------------------------------------------------------------- rules
  {
    id: 'answer', section: 'rules', tab: 'rules', target: ['#rulesOut .answer'],
    title: 'How much you may build',
    what: 'The permitted floor area again, now with the rule that sets it and the calculation behind it.',
    why: 'This is the sentence to quote when someone asks why the plot cannot hold more.',
  },
  { id: 'stack', section: 'rules', tab: 'rules', target: ['#rulesOut .stack'], ...HELP.stack, title: 'The smallest limit wins' },
  {
    id: 'status', section: 'rules', tab: 'rules', target: ['#rulesOut .legend-row'],
    title: 'How sure is each rule?',
    what: 'Confirmed was cross-checked two ways. Sourced was read in one copy only. Interpretation is our reading where the law is unclear.',
    why: 'It tells you which rules to have checked first.',
  },
  {
    id: 'card', section: 'rules', tab: 'rules', target: ['details.rule[data-rule="B-S1"]'], open: 'details.rule[data-rule="B-S1"]',
    title: 'Inside a rule card',
    what: 'Each card gives the plain meaning, the original Thai text, the clause number and a link to the source.',
    why: HELP.rules.why,
    example: 'This one is a setback: tall buildings must stand at least 6 m inside every boundary.',
  },
  {
    id: 'onmap', section: 'rules', tab: 'rules', target: ['details.rule[data-rule="B-S1"]'], also: ['.mapwrap'], open: 'details.rule[data-rule="B-S1"]', highlight: 'B-S1',
    title: 'See the rule on your land',
    what: 'Show on map paints what the rule measures in blue. Here it is the 6 m strip that must stay clear.',
    why: 'It turns legal wording into something you can point at.',
    effect: 'Only the picture changes. Clear, at the bottom of the map, removes the highlight.',
    tryIt: 'Use Show on map to switch the highlight off and on.',
    action: { label: 'Switch it for me', click: '[data-hl="B-S1"]' },
  },
  {
    id: 'openspace', section: 'rules', tab: 'rules', target: ['details.rule[data-rule="B-OS"]'], also: ['.mapwrap'], open: 'details.rule[data-rule="B-OS"]', highlight: 'B-OS',
    title: 'Open space',
    what: 'Part of the land must stay free of buildings. The blue area is what the selected concept leaves open.',
    why: 'It limits how wide a building can be, which often pushes the design upwards.',
    example: 'Residential high-rises must leave 30% of the plot open: 3,000 m² on a 10,000 m² plot.',
  },
  // ---------------------------------------------------------------- envelope
  {
    id: 'volume', section: 'envelope', tab: 'envelope', target: ['#envOut .answer'], also: ['.mapwrap'],
    title: 'The space you may build in',
    what: 'The copper shape is the permitted envelope. Any building that complies must fit entirely inside it.',
    why: 'Its floor count is a ceiling, not a forecast. Most designs use up their floor area well before filling it.',
  },
  {
    id: 'height', section: 'envelope', tab: 'envelope', target: ['#envOut .stats'], also: ['.mapwrap'],
    title: 'Height and setbacks',
    what: 'The envelope starts 6 m inside every boundary and narrows as it rises, because height is tied to distance from the road.',
    why: 'It explains why towers sit back from the street.',
    example: 'At a point 30 m from the far side of the road, a building may be up to 60 m tall: twice the distance.',
  },
  {
    id: 'camera', section: 'envelope', tab: 'envelope', target: ['.mapctl', '.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group'], also: ['.mapwrap'],
    title: 'Look around in 3D',
    what: '2D is a flat plan and 3D tilts the view. The frame button brings the plot back into view. Plus, minus and the compass are at the bottom right.',
    why: 'Plan view suits checking boundaries. 3D suits judging bulk and height.',
    effect: 'Drag to move the map. To turn it, drag with the right mouse button, or with two fingers on a touchscreen.',
    tryIt: 'Switch to 2D, then back to 3D.',
    action: { label: 'Show 2D for me', click: '[data-view="2d"]' }, moves: true, overPanel: true,
  },
  {
    id: 'layers', section: 'envelope', tab: 'envelope', target: ['#layers'], also: ['.mapwrap'], ...HELP.layers,
    tryIt: 'Turn off Surrounding buildings to see the plot on its own.',
    action: { label: 'Turn it off for me', click: '#lyCtx' }, overPanel: true,
  },
  // ---------------------------------------------------------------- concepts
  {
    id: 'compare', section: 'concepts', tab: 'concepts', target: ['#conOut .cards2', '#conOut .why'], also: ['.mapwrap'],
    title: 'Six ways to use the space',
    what: 'Each card is one building strategy, with its floor area, share of the permitted total and storeys. One that cannot fit says so.',
    why: 'The note underneath gives the trade-off, and why the concept uses as much of the allowance as it does.',
    effect: 'Selecting a card puts that concept on the map.',
    tryIt: 'Select concept B.',
    action: { label: 'Select B for me', click: '.ccard[data-concept="B"]' },
  },
  {
    id: 'checklist', section: 'concepts', tab: 'concepts', target: ['#conOut .checklist'], open: 'details.ck[data-ck="park"]',
    title: 'Read the checklist',
    what: 'Pass was checked and met. Fail was not met. Pass, assumed depends on something unproven. Not checked is outside what PlotWise can test.',
    why: 'Parking, open here, is a good example: it was not checked, and it can change a design a lot.',
    tryIt: 'Open any line to see what it means and what to verify.',
  },
  {
    id: 'floors', section: 'concepts', tab: 'concepts', target: ['#conOut details.more'], open: '#conOut details.more',
    title: 'Floor-by-floor areas',
    what: 'How the concept\'s total is made up, grouped by floors of the same size.',
    why: 'Copy these into a first cost or sales estimate. They are gross areas, before lifts, corridors and parking.',
  },
  // ---------------------------------------------------------------- report
  {
    id: 'reportbtn', section: 'report', tab: 'concepts', target: ['#bReport'],
    title: 'Turn it into a report',
    what: 'Report gathers the whole analysis into one document.',
    why: 'Use it to brief a partner, architect or lender.',
    effect: 'It uses exactly the figures on screen. Press Next and the tour opens it for you.',
  },
  {
    id: 'rp-summary', section: 'report', report: true, target: ['#report .rp-kpis', '#report .rp-head'],
    title: 'Start with the summary',
    what: 'The headline result, the rule that limits it and the main figures.',
    why: 'The red note matters: this is an estimate to decide what to study next, not a permit.',
  },
  {
    id: 'rp-sources', section: 'report', report: true, target: ['#report [data-rp="rules"]'],
    title: 'Rules and their sources',
    what: 'Every rule with the value applied here, how certain it is, and the clause it comes from.',
    why: 'Your architect or lawyer can check each line against the original text.',
  },
  {
    id: 'rp-assumptions', section: 'report', report: true, target: ['#report [data-rp="assumptions"]'],
    title: 'What is still open',
    what: 'An Assumption was accepted to get a result. Unresolved means the question has no answer yet. Missing input needs data you may have.',
    why: 'Treat this table as your to-do list before buying or designing.',
  },
  {
    id: 'rp-print', section: 'report', report: true, target: ['#report .rp-bar-r'],
    title: 'Print, save or close',
    what: 'Print or save as PDF opens your browser\'s print window. Close returns to the analysis.',
    why: 'The PDF records the figures and assumptions as they stand today.',
  },
  // ---------------------------------------------------------------- caveats and help
  {
    id: 'caveats', section: 'help', tab: 'limits', target: ['#limOut'],
    title: 'Caveats',
    what: 'The limits of the data and every assumption in the current result, followed by a list of terms.',
    why: 'Read it before quoting a figure. For example, the sample outlines are not surveyed land parcels.',
    effect: 'The Caveats and Confidence buttons at the top both open this page.',
  },
  {
    id: 'helpbtn', section: 'help', tab: 'site', target: ['#bHelp', '#fRow .help'],
    title: 'Help when you want it',
    what: 'Help replays this tour or jumps to one section. The small ? buttons explain a single control.',
    why: 'You do not need to remember any of this.',
  },
];
