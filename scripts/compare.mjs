// All six rarities side by side, one image per build, captured in parallel.
//
//   node scripts/compare.mjs <label> [dist ...] [--breath=<rad>] [--size=<n>] [--gpu]
//     → captures/<label>-<n>.png, in the order the builds were given
//
// --gpu uses the real GPU: much faster, but not pixel-identical across machines.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, openStage, withBrowser } from './lib/harness.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? parseFloat(hit.split('=')[1]) : fallback;
};
const [label = 'compare', ...dists] = args.filter((a) => !a.startsWith('--'));
if (!dists.length) dists.push('dist');
const breath = option('breath', Math.PI / 2);
const size = option('size', 0.75);
const cell = { width: 620 * size, height: 920 * size };
const view = { width: Math.round(cell.width * 6), height: Math.round(cell.height) };

await mkdir(OUT, { recursive: true });
await withBrowser(({ browser, url }) => Promise.all(dists.map(async (dist, n) => {
  const page = await openStage(browser, url, { dist, ...view });
  await page.evaluate(async ({ breath, size, cell }) => {
    const { renderer } = window.stage;
    renderer.breathPhase = breath;
    for (let rarity = 0; rarity < 6; rarity++) {
      renderer.createCargoCache({ rarity, size, x: cell.width * (rarity + 0.5), y: cell.height / 2 });
    }
    renderer.advance(5);
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  }, { breath, size, cell });
  const path = join(OUT, `${label}-${n}.png`);
  await page.screenshot({ path });
  console.log(`${dist} -> ${path}`, ...page.errors);
})), { gl: args.includes('--gpu') ? 'hardware' : 'software' });
