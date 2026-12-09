# Data provenance (T1)

All measurements are reproducible from the dated raw snapshots in `data/raw/`:
`node scripts/build-sites.mjs` → `data/sites.geojson`.

| File | Source | Retrieved | CRS | Licence |
|---|---|---|---|---|
| `raw/osm_p3-27_20261209.osm` | OpenStreetMap API `map` call, bbox 100.5527,13.7110,100.5701,13.7257 | 2026-12-09 | WGS84 (EPSG:4326) | © OpenStreetMap contributors, ODbL 1.0 |
| `raw/bma_road_p3-27_20261209.geojson` | BMA `cpudgiapp.bangkok.go.th/arcgis/rest/services/ROAD/ROAD_BMA/MapServer/0` (same bbox) — centrelines + official `ROAD_WIDTH` (ROW, m) | 2026-12-09 | WGS84 (server reprojects from EPSG:32647) | © Bangkok Metropolitan Administration |
| `raw/bma_zone_p3-27_wgs84_20261209.geojson` | BMA `GI_Platform/BMAGI_Planing/MapServer/1`, `LUP_SUBZON = 'พ.๓-๒๗'` | 2026-12-09 | WGS84 | © BMA |
| `raw/bma_zone_p3-27_utm47_20261209.json` | same polygon, `outSR=32647` (validation of area method) | 2026-12-09 | UTM 47N (EPSG:32647) | © BMA |

| Feature in `sites.geojson` | What it is | What it is NOT |
|---|---|---|
| `site` A (OSM way 500230825), B (way 1186804687) | OSM land-use outlines (car park; brownfield) | Surveyed title-deed parcels — **not available** (BMA `BMA_Parcel`, `Taxmap` folders are empty; Land Department data is not open) |
| `bma-road` | Centreline + official ROW width | Kerb/ROW edge geometry (derived as centreline ± width/2; accuracy depends on centreline placement) |
| `osm-road` | Carriageway centrelines (no official width) | ROW |
| `station` / `station-entrance` | OSM points | Platform outlines (clause 37 measures from the platform edge) — **not available** |

Not present anywhere in this data: connecting-road topology for clause 36, platform edges, parcel boundaries.
