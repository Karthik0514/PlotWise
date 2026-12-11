# Trial results

Format per entry: trial · UTC time · what ran · measured numbers · pass/fail · notes. Plan and success criteria: `PLAN.md` §4.

## T2 — Per-edge setbacks · 2026-12-09 · **PASS**

Code: `src/engine/setback.ts`, `src/engine/geom.ts` · Tests: `tests/setback.test.ts` (`npm test`).

| Check | Criterion | Result |
|---|---|---|
| Square 40×40, 6 m all round | 784 m² | pass (within 2 m² conservative pad) |
| Rectangle 50×30, front 6 / others 3 | 924 m² | pass; same result when ring given clockwise |
| Concave L, 6 m | 420 − 9π = 391.73 m² (rounded reflex corner) | pass |
| 10 m strip, 6 m | empty | pass |
| Dumbbell | 2 parts | pass |
| Zero setbacks | plot area | pass (≤ perimeter × 0.5 mm rounding) |
| Bow-tie ring | flagged self-intersection | pass |
| Property, 1,000 random star plots (convex + concave), random d_i 0–10 m | every result vertex inside plot and ≥ d_i from edge i, **zero tolerance** | pass |
| Property, 300 runs | area never increases as any d_i grows | pass |
| Cross-check vs ClipperOffset reference | agree within perimeter × 12 mm | pass (300 runs) |
| Performance | 50-vertex plot < 5 ms | **3.67 ms** mean (Node/vitest); 20-vertex ≈ 2 ms |

Stable: 3 consecutive full runs green; `tsc --noEmit` clean.

Problems found and fixed during the trial:
1. `executePolyTree` in clipper2-js 1.2.4 returns an empty tree → grouped flat output ourselves (D6).
2. Open-path offset `delta` is the full width, not the radius → 6 m setbacks were applied as 3 m (D7). Caught by the square case (1,156 = 34², not 784 = 28²).
3. `EndType.Joined` and multi-edge polylines gave wrong output → rejected (D8).
4. First version too slow (10–20 ms) → capsules built directly as circumscribed polygons; ClipperOffset kept only as a test reference (D9).
5. Safety: results are conservative by design — never closer than d_i, at most ≈ 12 mm farther.

Not yet done (moved to T1, needs projection): real site A polygon with 6 m all round.

## T2 — amendment (found during T3) · 2026-12-09 · **PASS after fix**

While running the full suite for T3, the T2 property test failed in 1 of 4 runs (random inputs differ per run).
- Counterexample 1: an 11-vertex concave plot with setbacks ≈ 10.00 / 9.78 / 10.00 m on 3 edges. A result vertex lay **2.5 cm closer** than the setback to two edges. The vertex was inside the capsule polygons, yet both clipper2-js and polygon-clipping returned it, and only when three specific capsules were subtracted together. Root cause not isolated within the time limit; treated as a degenerate-geometry defect.
- Fix (D11): every result is checked vertex-by-vertex against every setback. On failure → recompute with polygon-clipping → if still failing, add 1 / 5 / 10 / 20 mm to every setback and recompute, verifying against the *original* distances. The result reports `engine`, `verified`, `worstShortfall`, `perturbation`.
- Counterexample 2: setback 5e-324 (denormal) on one edge → a vertex 1.23 mm outside the plot. This is mm rounding (plot vertex + intersection, ≤ 2 × 0.71 mm), not a setback violation; test tolerance corrected to 1.5 mm.
- Regression test added for counterexample 1 (repair path exercised, result verified).
- Stress: 5,000 random plots → 0 fallbacks needed; property test raised to 3,000 runs per suite run; **10 consecutive full runs green (30,000 random plots)**.
- Performance with verification: **4.35 ms** for 50 vertices (target < 5 ms; margin now small).

## T3 — Floor area, open space, height · 2026-12-09 · **PASS**

Code: `src/engine/rules/{types,catalog,calc}.ts` (pure TypeScript, no UI/map imports). Tests: `tests/rules.test.ts`, written before the implementation. **48 tests**, all green; `tsc --noEmit` clean.

Separate calculations: `theoreticalMaxGfa` (P-FAR) · `checkRoadTier` (clause 36: width, frontage, connecting roads, distance — each reported) · `stationException` (clause 20(9) + 37) · `useLimit` (P-USE) · `bcAccessLimit` (Reg. 33 ข้อ 2) · `requiredOpenSpace` (P-OSR, Reg. 33 ข้อ 6, Reg. 55 ข้อ 33) · `heightLimitFromRoad` (Reg. 55 ข้อ 44) · `permittedGfa` (combines caps; reports theoretical vs permitted, binding rule, all limits, flags).

Worked examples (engine output; inputs: site A 9,043 m², Rama IV ROW 30 m, MRT ≈ 820 m by station-node proxy; site B 15,672 m², Ratchadaphisek ROW 40 m (BMA ROAD_BMA, queried 2026-12-09), MRT ≈ 180 m proxy):

| Case | Theoretical (FAR × site) | Permitted | Binding | Height cap | Flags |
|---|---|---|---|---|---|
| A · Rama IV · frontage **not measured** | 63,301 | ≤ 5,000 | P-USE | < 23 m (B-R1) | M-FRONTAGE, A-PLATFORM |
| A · Rama IV · frontage 40 m (hypothetical) | 63,301 | ≤ 63,301 | P-FAR | road plane | A-CONNECT, A-STRIP, A-PLATFORM |
| A · Rama IV · frontage 20 m (hypothetical) | 63,301 | ≤ 10,000 | P-USE (side < 30 m) | road plane | A-CONNECT, A-STRIP, A-PLATFORM |
| A · 11 m soi · frontage 40 m | 63,301 | ≤ 5,000 (Reg. 33 alone: ≤ 30,000) | P-USE | road plane | A-CONNECT, A-STRIP, A-PLATFORM |
| A · 8 m soi | 63,301 | ≤ 5,000 | P-USE | < 23 m | A-PLATFORM |
| B · Ratchadaphisek · frontage not measured | 109,704 | < 10,000 | B-R1 | < 23 m | M-FRONTAGE, A-PLATFORM |
| B · Ratchadaphisek · frontage 60 m (hypothetical) | 109,704 | ≤ 109,704 | P-FAR | road plane | A-CONNECT, A-STRIP, A-PLATFORM |
| B · 11 m soi · platform exactly 500 m · inclusive | 109,704 | ≤ 30,000 | B-R1 | road plane | A-500, … |
| B · 11 m soi · platform exactly 500 m · exclusive | 109,704 | ≤ 5,000 | P-USE | road plane | A-500, … |

Open space, site A at 63,301 m²: P-OSR 2,848.5 m² > Reg. 33 30 % of site 2,712.9 m² → P-OSR binds; max covered footprint 6,194.5 m²; permeable ≥ 1,424.3 m².
Height: 30 m road → 72 m at 6 m setback, 100 m at 20 m; 11 m soi → 34 m at 6 m.

Boundary tests (all pass): GFA 5,000 / 5,000.01; 10,000 / 10,000.01 (P-USE); 9,999.99 / 10,000 (special-large); 30,000 inclusive at 10 m road; height 22.99 / 23; road 16 / 30 m tiers; frontage 29.99 / 30; connecting 11.99 / 12; distance 300 / 300.01; station 499.99 / 500 / 500.01 under both inclusive and exclusive readings.

Fix during T3: the A-CONNECT flag was shown even when it did not affect the result (frontage unknown) → now only when a tier passes *because of* the assumption; 2 tests added.

**Key finding:** with frontage unmeasured, site A's honest answer is 5,000 m², not 63,301 m². Measuring the Rama IV frontage (T1) is now a blocking data requirement for the demo.

## T1 — Real map geometry, area, frontage · 2026-12-09 · **PASS (method) / data gaps found**

Code: `src/engine/geo.ts` (WGS84 ⇄ UTM 47N via proj4; geodesic area via GeographicLib), `src/engine/frontage.ts`, `src/engine/site.ts` (analysis + measured→T3 bridge), `scripts/build-sites.mjs`, `scripts/frontage-gap.mjs`, page `trials/t1.html` + `t1.ts` (MapLibre + OpenFreeMap + terra-draw). Data: `data/raw/*_20261209`, `data/sites.geojson`, provenance in `data/README.md`.

Tests (new): `geo.test.ts` 11 · `frontage.test.ts` 13 · `site.test.ts` 9 · setback margin 2. **Full suite 101/101, 3 consecutive runs; `tsc` clean; `vite build` OK.**

Area method validation:
- Known shapes (square, L, U-notch, irregular 7-gon, 200×2 m sliver) built in UTM → lon/lat → measured: UTM area exact to < 1e-4 m²; geodesic = grid / k² to 2 ppm.
- **Official check:** zone พ.3-27 — our pipeline reproduces BMA `SHAPE.AREA` 1,460,028.70 m² to < 0.01 % from the WGS84 copy, and < 1 m² from the UTM copy.
- UTM grid vs geodesic at the sites: −0.0096 % (k ≈ 0.99995) — ≈ 0.9 m² on site A.

Measured values (snapshot 2026-12-09, OSM outlines):

| | Site A | Site B |
|---|---|---|
| Area, geodesic | **9,049.8 m²** (T3 used 9,043) | **15,684.1 m²** (T3 used 15,672) |
| Area, UTM grid | 9,049.0 m² | 15,682.6 m² |
| Perimeter / vertices | 566.3 m / 20 | 685.3 m / 18 |
| Frontage on a road with official ROW | **none** | **none** |
| Nearest ROW road, gap to ROW edge | Rama IV (ROW 30 m): **25.7 m** | Ratchadaphisek (ROW 40 m): **12.7 m** |
| Mapped between plot and road (`frontage-gap.mjs`) | "A Square" retail land use, a building, a footway, a residential road | footway, recreation-ground strip (MRT line passes underground) |
| Touching carriageways | unnamed service roads (width unknown) | unnamed service roads (width unknown) |
| Nearest station point (proxy) | QSNCC **742 m** (T3 ≈ 820) | QSNCC **61 m** (T3 ≈ 180) |
| T3 on measured inputs (condo) | ≤ 5,000 m², P-USE; < 23 m | < 10,000 m², B-R1 (station exception applies but no frontage) |

Frontage method: boundary sampled every 0.25 m; a sample fronts a road if gap to ROW edge ≤ ±3 m, edge within 20° of the road, road on the outward side, unobstructed line of sight, and not past the road's end. Contiguous samples → one side; longest side per road reported.

Defects found by tests and fixed: frontage counted up to 6.2 m past a road's end (now excluded); analysis 62 ms → 6 ms per edit (reprojection hoisted, roads clipped to the plot's neighbourhood).

Performance: analyseSite on real context **6.2–6.5 ms**; frontage synthetic 50-vertex/10 roads 7–10 ms; T2 50-vertex 4.4 ms.

Not verified: the page was **not exercised in a browser** this session (browser extension unavailable). Dev server serves page, modules, data (HTTP 200); production build succeeds. Interactive editing must be checked by hand.

Limitations: OSM outlines are land-use, not parcels (accuracy unknown, typically 1–5 m in imagery tracing); BMA centreline placement accuracy unknown → ±3 m gap tolerance; ROW edge = centreline ± width/2 (ignores asymmetric ROWs); station distances are boundary→point proxies.

## T1 — addendum: main demo plot selected · 2026-12-09

Search: `npx tsx scripts/find-candidates.ts` → 9 OSM areas inside พ.3-27 with measured frontage on a BMA ROW road (`data/candidates_p3-27.json`); details via `scripts/check-candidates.ts`, rules + SVG via `scripts/candidate-report.ts`.

| | **M — main (way 1186828132)** | **S2 — secondary (way 1186804678)** |
|---|---|---|
| Outline | OSM landuse=commercial, 18 vertices, v2 2023-11-11 — **not a verified parcel** | OSM landuse=construction, 12 vertices, v3 2025-03-07 — **not a verified parcel** |
| Area (geodesic) | 21,981.8 m² | 21,960.4 m² |
| Road / ROW (BMA) | Ratchadaphisek / 40 m | Duang Phithak / 13 m |
| Frontage | 89.7 m, one edge, **gap 2.2–2.3 m** (GAP-2.2; fails at ±2 m tolerance) | 41.7 m |
| Between plot and road (OSM) | footway (MRT tunnel below, Rama III flyover above) | road junction area only |
| Station point (proxy) | QSNCC 104 m | Khlong Toei 21 m |
| Existing buildings mapped | 3 (one 16 storeys) | 0 |
| Condo, T3 on measured inputs | **≤ 153,872 m², P-FAR binds**; tiers pass-assumed | **≤ 30,000 m², B-R1 binds**; 16/30 m tiers fail |
| Flags | GAP-2.2, A-CONNECT, A-STRIP, A-PLATFORM, EXISTING | A-CONNECT, A-STRIP, A-PLATFORM |

Sites A and B: unchanged (historical; results above). Tests: 105/105.

**T1 interactive behaviour (draw / drag / edit in a browser): NOT YET VERIFIED.** Browser automation unavailable; manual test pending.

## T1 — browser issue: blank map canvas · 2026-12-09 · **FIXED (automated); manual re-test pending**

Reported by user: page UI, controls, scale bar and attribution load in Chrome; map canvas blank — no basemap, plot, ROW band or stations.

Diagnosis (headless Chrome via `scripts/browser-check.mjs`, puppeteer-core driving the installed Chrome):
- Map container valid (1000 × 900 px, canvas present). Not a sizing/centre/zoom problem.
- `GET /node_modules/.vite/deps/maplibre-gl-worker.mjs` → **HTTP 504**; console `Error: Worker failed to load`.
- **Root cause:** maplibre-gl 6 loads its web worker via `new URL('./maplibre-gl-worker.mjs', import.meta.url)`. Vite's dependency pre-bundling copies maplibre into `node_modules/.vite/deps/` without the worker file, so the URL resolves to nothing. Without the worker the style never parses, `load` never fires, and the page (which waits for `load` before adding overlays and terra-draw) shows nothing — which is why even the overlays were missing.
- Fix: `optimizeDeps.exclude: ['maplibre-gl']` in `vite.config.ts` (served from `node_modules/maplibre-gl/dist/`, worker alongside). Dev-server restart with a cleared `.vite` cache required.
- During the fix, deleting the cache under a running server produced transient "504 Outdated Optimize Dep" errors, and an orphaned Vite process held port 5173; both cleared by a clean restart. Not part of the original cause.
- Secondary issue found: our label layers used MapLibre's default font stack, which OpenFreeMap does not serve (glyph 404s). Fixed: `text-font: ['Noto Sans Regular']`. Empty favicon added (404 noise).

After fix — `scripts/browser-check.mjs`: style loaded (123 layers), 20 tiles, overlays present, plot in terra-draw, view centred on plot at z17.7. `scripts/browser-interact.mjs` (headless, scripted mouse): **9/9 PASS** — load main plot (21,981.8 m², 89.7 m), drag vertex (area and frontage update live), midpoint adds vertex, right-click deletes vertex, reset, secondary site (B-R1 30,000), site A (no frontage), draw new plot; **0 page errors, 0 console errors, 0 HTTP ≥ 400**.

Status: **T1 interactive behaviour NOT marked verified** — headless scripted checks pass; awaiting the user's manual test in Chrome.

Observation: the main plot's south-west side runs 3.3 m from the Rama IV ROW edge (BMA ROW 30 m) — just outside the ±3 m tolerance, so not counted as frontage. Possible second frontage; unresolved, same data-accuracy caveat as GAP-2.2.

## T1 — manual browser verification · 2026-12-09 · **PASS (verified by the candidate)**

Performed by the candidate (Surya Sailendra Karthik) in Chrome, after a hard refresh of http://localhost:5173/trials/t1.html following the D32 fix. Map visible. Confirmed working: dragging vertices updates measurements; adding and deleting vertices; reset to source; switching between all four sites (M, S2, A, B); drawing a new plot. Complements the headless scripted checks (9/9). **T1 interactive behaviour: VERIFIED.**

## T5 — Real surroundings from saved data · 2026-12-09 · **PASS (automated); manual 3D check pending**

Code: `scripts/bake-context.ts` (bake), `src/engine/osm.ts` (height + name-join helpers), `scripts/osm-stats.mjs`, `scripts/browser-t5.mjs`; page: "3D surroundings (T5)" toggle on `trials/t1.html`. Output: `data/context/{buildings,roads,rail,zone}.geojson` + `manifest.json`. Tests: `tests/context.test.ts` 17. **Full suite 122/122 (2 runs); `tsc` clean; T1 interaction regression 9/9.**

Coverage (deviation from plan, D35): 500 m around the main plot's centroid ∪ 150 m around sites S2, A, B; clipped by the 2026-12-09 OSM snapshot (reaches 470 m north of M). No new download; BMA server unreachable during T5 (TLS error, 2026-12-09 evening), so no new BMA data.

| Measure | Result | Target |
|---|---|---|
| Buildings / roads / stations / entrances / rail lines | 814 / 395 / 3 / 6 / 4 | — |
| Size, gzipped (all layers) | **61 KB** | < 1.5 MB |
| Parse (Node) / fetch+parse in page | 3.6 ms / 16 ms | < 300 ms |
| Runtime hosts contacted | localhost + basemap tiles only | no OSM/BMA calls |
| Every building has height + source | yes | yes |
| Heights from data | **29 of 814 (3.6 %)**: 2 height tags, 27 storey counts | — |
| Heights estimated (2 storeys × 3.2 m) | **785 (96.4 %)** | flagged |
| Roads with BMA ROW joined | 99 of 395 | — |
| Join checks | Ratchadaphisek 40, Rama IV 30 (40.6 on another section, per BMA), Duang Phithak 13, Kasem Rat 38.1, Soi 22 11, Soi 26 11.4 | known values |
| Station proxy (context layer) | M 104 m, S2 21 m, A 742 m, B 61 m | consistent with T1 |

Join method: fold names (drop brackets, ถนน/ซอย prefix, spaces; ฏ→ฎ because BMA spells ถนนเกษมราษฏร์), then the nearest same-name BMA line with mean distance ≤ 30 m. Rejected 15 same-name segments 100–500 m beyond the end of BMA's centreline or on flyover ramps — width left unknown, not extrapolated. 246 unnamed and 34 named-but-not-in-BMA roads: width null.

Defects found and fixed: roads were included only if a vertex fell inside the radius (missed long segments) → segment distance; Duang Phithak (566 m from M) outside the radius → per-site margin.

Spot-check list (tagged heights, for comparison with imagery/knowledge — **not independently validated**): Life Rama 4–Asoke 135.8 m (39 fl); unnamed 37 fl 118.4 m; unnamed commercial 30 fl 96 m; main-plot building 16 fl 51.2 m; FYI Center 12 fl 38.4 m; Modena hotel 12 fl; QSNCC 23 m (height tag).

Not achieved / limitations:
- **No independent building-height source.** Plan fallback (Overture) not attempted within the time limit; OpenFreeMap's extrusions derive from the same OSM tags. Estimated heights are shown in a different colour and labelled in the popup.
- Only zone polygon พ.3-27 (no neighbouring zones) — BMA unreachable.
- 6 multipolygon buildings with multiple/incomplete outers skipped; 2 building:part features skipped.
- Headless frame time 88 ms is software rendering (SwiftShader) — **not** a performance measurement. Real-GPU frame rate must be checked in Chrome.

**T5 3D view in a real browser: NOT YET VERIFIED** — awaiting the candidate's manual check.

## T5 — manual browser verification · 2026-12-09 · **PASS (verified by the candidate)**

Performed by the candidate (Surya Sailendra Karthik) in Chrome on http://localhost:5173/trials/t1.html. Confirmed: 3D buildings and roads render correctly; rotation works; clicking a building shows its height and data source; switching between the four sites works; returning to 2D works; plot editing still works after returning to 2D. **T5 3D view: VERIFIED.**
Not reported in this check (remain open): landmark height spot-check against imagery; subjective frame-rate on the real GPU.

## T4 — Permitted 3D envelope · 2026-12-09 · **PASS (automated); manual 3D check pending**

Code: `src/engine/envelope.ts` (floor-plate envelope, far-edge construction, H1 allowed height), `src/engine/envelope-geo.ts` (slabs for rendering), `subtractCapsules` added to `src/engine/setback.ts`, `envelopeRoadsFor` in `src/engine/site.ts`, `scripts/envelope-report.ts`, `scripts/browser-t4.mjs`; page: "Envelope (T4)" toggle on `trials/t1.html`. Tests: `tests/envelope.test.ts` **23**. **Full suite 145/145 (2 runs); `tsc` clean; T1 9/9 and T5 browser regressions clean.**

Model: floor k = [k·3.2, (k+1)·3.2] m. plate_k = S1 footprint (6 m all edges, T2) − ⋃ capsules(far ROW edge segments, r = top_k/2 + allowance). Stack stops at a height cap (B-R1 < 23 m), an empty plate, or a 400 m safety limit. Rendered slabs are generated from the same plates.

How each rule shapes the volume:
| Rule | Effect in the envelope |
|---|---|
| S1 6 m (Reg. 33 ข้อ 4, CONFIRMED) | every plate inside the T2 footprint |
| H1 h ≤ 2 × distance to far side of the nearest public road (Reg. 55 ข้อ 44, SOURCED) | capsule subtraction per floor → stepped slopes away from each road |
| B-R1 < 23 m when access fails (T3) | height cap |
| FAR / P-USE / B-R1 GFA caps (T3) | not geometric: capacity Σ plates compared with permitted → achievable = min |
| Open space (T3) | not geometric: ground plate compared with max covered footprint |
| S2 fire lane | assumed inside the 6 m band (A-S2) |

Analytic tests (all pass): one road (each floor area = 48 × (34 − max(6, t/2 − 20)); break at 52 m; last floor 105.6 m; 33 floors); gap as-mapped vs assumed-zero; large gap (25 m) never assumed zero; < 23 m cap → 7 floors; cap exactly on a floor top inclusive/exclusive; empty footprint; corner plot with two roads (closed form). Property test (60 random plots/roads): every plate vertex ≥ 6 m from every edge and top ≤ allowed height at that vertex; plates nested; capacity = Σ.

Real sites (condo, snapshot 2026-12-09):
| | M (main) | S2 | A (hist.) | B (hist.) |
|---|---|---|---|---|
| H1 roads | Ratchadaphisek 40, Rama IV 30, Sunthon Kosa 31.25 (gaps 2.2–3.3 → assumed 0), Rama III 50 | Duang Phithak 13, Rama IV 30/40.6/40.8 | Rama IV 30 (gap 25.7), Kasem Rat, Soi 22, Soi 26 | Ratchadaphisek 40 (gap 12.7), … |
| Floors · max top | **83 · 265.6 m** (road plane) | 93 · 297.6 m (road plane) ✱ | 7 · 22.4 m (B-R1 cap) | 7 · 22.4 m (B-R1 cap) |
| Allowed height 6 m behind mid-frontage | **92.0 m** (= 2 × (40 + 6)) | 35.4 m ✱ | — | — |
| Envelope capacity | 857,443 m² | 838,373 m² ✱ | 40,780 m² ✱ | 82,293 m² |

✱ **Corrected 2026-12-09 (during app build):** the first version of this table had S2 = 34 floors · 108.8 m, 35.6 m, 564,068 m² and A = 39,625 m². Those were copied from a run made before the T4 speed/over-restriction fixes. Re-running `npx tsx scripts/envelope-report.ts` on the final engine gives the values above. Conclusions unchanged: on S2 the floor-area cap (B-R1, ≤ 30,000 m²) binds long before geometry. The S2 front of the envelope is low (35.4 m near the 13 m road); the tall part sits far back, near Rama IV.

| Permitted (T3) | ≤ 153,872 (P-FAR) | ≤ 30,000 (B-R1) | ≤ 5,000 (P-USE) | < 10,000 (B-R1) |
| Achievable | 153,872 — floor-area rule binds | 30,000 | 5,000 | < 10,000 |
| Ground plate vs max covered footprint | 17,968 vs 15,058 → design must leave ≥ 6,924 m² open | 17,694 vs 15,372 | 5,826 vs 6,335 | 11,756 vs 10,979 |

Independent check (in the test suite, site M): exact far edges (unsimplified, no chords) evaluated at every plate vertex (sound) and on a 1 m grid over the footprint (tight: exact max 267.3 m vs engine 265.6 m = highest whole floor).

Defects found and fixed during T4:
1. **Speed: 50.7 s → 0.4 s** for M. Cause: ~309 far-edge segments (BMA centrelines have a vertex every ~1 m, plus chords). Fix: Douglas–Peucker simplification (0.2 m) with the *measured* deviation (0.17–0.19 m) added to the allowance, and per-floor culling of capsules that cannot reach the plate.
2. **Over-restriction of ~10 m** (256 m vs exact 267 m): a 500 m tangential extension of far-edge run ends swung back toward the plot on curved roads. Removed; runs already reach 400 m past the plot.
3. First version also failed verification on M (X-UNVERIFIED, 233.6 m); not reproduced after fixes 1–2; the test suite now checks soundness against exact far edges.

Performance: full envelope M 390–470 ms (headless), A/B ≈ 10 ms. **Plan target < 16 ms per edit not met** → plan fallback used: recompute 300 ms after the last edit (D41). Headless frame rate is software-rendered and not meaningful; real-GPU smoothness to be judged manually.

Browser (headless, `scripts/browser-t4.mjs`, 9/9 PASS, 0 errors): M 83 floors verified; rendered GeoJSON = computed plates (98 slab features, Σ floor areas = capacity exactly); panel numbers = data; drawn on screen; gap toggle changes capacity (857,443 → 889,832 m², max top 265.6 → 272.0 m) and back; site A capped at 7 floors; dragging the frontage vertex recomputes (frontage lost → B-R1 cap → 7 floors) and the rendered source matches again. Screenshots at three camera angles.

**T4 3D envelope in a real browser: NOT YET VERIFIED** — awaiting the candidate's manual check.

## Manual browser verification (T1 / T4 / T5 page) · 2026-12-09 · **PASS (verified by the candidate)**

Performed by the candidate (Surya Sailendra Karthik) in Chrome on http://localhost:5173/trials/t1.html. Confirmed working:
- map rotation and 2D/3D switching;
- switching between Main, Secondary, Site A and Site B;
- drawing a new plot, editing vertices, and resetting to the source outline;
- clicking surrounding buildings to view their information;
- switching to the T4 envelope view and back.

Screenshots: none were received in the session, so none are attached; headless screenshots from `scripts/browser-*.mjs` are reproducible.

Scope of this verification: **interactive behaviour of the page only.** It does not verify the legal parcel boundaries (OSM land-use outlines, not title-deed parcels), the regulatory interpretations and assumptions (A-*, U-* flags in DECISIONS.md / RESEARCH.md), or the correctness of the T4 numbers on screen (covered by automated tests only). Not reported in this check: the specific T4 values, the gap toggle, envelope recomputation after a drag, landmark height spot-check, and real-GPU frame rate.

## Application shell (automated checks) · 2026-12-09 · **PASS (automated); manual browser check pending**

Code: `index.html`, `src/app/{main.ts,style.css,maplibre-worker.ts}`, `src/engine/concepts.ts`, `floorSlabs` in `envelope-geo.ts`, `intersectPolys` in `setback.ts`, rules B-S1/B-S2 added to the catalogue. Tests: `tests/concepts.test.ts` (8). **Full suite 153/153, 3 consecutive runs (~20 s, files sequential); `tsc` clean.**

Concepts (condo; numbers from the app and `scripts/concept-report.ts`):
| Site (permitted, binding) | A · Podium + tower | B · Twin slabs |
|---|---|---|
| M (≤ 153,872, P-FAR) | 120,576 m² (78 %) · 65 storeys · 208.0 m · covers 13,462 m² | 153,847 m² (100 %) · 49 storeys · 156.8 m · covers 3,606 m² |
| S2 (≤ 30,000, B-R1) | 29,622 m² · 21 storeys · 67.2 m | 29,950 m² · 9 storeys · 28.8 m |
| A (≤ 5,000, P-USE; < 23 m) | 3,996 m² · 6 storeys · 19.2 m | 4,817 m² · 2 storeys |
| B (< 10,000, B-R1; < 23 m) | 6,873 m² · 7 storeys | 9,945 m² · 2 storeys |
All concepts: 0 checklist failures. Every concept floor lies inside the envelope floor at the same level (polygon-clipping difference < 0.05 m²), every vertex ≥ 6 m from every plot edge and under the allowed height (independent check).

Defects found and fixed:
1. A slab vertex 0.2 mm inside the 6 m setback (chained mm roundings) → 2 mm inset (D53).
2. The open-space check used the high-rise rule for low-rise concepts → rule now chosen per concept (D55).
3. Production build would show a blank map: maplibre's worker was not emitted → D60. Found by testing the build served under a GitHub-Pages-style sub-path, before any deploy.
4. T2 timing test failed when run in parallel with the new concept tests → files run sequentially (D61).
5. Stale S2/A figures in the T4 table → corrected with a note (see T4).

Browser (headless Chrome, `scripts/browser-app.mjs`, **18/18 PASS on the dev server and 18/18 on the production build served at `/bangkok-plot-envelope/`**, 0 console errors, 0 HTTP errors): main plot loads with envelope and both concepts (first result ~4.5 s incl. map tiles; envelope + concepts 0.9–1.2 s); summary strip; rules tab (11 rule cards with status, Thai text, clause, source link); envelope and concepts tabs; concept B rendered floor areas sum exactly to its floor area; sites S2/A/B; ROW override 40 → 20 m labelled and reset; gap toggle; floor height 3.0 m; choosing a road with no frontage triggers the access cap; dragging a corner recomputes everything; drawing a new plot; mobile width 390 px without horizontal overflow.

Performance: envelope + both concepts ≈ 0.9–1.2 s on M (headless, software rendering), so heavy work runs 350 ms after the last edit with a "Computing…" badge; site metrics and rules update every frame. A Web Worker was not used (not needed for correctness; possible improvement).

**Application in a real browser: NOT YET VERIFIED** — awaiting the candidate's manual check.


## Review fixes and PlotWise redesign · 2026-12-09 · **PASS (automated); manual browser check pending**

Requested after the candidate's Chrome review. Engine, legal logic, geometry and data unchanged; all changes are presentation (D64–D76).

**Investigations (reported issues)**

| # | Issue | Finding | Change |
|---|---|---|---|
| 1 | 7,667 m² plot, FAR ceiling 53,670 m², permitted < 10,000 m² | Correct per the rules: the plot has **0 m frontage**, so the Reg. 33 ข้อ ๒ access test (12 m frontage on a road ≥ 10 m) fails → B-R1 caps the building below 10,000 m² and below 23 m. FAR is not the binding limit. Reproduced with a 7,659 m² drawn plot near Soi Sukhumvit 22 (B-R1 binding, < 10,000 m²). | Limit stack on the Rules step (FAR / P-USE / B-R1 with values, smallest marked), "Limited by" in the KPI band, computed what-if (12 m frontage on that road → ≤ 30,000 m²). D66 |
| 2 | Frontage 0.0 m though the plot looks close to roads | Frontage counts only boundary within ±3 m of the road's **right-of-way edge** (not the carriageway centre). The reproduced plot's nearest edge is 9.9 m from the 11 m ROW edge of Soi Sukhumvit 22; site B is 12.7 m from Ratchadaphisek's 40 m ROW. Legally the strip between is not the plot's. Tolerance not changed. | Callout explaining the rule, gap and consequence; red dashed gap line + label on the map; selected road's ROW band highlighted. D68 |
| 3 | Selected vs verified zoning | Previous check used the plot centre only and the zone selector looked authoritative. | Applied zone vs mapped-data status shown separately; outside/partial → "P.3 assumed / Not confirmed" everywhere; zoning-data extent drawn on the map. D67 |
| 4 | 434 m station caveat | Distance is to the mapped station point; law uses the platform edge. For plots relying on the exception the result can change (reproduced plot: < 10,000 → ≤ 5,000 m² if the platform edge were beyond 500 m). | Prominent callout on Site and Rules with margin and computed effect; 500 m ring on the map; KPI warning. D69 |
| 5 | Assumed / unchecked checklist items | Badges only. | Every item expandable: meaning, why it matters, what to verify (permeability, parking, slab separation, A-GFA, H1 assumptions). D72 |
| 6 | Envelope vs concepts vs plot boundary | **Rendering bug**: translucent envelope drawn first hid most of the concept through the shared depth buffer. Also no explicit boundary/setback lines under the volumes, and stale volumes looked current during edits. | Layer order fixed (D70); plot boundary and 6 m setback lines; stale dimming; step-based emphasis (D71). |

**Product/UI**: landing page (real engine drawing, D65), guided steps with Next/Back, KPI band led by permitted area + limiting rule + confidence, provenance chips (Measured / BMA / You entered / Assumed / Not confirmed), rule cards with map highlights, concept comparison cards with drawings and "why the difference", report view (print / PDF), glossary tooltips, first-time hints, toasts, responsive layout.

**Automated results**
- Unit/property tests: **175/175** (`npx vitest run`; 22 new in `tests/presentation.test.ts`: zoning coverage, limit rows, what-ifs leave inputs unchanged, gap geometry = frontage module gap, axonometric renderer, hero.json = fresh engine output, every rule/checklist item explained, soi naming). Typecheck clean.
- Headless browser (`scripts/browser-app.mjs`): **38/38** on the dev server and on the production build served at `/PlotWise/`; no page errors, console errors or HTTP ≥ 400. Covers landing → CTA, KPI band, rules + highlights, step navigation, envelope, concept cards, checklist expansion (parking, permeability), concept switch (rendered Σ = GFA), report open/close, 2D/3D, layer toggle, all four example sites, no-frontage explainer + gap line, station sensitivity, ROW override/reset, gap mode, floor height, road choice, corner drag (stale dimming seen), drawing a plot outside the zoning data (not-confirmed labels), soi naming, mobile layouts (no overflow).
- Render cost after the heavy step: 35–115 ms (incl. two concept drawings); heavy compute unchanged (~0.9–1.5 s headless/SwiftShader).

**Not verified**: appearance and smoothness in the candidate's real Chrome (manual check pending); print output on paper/PDF (print CSS written, not printed).

## Own-plot workflow and concept massing · 2026-12-10 · **PASS (automated); candidate's review pending**

The concept figures in "Application shell" above are superseded (D84, D85). Permitted figures are unchanged.

| Site (permitted) | A · Podium + tower | B · Twin slabs |
|---|---|---|
| M (≤ 153,872) | 120,576 → 113,559 m² (74 %) · 63 storeys · 201.6 m | 153,847 → 141,608 m² (92 %) · 53 storeys · 169.6 m |
| S2 (≤ 30,000) | 29,622 → 29,960 m² | 29,950 → 29,985 m² |
| A (≤ 5,000) | 3,996 → 4,985 m² | 4,817 → 4,998 m² |
| B (< 10,000) | 6,873 → 9,990 m² | 9,945 → 9,994 m² |

`tests/massing.test.ts` runs the four sites and seven hand-made plot shapes: no checklist failure, inside the envelope, no unsupported floor, areas add up, A = podium with one tower, B = two slabs at least 12 m apart or an explicit "does not fit". `scripts/browser-plot.mjs` draws, edits and imports plots with real mouse and touch input.
