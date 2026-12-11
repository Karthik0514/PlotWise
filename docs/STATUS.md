# Status — running list

Updated: 2026-12-11 05:15 UTC. Deadline: 2026-12-11 07:45 UTC.

## Complete
| Item | Evidence |
|---|---|
| T2 setback engine | tests, TRIALS T2 |
| T3 rules (FAR, condo size vs road, station exception, open space, B-R1 access, height cap) | 48 tests, TRIALS T3 |
| T1 map, editable plot, geodesic area, frontage | tests; **manually verified by the candidate in Chrome** |
| T5 surroundings (814 buildings, 395 roads) | tests; **manually verified by the candidate in Chrome** |
| T4 permitted envelope | 23 tests incl. independent exact check; headless browser 9/9; manual check: switching to/from the envelope view confirmed by the candidate |
| Application shell: plot editing, zone/road/ROW/building-type inputs, rule options, rules panel with Thai clauses/sources/status, envelope panel, 2 concepts with floor-area tables and pass/fail checklists, limits panel, mobile layout | 153/153 tests; headless 18/18 on dev and production build |
| Review fixes: limiting-rule calculation shown, no-frontage explained (gap line, what-if), zoning applied vs mapped, station caveat with sensitivity, expandable checklist items, envelope/concept rendering bug fixed | 175/175 tests; headless 38/38 (dev + production at /PlotWise/); TRIALS "Review fixes and PlotWise redesign" |
| PlotWise redesign: landing page, guided steps, KPI band, provenance chips, rule map highlights, concept comparison cards, report (print/PDF), mobile layout | same; D64–D76 — **not yet pushed** (local changes) |
| Guided tour, "?" help and Help menu (D77–D79) | `tests/tour.test.ts`; `scripts/browser-tour.mjs` on dev and production build; **candidate's manual walkthrough pending; not pushed** |
| Road-overlap warning; road land left out of every figure (D80–D82) | `tests/row-overlap.test.ts`; `scripts/browser-overlap.mjs`; **warning and report checked by the candidate** |
| Faster setbacks (D83); 5 ms speed-test limit unchanged | 206/206 tests; headless overlap 21/21, app 38/38, tour 48/48 on dev and production build |
| Own-plot drawing, editing and GeoJSON import; rebuilt concept massing; contextual explanations (D84–D88) | 277 tests; `scripts/browser-plot.mjs`; **candidate's review pending** |
| Surrounding buildings on by default; PDF page breaks; road widths shown to 2 decimals (D89–D90) | 281 tests; PDF export of the four example plots; **candidate's review pending** |
| Concepts C to F: single slab, courtyard, stepped tower, multiple towers, with trade-offs, comparison table and report section (D91–D92) | 318 tests incl. 9 hand-drawn plots and tightened limits; `scripts/browser-app.mjs` 42 checks; **candidate's review pending** |
| Deploy pipeline (GitHub Actions → Pages; manual trigger only; first run 2026-12-10) and secret scan | `.github/workflows/pages.yml`, `scripts/check-secrets.py` (0 hits) |
| Public repository https://github.com/Karthik0514/PlotWise (commit c747a41, noreply author) | Verified 2026-12-09: public, remote main = local HEAD, 69 files, no private files, 0 Actions runs |

## Unverified
- **The redesigned PlotWise app and landing page in a real browser** (candidate's manual check pending).
- Report on paper (PDF export checked in headless Chrome).
- Real-GPU smoothness while rotating with envelope + concept + surroundings on.
- T4 numbers / gap toggle / recompute-after-drag, checked by the candidate by eye (automated checks pass).
- Landmark building-height spot check (T5 open item).
- The live GitHub Pages site after the next release (commit 0bcdc93 was published on 2026-12-10).
- **Legal / data (not verifiable in this tool):** plot boundaries (OSM outlines, not parcels); connecting-road widths (A-CONNECT); platform-edge distance (A-PLATFORM); corner-plot relief (U-H3); service roads assumed private (A-PUBLICROAD); absolute height controls (U-ABSHEIGHT); rules marked "Sourced — verify"; BMA data licence for republication (attributed; terms not found).

## Remaining for submission
1. Candidate reviews PlotWise locally (http://localhost:5173/ and /app.html); fixes from that review.
2. Commit and push the redesign (with approval); enable Pages (GitHub Actions source) and run the workflow when deployment is approved; check the live URL.
3. Candidate's check of the live site.
4. Candidate writes the one-pager, best project and about-you sections, and the setup answers (Claude does not write these).
5. Transcripts: redacted copies (access key removed) in a separate folder; originals untouched.
6. Submission via `submit_application` before the deadline.

## Optional (only if everything above is done)
Web Worker for envelope/concepts; office building type; Overture building heights; all-zone data.
