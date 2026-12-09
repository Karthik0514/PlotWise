# Technical Implementation Plan (DRAFT v0 — before research is verified)

Status legend: ✅ decided · ❓ to verify in research · ⚖️ judgment call to log in write-up

## 0. Key risk
Correctness of the *rules* is half the grade ("Thinking"), and the rules are in Thai, across several documents. Everything below marked ❓ is from the AI's prior knowledge and **must be checked against primary sources** before it goes into code. Every rule in code carries a source citation (document, clause, page).

## 1. Domain model (hypothesis — verify)
Rules come from (at least) three layers:

| Layer | Source (❓ verify name, version, in-force status) | Gives us |
|---|---|---|
| City plan / zoning | Bangkok Comprehensive Plan (ผังเมืองรวมกรุงเทพมหานคร), B.E. 2556 (2013) Ministerial Regulation. ❓ A 4th revision has been in draft/public hearing — **is it in force as of Dec 2026?** This decides which numbers we use. | Zone colour/code (ย.1–ย.10 residential, พ.1–พ.5 commercial, …), permitted uses per zone, **FAR**, **OSR** (open space ratio = open space ÷ total floor area), road-width conditions for large/high-rise buildings, FAR bonuses (transit, affordable housing, green, etc.) |
| National building law | Building Control Act B.E. 2522 + Ministerial Regulations, esp. **No. 55 (B.E. 2543)** and **No. 33 (B.E. 2535)** for high-rise/large buildings | Setbacks from boundaries/roads, open space around building, height vs. road width (height ≤ 2× distance to opposite road edge), high-rise definition (≥23 m), large building (≥2,000 / ≥10,000 m²), min road width & frontage for large/high-rise buildings, fire access |
| Bangkok local | Bangkok Building Control Ordinance (ข้อบัญญัติกรุงเทพมหานคร) B.E. 2544 | Bangkok-specific setbacks, controlled areas, canal/river setbacks, possibly height limits in special areas |
| Other (likely out of scope, mention) | Condominium Act, EIA (≥80 units / ≥4,000 m² → EIA), parking regs, airport height control | Checklist items or "not modelled" notes |

⚖️ Zone choice: one zone where a condo is a realistic, permitted use and road-width rules matter. Candidates: **พ.3 / ย.8–ย.10** (Sukhumvit/Ratchada/Rama 9). Pick after verifying the zone's FAR/OSR/use table and finding a usable zone-boundary map.

## 2. Product spec
**Inputs (left panel)**
- Map: draw/edit plot polygon (any shape, drag vertices) on a satellite/vector basemap in the chosen zone. Preset example plots.
- Zone: auto-detected from location if we have zone polygons, else fixed to the chosen zone (⚖️ log it).
- Road: pick which plot edge(s) front a road; road width (auto from OSM `width`/`lanes` where available, editable).
- Building type: condo (residential multi-unit), plus 1–2 others (e.g. office, hotel, townhouse) so "change building type" actually changes rules.

**Outputs**
- Rules panel: each applicable rule, value, source citation, and *why it applies* (e.g. "road 12 m ≥ 10 m → high-rise allowed").
- Numbers: site area, max GFA (FAR × area), min open space, max footprint, max height & why.
- 3D: plot + allowed envelope (translucent), among real OSM buildings/roads; toggle each rule's effect on/off to show it visibly changing the envelope.
- ≥2 concept designs (e.g. podium + tower, slab block, L/courtyard) generated to fit the envelope, each with a floor-area table (floors × floor plate = GFA) and a pass/fail checklist.

**Live**: every input change recomputes envelope + designs + checklist in <100 ms, no reload.

## 3. Architecture ✅ (proposed)
- **Frontend only**, static deploy (Vercel/Netlify/GitHub Pages). Vite + React + TypeScript.
- **Map & 3D**: MapLibre GL JS for 2D drawing + one 3D view. Options:
  - A: MapLibre + deck.gl / custom Three.js layer (real map context, georeferenced) — **preferred**.
  - B: separate Three.js (react-three-fiber) scene in local metres with OSM buildings extruded.
  - ⚖️ choose after a 1-hour spike; A gives "real site" for free.
- **Plot drawing**: terra-draw or mapbox-gl-draw (MapLibre-compatible).
- **Geometry**: project lon/lat → local metric (UTM 47N, EPSG:32647, via proj4) for all calculations.
  - Setbacks: per-edge distances (front/side/rear differ). Robust for non-convex plots: envelope = plot − ⋃(buffer of each edge segment by its setback), using a polygon-clipping lib (clipper2-js / polygon-clipping). Handles concave shapes and multiple road edges.
  - Height: min(zone limit, road-width rule as a sloping plane/step, high-rise thresholds); represent envelope as stacked prisms or a sloped solid.
  - FAR/OSR: area math in metres; GFA cap and OSR → max footprint.
- **Rules engine**: pure TS functions, data-driven JSON per zone/building type with citations; unit-tested against hand-calculated cases.
- **Design generator**: parametric massing types placed inside the envelope polygon (largest inscribed rectangle / oriented to road edge), floors stacked until GFA or height cap; checklist evaluates the same rule functions.
- **Site data**: OpenStreetMap via Overpass API (buildings with `height`/`building:levels`, roads with `width`/`lanes`), fetched for a bbox around the plot, cached. Fallback: pre-baked GeoJSON for the demo area so it never fails live. ❓ check OSM building coverage/heights in chosen area; alternative: Overture Maps buildings.
- **Zone data**: ❓ find zone boundary polygons (BMA city plan GIS / open data). Fallback: hand-digitise the chosen zone's boundary from the official map; log it.

## 4. Schedule (48h, deadline 11 Dec 13:15 IST)
| Block | Hours | Output |
|---|---|---|
| Research & decisions (this + 1–2 more sessions, keep transcripts) | 0–7 | Verified rule table with citations, zone chosen, data sources confirmed |
| Spikes: map+draw, OSM fetch, 3D layer, setback clipping | 7–12 | Stack locked |
| Core: rules engine + envelope + tests | 12–20 | Correct numbers for test plots |
| 3D site + envelope + rule toggles | 20–27 | Real-site 3D view |
| Designs + checklists + floor area tables | 27–33 | ≥2 designs live |
| Polish, perf, break-it testing (weird polygons, tiny plots, no road edge, self-intersections) | 33–40 | Client-ready |
| Deploy, repo README, sleep buffer | 40–44 | Live link |
| Write-up (candidate writes), transcripts, submit | 44–47 | Receipt ID |
Sleep is budgeted inside these blocks — don't skip it.

## 5. Research questions to answer first
1. Which Bangkok Comprehensive Plan is in force in Dec 2026 (2013 vs revised)? Official FAR/OSR table for the chosen zone.
2. Exact setback rules (front/side/rear, openings vs blank walls) for high-rise residential under Reg. 55 & BMA ordinance.
3. Height–road-width rule wording and whether it uses road width + setback.
4. Road-width prerequisites for large/high-rise buildings and condo in the chosen zone.
5. FAR bonus conditions (likely out of scope — document).
6. What counts toward floor area (parking? balconies?) — affects "floor areas add up".
7. Zone boundary data source; OSM building/road coverage in area.

## 6. Break-it checklist
Self-intersecting polygon, sliver/very thin plot, plot with no road edge, plot across zone boundary, huge plot (perf), envelope empty after setbacks, road width 0/blank, rapid dragging (debounce), mobile/low-end GPU.
