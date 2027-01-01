// Checks the grid's live tuning: captures the control column, drives the Ring
// "radius" slider, and captures the grid again so the change can be seen.

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, openExample, settle, withBrowser } from './lib/harness.mjs';

await mkdir(OUT, { recursive: true });
await withBrowser(async ({ browser, url }) => {
  const page = await openExample(browser, url, `grid.html?freeze=${Math.PI / 2}`);
  await page.screenshot({ path: join(OUT, 'grid-panel.png'), clip: { x: 0, y: 0, width: 240, height: 900 } });
  await page.evaluate(() => {
    const panels = [...document.querySelectorAll('.ctrl')];
    const ring = panels.find((p) => p.querySelector('.ctrl-name')?.textContent === 'Ring');
    const radius = [...ring.querySelectorAll('.cr')].find((r) => r.firstChild.textContent === 'radius');
    const input = radius.querySelector('input');
    input.value = '0.8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(page, 3);
  await page.screenshot({ path: join(OUT, 'grid-tweaked.png') });
  console.log('done', ...page.errors);
});
