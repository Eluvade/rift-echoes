// Records a looping GIF of a single rift echo, encoded in pure Node (gifenc +
// pngjs) — no system ffmpeg needed. Run `npm run build` first.
//
// The breath is driven deterministically by stepping renderer.breathPhase
// through one full 0..2pi cycle across the frames, so the breath loops
// seamlessly; particles drift via advance() (they don't loop, which is fine).
// Frames are captured under headless SwiftShader.
//
// Usage:
//   node scripts/gif.mjs [Rarity] [size] [frames] [out.gif]
//   node scripts/gif.mjs Unique 0.55 48 examples/unique.gif

import { writeFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';
import gifenc from 'gifenc';
import { ROOT, openExample, withBrowser } from './lib/harness.mjs';
const { PNG } = pngjs;
const { GIFEncoder, quantize, applyPalette } = gifenc;

const rarity = process.argv[2] ?? 'Unique';
const size = parseFloat(process.argv[3] ?? '0.55');
const FRAMES = parseInt(process.argv[4] ?? '48', 10);
const outRel = process.argv[5] ?? 'examples/unique.gif';
const OUT = join(ROOT, outRel);

const W = 600, H = 600;     // square frame
const FPS = 12;             // playback rate (FRAMES / FPS = loop length in seconds)
const PARTICLE_DT = 0.09;   // sim-seconds of particle drift per frame
const WARM = 4;             // sim-seconds to fill emitters to steady state first

const frames = await withBrowser(async ({ browser, url }) => {
  const page = await openExample(browser, url, `index.html?rarity=${rarity}&size=${size}`, { width: W, height: H, warm: WARM });
  await page.addStyleTag({ content: '.panel,.center-marker{display:none!important}' });
  const shots = [];
  for (let i = 0; i < FRAMES; i++) {
    await page.evaluate(async ({ phase, dt }) => {
      window.riftRenderer.breathPhase = phase;  // one full breath over the loop
      window.riftRenderer.advance(dt);          // drift particles
      for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
    }, { phase: (i / FRAMES) * Math.PI * 2, dt: PARTICLE_DT });
    shots.push(await page.screenshot());
    process.stdout.write(`\rcaptured ${i + 1}/${FRAMES}`);
  }
  process.stdout.write('\n');
  for (const e of page.errors.slice(0, 6)) console.log('  ! ' + e);
  return shots;
});

// ── Encode (gifenc) ──────────────────────────────────────────────────────────
// Decode the PNG frames to RGBA, build one global palette from a sample of them
// (stable colours across the loop, less flicker), then write each frame.
const rgba = frames.map((buf) => PNG.sync.read(buf).data);

const stride = W * H * 4;
const step = Math.max(1, Math.floor(FRAMES / 8));
const idxs = [];
for (let i = 0; i < FRAMES; i += step) idxs.push(i);
const sample = new Uint8Array(idxs.length * stride);
idxs.forEach((fi, k) => sample.set(rgba[fi], k * stride));
const palette = quantize(sample, 256);

const gif = GIFEncoder();
const delay = Math.round(1000 / FPS);
for (const frame of rgba) {
  const index = applyPalette(frame, palette);
  gif.writeFrame(index, W, H, { palette, delay });
}
gif.finish();
await writeFile(OUT, gif.bytes());

console.log(`wrote ${outRel}  (${(statSync(OUT).size / 1024).toFixed(0)} kB, ${FRAMES} frames @ ${FPS}fps)`);
