# Status — running list

Updated: 2026-12-09 15:40 UTC. Deadline: 2026-12-11 07:45 UTC.

## Complete
| Item | Evidence |
|---|---|
| T2 setback engine | tests, TRIALS T2 |
| T3 rules (FAR, condo size vs road, station exception, open space, B-R1 access, height cap) | 48 tests, TRIALS T3 |
| T1 map, editable plot, geodesic area, frontage | tests; **manually verified by the candidate in Chrome** |
| T5 surroundings (814 buildings, 395 roads) | tests; **manually verified by the candidate in Chrome** |
| T4 permitted envelope | 23 tests incl. independent exact check; headless browser 9/9; manual check: switching to/from the envelope view confirmed by the candidate |
| Application shell: plot editing, zone/road/ROW/building-type inputs, rule options, rules panel with Thai clauses/sources/status, envelope panel, 2 concepts with floor-area tables and pass/fail checklists, limits panel, mobile layout | 153/153 tests; headless 18/18 on dev and production build |
| Deploy pipeline (GitHub Actions → Pages) and secret scan | `.github/workflows/pages.yml`, `scripts/check-secrets.py` (0 hits) |

## Unverified
- **The application in a real browser** (candidate's manual check pending).
- Real-GPU smoothness while rotating with envelope + concept + surroundings on.
- T4 numbers / gap toggle / recompute-after-drag, checked by the candidate by eye (automated checks pass).
- Landmark building-height spot check (T5 open item).
- The live GitHub Pages deployment (not yet published).
- **Legal / data (not verifiable in this tool):** plot boundaries (OSM outlines, not parcels); connecting-road widths (A-CONNECT); platform-edge distance (A-PLATFORM); corner-plot relief (U-H3); service roads assumed private (A-PUBLICROAD); absolute height controls (U-ABSHEIGHT); rules marked "Sourced — verify"; BMA data licence for republication (attributed; terms not found).

## Remaining for submission
1. Candidate signs in to GitHub, creates the public repo and enables Pages (GitHub Actions source); push; check the live URL.
2. Candidate's manual browser check of the app (local, then live).
3. Fixes from that check.
4. Candidate writes the one-pager, best project and about-you sections, and the setup answers (Claude does not write these).
5. Transcripts: redacted copies (access key removed) in a separate folder; originals untouched.
6. Submission via `submit_application` before the deadline.

## Optional (only if everything above is done)
Web Worker for envelope/concepts; third concept; office building type; Overture building heights; all-zone data.
