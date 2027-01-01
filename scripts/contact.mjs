// Contact-sheet generator. Builds a labeled grid PNG: one ROW per layer role
// (Gradient / Ring / Star / Particles / Full composite), one COLUMN per
// rarity. Each cell is that role rendered in ISOLATION (via the harness
// ?layers= mask) so you can give precise per-layer feedback.
//
// Run `npm run build` first, then:
//   node scripts/contact.mjs            → captures/contact-sheet.png
//   node scripts/contact.mjs mylabel    → captures/mylabel-contact-sheet.png
//
// Individual cells are also kept under captures/cells/.

import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, RARITIES, openExample, openPage, withBrowser } from './lib/harness.mjs';

const CELLS = join(OUT, 'cells');
const ROLES = ['Gradient', 'Ring', 'Star', 'Particles', 'Full'];
// Cell size — tall enough to fit the longest vertical star beam (Unique).
const CELL = { width: 480, height: 600 };

const args = process.argv.slice(2);
const ASSEMBLE_ONLY = args.includes('--assemble'); // reuse existing cells, just rebuild the grid
const label = args.find((a) => !a.startsWith('--')) ?? '';
const prefix = label ? `${label}-` : '';

// Map a rarity's layer-kind list onto the five display roles.
function rolesFor(kinds) {
  const ringIdx = kinds.indexOf('ring');
  const starIdx = kinds.indexOf('star');
  const particleIdxs = kinds
    .map((k, i) => ({ k, i }))
    .filter(({ k, i }) => k === 'partic3' || (k === 'partic' && i !== 0))
    .map((o) => o.i);
  return {
    Gradient: [0],
    Ring: ringIdx >= 0 ? [ringIdx] : null,
    Star: starIdx >= 0 ? [starIdx] : null,
    Particles: particleIdxs.length ? particleIdxs : null,
    Full: kinds.map((_, i) => i),
  };
}

await mkdir(CELLS, { recursive: true });

// Freeze the star breath at its peak so every cell shows the star at the same,
// fully-extended phase — comparable across tiers.
const FREEZE = Math.PI / 2;

await withBrowser(async ({ browser, url }) => {
const open = async (rarity, layers) => {
  const page = await openExample(browser, url,
    `index.html?rarity=${rarity}${layers ? `&layers=${layers.join(',')}` : ''}&freeze=${FREEZE}`, CELL);
  await page.addStyleTag({ content: '.panel,.center-marker{display:none!important}' });
  return page;
};

// cells[role][rarity] = relative cell PNG path (or null)
const cells = Object.fromEntries(ROLES.map((r) => [r, {}]));

if (ASSEMBLE_ONLY) {
  // Reuse cells already on disk — just rebuild the grid.
  for (const rarity of RARITIES) {
    for (const role of ROLES) {
      const rel = `cells/${prefix}${rarity}-${role}.png`;
      cells[role][rarity] = existsSync(join(OUT, rel)) ? rel : null;
    }
  }
  console.log('  (assemble-only: reusing existing cells)');
} else {
  await Promise.all(RARITIES.map(async (rarity) => {
    // The full composite also tells us which layers this rarity has.
    const full = await open(rarity);
    const roles = rolesFor(await full.evaluate(() => window.riftCache.config.layers.map((l) => l.kind)));
    for (const role of ROLES) {
      if (!roles[role]) { cells[role][rarity] = null; continue; }
      const page = role === 'Full' ? full : await open(rarity, roles[role]);
      const rel = `cells/${prefix}${rarity}-${role}.png`;
      await page.screenshot({ path: join(OUT, rel) });
      for (const e of page.errors) console.log('  ! ' + e);
      if (page !== full) await page.close();
      cells[role][rarity] = rel;
      console.log(`  ${rarity.padEnd(10)} ${role}`);
    }
    await full.close();
  }));
}

// ─── Assemble the grid ────────────────────────────────────────────────────
const THUMB_W = 150, THUMB_H = Math.round((CELL.height / CELL.width) * THUMB_W); // keep aspect
const headerCell = (txt) => `<th>${txt}</th>`;
const rowHtml = (role) => {
  const tds = RARITIES.map((r) => {
    const src = cells[role][r];
    const inner = src
      ? `<img src="${url}/captures/${src}" width="${THUMB_W}" height="${THUMB_H}">`
      : `<span class="none">—</span>`;
    return `<td>${inner}</td>`;
  }).join('');
  return `<tr><th class="rowlbl">${role}</th>${tds}</tr>`;
};

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body { margin:0; background:#0a0a0c; color:#cdd; font-family:'Segoe UI',sans-serif; }
  table { border-collapse:collapse; margin:14px; }
  th,td { padding:4px; text-align:center; }
  thead th { color:#88aaff; font-size:14px; padding-bottom:8px; }
  .rowlbl { color:#aab; font-size:13px; text-align:right; padding-right:10px; white-space:nowrap; }
  td { background:#000; border:1px solid #1c1c22; }
  img { display:block; }
  .none { color:#444; display:inline-block; width:${THUMB_W}px; line-height:${THUMB_H}px; }
  caption { color:#667; font-size:12px; padding:8px; caption-side:bottom; }
</style></head><body>
  <table>
    <thead><tr><th></th>${RARITIES.map(headerCell).join('')}</tr></thead>
    <tbody>${ROLES.map(rowHtml).join('')}</tbody>
    <caption>rift-echoes layer contact sheet — rows = layer role, cols = rarity (each cell rendered in isolation)</caption>
  </table>
</body></html>`;

const sheet = await openPage(browser);
await sheet.setViewportSize({ width: 140 + RARITIES.length * (THUMB_W + 10) + 40, height: 80 + ROLES.length * (THUMB_H + 10) + 40 });
await sheet.setContent(html, { waitUntil: 'load' });
// Wait for every <img> to finish (networkidle is unreliable headless).
await sheet.evaluate(() => Promise.all(
  [...document.images].map((img) => img.complete ? null : new Promise((res) => { img.onload = img.onerror = res; })),
));
const sheetPath = join(OUT, `${prefix}contact-sheet.png`);
await sheet.locator('table').screenshot({ path: sheetPath });
console.log(`\ncontact sheet -> ${sheetPath}`);
});
