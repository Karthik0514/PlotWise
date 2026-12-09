# Bangkok Plot Envelope

A browser tool that answers: **what condominium can be built on this Bangkok plot?** Draw or adjust a plot in zone พ.3 to see:

1. the rules that apply (floor area ratio, open space, setbacks, road-width tests, road-height rule), each with its Thai clause, source and status (confirmed, single-source or interpretation);
2. the **permitted 3D envelope**: the legal volume, built floor by floor;
3. **two condo massing concepts** inside it, each with a floor-area table and a pass/fail checklist.

Everything runs in the browser from data snapshots taken on 2026-12-09; there is no server.

> Feasibility aid, not a permit determination. Plot outlines are OpenStreetMap land-use outlines, **not surveyed title-deed parcels**. Assumptions and unresolved legal questions are shown in the app (Rules, Envelope and Limits tabs) and listed in `docs/DECISIONS.md`.

## Run locally

```bash
npm ci
npm run dev        # http://localhost:5173/  (trial evidence page: /trials/t1.html)
npm test           # 153 unit/property tests (vitest)
npm run typecheck
npm run build      # → dist/ ; set VITE_BASE=/<repo>/ for a sub-path host such as GitHub Pages
npm run check:browser -- http://localhost:5173/ <screenshot-dir>   # headless app check (needs Chrome)
```

## How it works

| Step | Code | Notes |
|---|---|---|
| Site geometry: geodesic area, frontage per road, station distance | `src/engine/geo.ts`, `frontage.ts`, `site.ts` | UTM 47N for planar work, geodesic area on WGS84 |
| Rules: permitted floor area, binding rule, flags | `src/engine/rules/` | Rule catalogue with Thai text and clause: `rules/catalog.ts` |
| 6 m setback footprint | `src/engine/setback.ts` | Clipper2, mm grid, every vertex re-verified |
| Permitted envelope | `src/engine/envelope.ts` | Per floor: footprint minus everything too close to a road for that height (Reg. 55 ข้อ 44) |
| Concepts + checklists | `src/engine/concepts.ts` | Each concept floor is cut from the envelope floor at the same level, then re-checked independently |
| App | `index.html`, `src/app/` | MapLibre GL + terra-draw; heavy work runs 350 ms after the last edit |

## Data

`data/README.md` gives provenance: OpenStreetMap (ODbL), BMA road widths (ROAD_BMA) and BMA zoning, all retrieved 2026-12-09. `data/raw/` keeps the dated snapshots; `scripts/build-sites.mjs` and `scripts/bake-context.ts` rebuild the derived files.

## Records

- `docs/RESEARCH.md`: the legal research, with a status for each rule.
- `docs/DECISIONS.md`: every design and interpretation decision.
- `docs/TRIALS.md`: trial results and manual browser verifications.
- `docs/STATUS.md`: what is complete, what is unverified, and what remains.
