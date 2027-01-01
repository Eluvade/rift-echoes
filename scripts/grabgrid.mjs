// Screenshot of the layer × rarity grid at full breath → captures/grid-verify.png

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, openExample, withBrowser } from './lib/harness.mjs';

await mkdir(OUT, { recursive: true });
await withBrowser(async ({ browser, url }) => {
  const page = await openExample(browser, url, `grid.html?freeze=${Math.PI / 2}`);
  await page.screenshot({ path: join(OUT, 'grid-verify.png') });
  console.log('done', ...page.errors);
});
