// Screenshot harness for the loot-drop demo. Builds nothing — run `npm run
// build` first. Serves the repo root over HTTP (so examples/index.html can
// import ../dist/index.js), launches headless Chromium with SwiftShader WebGL,
// and captures each rarity at steady state.
//
// Usage:
//   node scripts/shoot.mjs                 → captures/<rarity>.png (all six)
//   node scripts/shoot.mjs baseline        → captures/baseline-<rarity>.png
//   node scripts/shoot.mjs baseline Epic   → just Epic, labelled "baseline"
//
// Logs console errors + page errors so WebGL failures (e.g. missing float
// ext) surface instead of producing a silent black frame.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, RARITIES, openExample, withBrowser } from './lib/harness.mjs';

const [label = '', onlyRarity, layers, freeze] = process.argv.slice(2);
const prefix = label ? `${label}-` : '';
const query = (layers ? `&layers=${layers}` : '') + (freeze ? `&freeze=${freeze}` : '');

await mkdir(OUT, { recursive: true });
await withBrowser(async ({ browser, url }) => {
  for (const rarity of onlyRarity ? [onlyRarity] : RARITIES) {
    const page = await openExample(browser, url, `index.html?rarity=${rarity}${query}`);
    const file = join(OUT, `${prefix}${rarity}.png`);
    await page.screenshot({ path: file });
    console.log(`${rarity.padEnd(10)} -> ${file}`);
    for (const e of page.errors.slice(0, 6)) console.log('   ! ' + e);
    await page.close();
  }
});
