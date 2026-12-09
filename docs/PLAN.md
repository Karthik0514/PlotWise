# Technical Implementation Plan — v1 (post-research)

- Original pre-research plan: `docs/PLAN_v0.md` (frozen, not edited).
- Rules, quotes, sources, confidence tags: `docs/RESEARCH.md`.
- Trial results: `docs/TRIALS.md` · Engineering decisions: `docs/DECISIONS.md`.
- Clock: deadline 2026-12-11 07:45 UTC (13:15 IST).

## 1. Scope

| Item | Decision | Reference |
|---|---|---|
| Plan in force | Bangkok Comprehensive Plan 2013 (B.E. 2556) | RESEARCH §1 |
| Zone | พ.3 (clause 20) | RESEARCH §10 |
| Building types | Condo (primary); Office (second type, so the type input changes rules) | RESEARCH §4b |
| Demo site A | Rama IV car park, OSM way 500230825, ≈9,043 m², sub-zone พ.3-27, Rama IV right-of-way 30 m, ≈820 m to MRT | RESEARCH §10 |
| Demo site B | Ratchadaphisek brownfield, OSM way 1186804687, ≈15,672 m², <500 m to MRT | RESEARCH §10 |

## 2. Rules the engine implements

### 2a. Confirmed / sourced rules (RESEARCH tags CONFIRMED or SOURCED)

| ID | Rule | Effect in the tool | Tag |
|---|---|---|---|
| P-FAR | FAR ≤ 7 (clause 20(1)) | Max GFA = 7 × site area | CONFIRMED |
| P-OSR | Open space ≥ 4.5 % of GFA; ≥ 50 % of it permeable (clause 20(2)) | Limits covered footprint | CONFIRMED |
| P-USE | Condo GFA > 5,000 m² needs road ROW ≥ 16 m; > 10,000 m² needs ≥ 30 m; either waived within 500 m of a rail station (clause 20(9)) | Caps GFA | CONFIRMED |
| P-USE-O | Office: same tiers (clause 20(11)) | Caps GFA | SOURCED |
| B-R1 | High-rise (≥ 23 m) or ≥ 10,000 m²: ≥ 12 m frontage on road ROW ≥ 10 m (GFA ≤ 30,000 m²) or ≥ 18 m (> 30,000 m²) (Reg. 33 cl. 2) | Gates high-rise; caps GFA/height | CONFIRMED |
| B-S1 | High-rise / ≥ 10,000 m²: 6 m from every boundary and road, incl. basement (Reg. 33 cl. 4) | Inward offset | CONFIRMED |
| B-OS | Residential high-rise: open space ≥ 30 % of site (Reg. 33 cl. 6) | Limits footprint (max with P-OSR) | CONFIRMED |
| B-S2 | 6 m uncovered fire road around building (Reg. 33 cl. 3) | Checklist | CONFIRMED |
| B-H1 | Height at a point ≤ 2 × distance to far edge of nearest road; wider road on corner plots (Reg. 55 cl. 44–46) | Sloped height plane | SOURCED |
| B-S3 | Below 23 m: road setback 6 m from centreline (< 10 m road), W/10 (10–20 m), 2 m (> 20 m) (Reg. 55 cl. 41) | Per-edge offset | SOURCED |
| B-S4 | Below 23 m: openings 2 m (≤ 9 m tall) / 3 m (9–23 m) from side/rear (Reg. 55 cl. 50) | Per-edge offset | SOURCED |
| B-FAR | FAR ≤ 10 (Reg. 33 cl. 5) | Shown; superseded by P-FAR | CONFIRMED |
| I-PARK, I-EIA | Parking 1/unit or 1 per 120 m²; EIA at ≥ 80 units or ≥ 4,000 m² | Info only, not pass/fail | SOURCED |
| X-BONUS | FAR bonus ≤ +20 % (clauses 55–57) | Optional toggle, off by default | SOURCED |

### 2b. Assumptions (INTERPRETATION — labelled and visible in the UI)

| ID | Assumption | Why needed |
|---|---|---|
| A1 | Indoor parking, corridors and plant rooms count as floor area; balconies count; roof deck does not | Reg. 33 definition is silent on parking (RESEARCH §6) |
| A2 | Station distance measured from OSM station/entrance nodes, not platform edges | Law says platform edge; underground platforms are rarely mapped |
| A3 | Untagged OSM building height = levels × 3.2 m, else 12 m | Most OSM buildings lack heights |
| A4 | Floor-to-floor 3.2 m (residential), 4.0 m (podium) | Needed to convert height to floors |
| A5 | A plot edge facing a road is the road boundary (no widening line) | No road-widening data |
| A6 | Office tier uses "พื้นที่ประกอบการ" (business floor area) ≈ GFA | Clause 20(11) uses business area, not GFA |

### 2c. Unresolved — NOT built (from RESEARCH §8–9)

- Sub-zone พ.3-16 shows FAR 8 / OSR 4 in BMA GIS vs 7 / 4.5 in the clause → engine uses the clause table; GIS mismatch is flagged.
- Gazette originals not opened directly (403) → candidate to spot-check clause 20 and Reg. 33 cl. 2–6.
- Post-2021 amendments; 2023 section-35 plan amendment; parking rate for Khlong Toei; EIA row 31 after 2025.
- Airport height surfaces and riverside/Rattanakosin caps → out of scope, stated in UI.
- Whether demo plots are still vacant → imagery check.

## 3. Architecture

- Vite + React + TypeScript, static deploy. MapLibre GL JS + OpenFreeMap basemap; terra-draw for drawing.
- All geometry in metres: lon/lat → UTM 47N (EPSG:32647) via proj4 at the map boundary only.
- Polygon offset/boolean: Clipper2 (`clipper2-js`). Triangulation: earcut. Tests: vitest + fast-check.
- 3D: deck.gl over MapLibre (preferred) or Three.js — decided by trial T4.

```
src/engine/   pure TS, no DOM, unit-tested — geo, setback, rules (data + citations), envelope, designs, checklist
src/data/     pre-baked GeoJSON: zone, roads + BMA right-of-way, buildings, stations
src/ui/       React + map (after trials)
trials/       throwaway trial pages that import src/engine
scripts/      data bake scripts
tests/        engine tests
```

Principle: trials build the real engine modules and their tests; only the trial pages are throwaway.

## 4. Technical trials

Order: T2 → T3 → T1 → T5 → T4 (pure logic first; highest correctness risk first). Time limits are hard: on expiry, switch to the fallback and log it in DECISIONS.md.

### T1 — Draw any polygon on a real map; accurate area · limit 1.5 h
- **Success:** draw, drag, add and delete vertices over the demo site; area within 0.1 % of an independent reference; recompute < 5 ms per edit; self-intersecting polygons flagged, not computed.
- **Test:** (a) 100 × 100 m square built in UTM and inverse-projected → 10,000 m² ± 1; (b) site A ring vs turf.js geodesic area; (c) BMA zone polygon พ.3-27 vs the GIS area attribute; (d) draw a bow-tie by hand → flagged.
- **Fallback:** terra-draw → mapbox-gl-draw (MapLibre-compatible) → own draggable vertex markers. Area: geodesic (turf) if projection error exceeds 0.1 %.

### T2 — Per-edge setbacks on any polygon, including concave · limit 3 h (highest risk)
- **Method:** buildable = plot − union over edges of capsule(edge i, distance d_i). This is exactly "every point at least d_i from edge i", so it holds for concave plots and mixed distances. Clipper2: inflate each edge as an open path with round ends, then difference; integer-scaled to mm.
- **Success:** matches analytic cases; empty and multi-part results handled; < 5 ms for a 50-vertex plot.
- **Test (vitest):** square 40 × 40, d = 6 → 784 m²; rectangle with front 6 / others 3 → analytic; L-shape → analytic incl. rounded reflex corner; 10 m-wide strip, d = 6 → empty; dumbbell → two parts; property tests on random simple polygons: result inside plot, every vertex ≥ d_i − 1 mm from edge i, area non-increasing as any d_i grows, d = 0 returns plot; real site A with 6 m all round.
- **Fallback:** JSTS buffer + difference → polygon-clipping with hand-built capsule polygons. If too slow while dragging: compute on a 50 ms debounce and on drop.

### T3 — Floor area, open space and height, calculated independently · limit 2 h
- **Build:** rules as data (value, Thai quote, clause, URL, tag) + pure functions; each result returns its value **and the rule IDs that bound it**.
- **Success:** every case below matches the hand calculation and names the binding rule; boundaries use "≥" for "ไม่น้อยกว่า" and ">" for "เกิน".
- **Test cases (written before code):**

| Case | Inputs | Expected |
|---|---|---|
| SA1 | Site A 9,043 m², condo, Rama IV ROW 30 m, station 820 m | GFA 63,301 m² (P-FAR); B-R1 needs 18 m → pass; P-USE needs 30 m → pass |
| SA2 | Same, only an 11 m soi | P-USE caps GFA at 5,000 m² |
| SA3 | Same, 8 m soi | P-USE 5,000 m²; B-R1 fails → height < 23 m and GFA < 10,000 m² |
| SA4 | 11 m soi, station 400 m (hypothetical) | P-USE waived; B-R1 caps GFA at 30,000 m² (road < 18 m) |
| SB1 | Site B 15,672 m², station < 500 m | FAR cap 109,704 m²; P-USE waived; B-R1 depends on Ratchadaphisek ROW (look up in BMA) |
| OS | GFA 63,301, site 9,043 | P-OSR 2,848.5 m² > B-OS 2,712.9 m² → P-OSR binds; max footprint 6,194.5 m²; permeable ≥ 1,424.3 m² |
| H | 6 m / 20 m behind a 30 m road | 72 m / 100 m |
| Edges | GFA exactly 5,000 / 10,000 / 30,000; ROW exactly 10 / 16 / 18 / 30 | Inclusive/exclusive boundaries as above |

- **Fallback:** ambiguous rule → implement both readings behind an assumption toggle; log in DECISIONS.md.

### T4 — Render plot and permitted envelope in 3D · limit 3 h
- **Envelope model:** slice by floor. Floor k plate = buildable footprint ∩ {points where 2 × distance-to-far-road-edge ≥ top height of floor k}. The height rule becomes a half-plane clip per floor (reuses T2 code), and per-floor areas feed the GFA tally exactly.
- **Render:** deck.gl `MapboxOverlay` on MapLibre — extruded slabs per floor, translucent envelope, plot outline, grey surrounding buildings.
- **Success:** envelope registered on the plot within 0.5 m; sloped road-side face visible; toggling a rule visibly changes the solid; ≥ 50 fps orbiting with ~2,000 surrounding buildings on an integrated-GPU laptop; rebuild < 16 ms per edit.
- **Test:** site A at three camera angles (screenshots); compare plot edge with OSM footprints; FPS from browser performance panel; 200 scripted edits with no frame > 50 ms and no memory growth.
- **Fallback:** Three.js mesh via MapLibre custom layer → standalone react-three-fiber scene in local metres (map only for 2D drawing).

### T5 — Real surroundings from saved data · limit 2 h
- **Bake script:** OSM extract around sub-zone พ.3-27 → GeoJSON buildings (height + "tagged/estimated" flag), roads, rail stations/entrances; join BMA road right-of-way widths by name + proximity; add พ.3 zone polygons from BMA GIS; clip to ~1 km around sites A and B; quantize coordinates.
- **Success:** all layers load from static files, no runtime calls to Overpass/BMA; < 1.5 MB gzipped; parse < 300 ms; Rama IV shows ROW 30 m; site A station distance ≈ 820 m and site B < 500 m; every building has a height and its source.
- **Test:** script prints counts and sizes; spot-check 10 buildings against imagery; station-distance unit tests use those numbers.
- **Fallback:** sparse OSM → Overture buildings for the bbox; too heavy → OpenFreeMap vector-tile building layer (has heights) rendered natively.

### Exit gate
T2 and T3 tests green; T1, T4 and T5 shown together on site A in one page. Any fallback used is recorded in DECISIONS.md.

## 5. Implementation sequence and time budget

Remaining at plan time (Wed 9 Dec ~12:20 UTC): ≈ 43 h. Trial limits total 11.5 h, but T1/T5 overlap with T2/T3, so the plan below allows ~8 h.

| UTC window | Hours | Work |
|---|---|---|
| Wed 12:30–16:30 | 4 | Scaffold; T2 setback engine + tests; T3 rules + tests |
| Wed 16:30–20:30 | 4 | T1 map/draw; T5 data bake; T4 3D envelope |
| Wed 20:30–21:00 | 0.5 | Exit gate review → TRIALS.md, DECISIONS.md |
| Wed 21:00 – Thu 03:00 | 6 | Sleep |
| Thu 03:00–11:00 | 8 | App shell: inputs (plot, road edge + ROW, building type), rules panel with citations, rule toggles, live updates |
| Thu 11:00–17:00 | 6 | ≥ 2 design generators (podium + tower; slab/courtyard), floor-area tables, pass/fail checklists |
| Thu 17:00–21:00 | 4 | Polish, break-it pass, performance, deploy, README |
| Thu 21:00 – Fri 02:00 | 5 | Sleep |
| Fri 02:00–06:30 | 4.5 | Fixes; candidate writes one-pager and setup answers; transcripts (key redacted); submission doc |
| Fri 06:30 | — | Submit (75 min buffer before 07:45 deadline) |

Cut order if behind: draft-plan overlay → office type → FAR bonus toggle → third design.

## 6. Logs

| File | Contents |
|---|---|
| `docs/TRIALS.md` | Per trial: date/time, what was run, measured numbers, pass/fail, screenshots |
| `docs/DECISIONS.md` | Engineering decisions: choice, alternatives, reason, evidence (trial or research ref) |
| `docs/RESEARCH.md` | Rules and sources (updated only when a rule changes, with a dated note) |

## 7. Break-it checklist (before deploy)

Self-intersecting polygon · sliver or 10 m-wide plot (empty envelope) · plot with no road edge · plot across zone boundary or outside พ.3 · 200-vertex plot · road ROW 0, blank or huge · corner plot with two roads · rapid dragging · low-end GPU / small screen.

## 8. Privacy

No access keys, credentials or private transcript contents in this repo or the public plan. Private material lives in `.private/` (git-ignored). Transcripts are shared only with the access key redacted.
