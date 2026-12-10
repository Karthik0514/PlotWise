// Landing-page hero data: the REAL engine output for the main example plot (M), in local metres.
// Regenerate after any engine change:  npx tsx scripts/hero-data.ts   → src/landing/hero.json
// (tests/presentation.test.ts fails if the committed file no longer matches the engine.)
import { readFileSync, writeFileSync } from 'node:fs';
import { buildHero } from '../src/landing/hero-build';
const fc = JSON.parse(readFileSync('data/sites.geojson', 'utf8'));
const hero = buildHero(fc);
writeFileSync('src/landing/hero.json', JSON.stringify(hero));
console.log(`hero.json: permitted ${hero.figures.permitted}, envelope ${hero.figures.floors} floors, A ${hero.figures.concepts[0].gfa}, B ${hero.figures.concepts[1].gfa}; ${JSON.stringify(hero).length} bytes`);
