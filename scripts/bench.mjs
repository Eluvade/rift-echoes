// Frame-time benchmark at 1080p. A sample is a run of frames ended by one pixel
// readback, which waits for the GPU; batching keeps that round trip (about 2 ms)
// out of the result. Builds take turns so heat and clock changes hit all alike.
//
//   node scripts/bench.mjs [dist ...] [--software]
//
// Pass several build folders (relative to the repo root) to compare them.

import { openStage, withBrowser } from './lib/harness.mjs';

const args = process.argv.slice(2);
const gl = args.includes('--software') ? 'software' : 'hardware';
const dists = args.filter((a) => !a.startsWith('--'));
if (!dists.length) dists.push('dist');

const VIEW = { width: 1920, height: 1080 };
const SCENES = { empty: 0, 'one drop': 1, '30 drops': 30, '200 drops': 200 };
const ROUNDS = gl === 'hardware' ? 15 : 3;
const BATCH = gl === 'hardware' ? 30 : 2;

/** Stop the page's own loop and expose sample(frames) → { total, cpu } in ms. */
const setup = ({ count, width, height }) => {
  const { renderer, Rarity } = window.stage;
  const gl = document.querySelector('canvas').getContext('webgl2');
  const px = new Uint8Array(4);
  const cols = Math.ceil(Math.sqrt(count * (width / height))) || 1;
  const rows = Math.ceil(count / cols) || 1;
  for (const d of window.drops ?? []) renderer.removeCargoCache(d);
  window.drops = Array.from({ length: count }, (_, i) => renderer.createCargoCache({
    rarity: count === 1 ? Rarity.Unique : i % 6,
    x: ((i % cols) + 0.5) * (width / cols),
    y: (Math.floor(i / cols) + 0.5) * (height / rows),
    size: count === 1 ? 1 : 0.35,
  }));
  renderer.advance(4);
  let now = performance.now();
  const sync = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };
  window.sample = (frames) => {
    sync();
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
      cancelAnimationFrame(renderer.animFrameId);
      renderer.tick(now += 16);
    }
    const cpu = performance.now() - start;
    sync();
    cancelAnimationFrame(renderer.animFrameId);
    return { total: (performance.now() - start) / frames, cpu: cpu / frames };
  };
  window.sample(2);
};

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

await withBrowser(async ({ browser, url }) => {
  const pages = [];
  for (const dist of dists) pages.push({ dist, page: await openStage(browser, url, { dist, ...VIEW }) });
  console.log(await pages[0].page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown GPU';
  }));

  const results = {};
  for (const [scene, count] of Object.entries(SCENES)) {
    const samples = new Map(dists.map((d) => [d, []]));
    for (const { page } of pages) await page.evaluate(setup, { count, ...VIEW });
    for (let i = 0; i < ROUNDS; i++) {
      for (const { dist, page } of pages) samples.get(dist).push(await page.evaluate((n) => window.sample(n), BATCH));
    }
    results[scene] = Object.fromEntries([...samples].map(([dist, xs]) =>
      [dist, `${median(xs.map((x) => x.total)).toFixed(2)} ms (cpu ${median(xs.map((x) => x.cpu)).toFixed(2)})`]));
  }
  console.table(results);
  for (const { dist, page } of pages) if (page.errors.length) console.log(dist, page.errors.slice(0, 3));
}, { gl });
