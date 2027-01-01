// Renders through the real WebGL2 backend (software rasteriser) and checks
// pixels. Needs a browser once: npx playwright install chromium
// Other engines: BROWSER=firefox or BROWSER=webkit (Safari's engine).

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { RARITIES, launch, openStage, startServer } from '../scripts/lib/harness.mjs';

const SIZE = 480;
const BRIGHT = Math.PI / 2, DIM = -Math.PI / 2;
let server, browser, page;

before(async () => {
  server = await startServer();
  browser = await launch();
  page = await openStage(browser, server.url, { width: SIZE, height: SIZE });
  await page.evaluate(() => {
    const { renderer } = window.stage;
    cancelAnimationFrame(renderer.animFrameId);
    const canvas = document.querySelector('canvas');
    const gl = canvas.getContext('webgl2');
    window.snap = () => {
      renderer.draw();
      const { width, height } = canvas;
      const px = new Uint8Array(width * height * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const error = gl.getError();
      return {
        error,
        at: (x, y) => [...px.subarray(((height - 1 - y) * width + x) * 4, ((height - 1 - y) * width + x) * 4 + 4)],
        sum: px.reduce((a, b) => a + b, 0),
        px,
      };
    };
    window.show = (params, breath) => {
      for (const c of window.shown ?? []) renderer.removeCargoCache(c);
      renderer.breathPhase = breath;
      window.shown = params.map((p) => renderer.createCargoCache(p));
      renderer.advance(3);
      return window.snap();
    };
  });
});

after(async () => { await browser?.close(); server?.close(); });

const C = SIZE / 2;

test('every tier: white-hot centre, rarity-coloured arms, clear corners, no GL errors', async () => {
  for (const [rarity, name] of RARITIES.entries()) {
    const r = await page.evaluate(([rarity, C, breath]) => {
      const s = window.show([{ rarity, x: C, y: C, size: 0.4 }], breath);
      const star = window.shown[0].layers.find((l) => l.spec.kind === 'star');
      const arm = Math.round(star.emitter.config.size.value * 0.27);
      return { error: s.error, centre: s.at(C, C), arm: s.at(C, C - arm), corner: s.at(2, 2), color: window.shown[0].config.color };
    }, [rarity, C, BRIGHT]);
    assert.equal(r.error, 0, name);
    assert.ok(Math.min(...r.centre.slice(0, 3)) > 225, `${name} centre ${r.centre}`);
    assert.ok(r.arm[3] > 60, `${name} arm ${r.arm}`);
    assert.ok(r.corner[3] <= 2, `${name} corner ${r.corner}`);
    // Channel order of the light matches the recipe, i.e. tonemapping kept the hue.
    const order = (v) => [0, 1, 2].sort((a, b) => v[b] - v[a])[0];
    if (rarity !== 0) assert.equal(order(r.arm), order(r.color), `${name} arm ${r.arm}`);
  }
});

test('the Legendary ring is orange', async () => {
  const [r, g] = await page.evaluate(([C, breath]) =>
    window.show([{ rarity: 4, x: C, y: C, size: 0.4, layerMask: [1] }], breath).at(C + Math.round(820 * 0.4 * 0.27), C), [C, BRIGHT]);
  assert.ok(r > 12 && g / r < 0.65, `r ${r} g ${g}`);
});

test('the gap between star and ring is black, even on small drops', async () => {
  for (const size of [0.2, 0.4]) {
    const r = await page.evaluate(([C, size, breath]) => [1, 2, 3, 4, 5].map((rarity) => {
      const idx = rarity > 3 ? 3 : 2;
      const s = window.show([{ rarity, x: C, y: C, size, layerMask: [0, 1, idx] }], breath);
      const ring = window.shown[0].layers.find((l) => l.spec.kind === 'ring');
      const radius = ring.emitter.config.size.value / 2 * ring.spec.dmp[0];
      // On the diagonal, clear of the star's arms.
      const along = (f) => { const d = Math.round(radius * f * Math.SQRT1_2); return Math.max(...s.at(C + d, C + d).slice(0, 3)); };
      return { rarity, gap: along(0.78), ring: along(1.12) };
    }), [C, size, 0]);
    for (const { rarity, gap, ring } of r) assert.ok(gap < 10 && ring > gap * 2, `size ${size} tier ${rarity}: gap ${gap}, ring ${ring}`);
  }
});

test('the star stays readable at the dim end of the breath', async () => {
  const [bright, dim] = await page.evaluate(([C, ...phases]) =>
    phases.map((p) => window.show([{ rarity: 3, x: C, y: C, size: 0.4, layerMask: [2] }], p).sum), [C, BRIGHT, DIM]);
  assert.ok(dim < bright, 'breath changes the light');
  assert.ok(dim > bright * 0.5, `dim ${dim} vs bright ${bright}`);
});

test('small drops stay bright enough to be spotted from afar', async () => {
  // Bright pixels per tier at size 0.2. The approved look averages about 1550.
  const bright = await page.evaluate(([C, breath]) => [0, 1, 2, 3, 4, 5].map((rarity) => {
    const { px } = window.show([{ rarity, x: C, y: C, size: 0.2 }], breath);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (Math.max(px[i], px[i + 1], px[i + 2]) > 110) n++;
    return n;
  }), [C, 0]);
  const mean = bright.reduce((a, b) => a + b) / bright.length;
  assert.ok(mean > 1400, `average ${Math.round(mean)}, per tier ${bright}`);
});

test('limiting work to the lit region leaves no visible seam', async () => {
  // Worst case: a solid disc, bright right up to its edge, so its glow spills as
  // far as glow can. Alone it is scissored tightly; a speck in the far corner
  // opens the region up to the whole canvas. Nothing else may change.
  await page.setViewportSize({ width: 1100, height: 900 });
  const diff = await page.evaluate(async () => {
    const { RARITY_CONFIGS } = await import('/dist/index.js');
    const layers = RARITY_CONFIGS[0].layers;
    const saved = [...layers];
    layers.splice(0, layers.length, { ...saved[0], dmp: [0, 2, 1, 0.05] });
    const disc = { rarity: 0, x: 0, y: 0, size: 1 };
    const alone = window.show([disc], 0);
    const both = window.show([disc, { ...disc, x: 1099, y: 899, size: 0.005 }], 0);
    layers.splice(0, layers.length, ...saved);
    let max = 0;
    for (let y = 0; y < 800; y++) for (let x = 0; x < 1000; x++) {
      const i = ((899 - y) * 1100 + x) * 4;
      for (let c = 0; c < 4; c++) max = Math.max(max, Math.abs(alone.px[i + c] - both.px[i + c]));
    }
    return { max, edge: alone.at(112, 0)[3] };
  });
  await page.setViewportSize({ width: SIZE, height: SIZE });
  assert.ok(diff.edge > 60, `the disc must be bright at its edge, got ${diff.edge}`);
  assert.ok(diff.max <= 2, `differs by up to ${diff.max}/255`);
});

test('a canvas resized by its host is put right on the next frame', async () => {
  const r = await page.evaluate(([C, breath]) => {
    const canvas = document.querySelector('canvas');
    const drop = { rarity: 2, x: C, y: C, size: 0.3 };
    window.show([drop], breath);
    canvas.width = 100;
    canvas.height = 50;
    const s = window.show([drop], breath);
    return { width: canvas.width, height: canvas.height, centre: s.at(C, C), error: s.error };
  }, [C, BRIGHT]);
  assert.deepEqual([r.width, r.height, r.error], [SIZE, SIZE, 0]);
  assert.ok(r.centre[3] > 200);
});

test('the canvas is fully transparent once the last drop is gone', async () => {
  const sum = await page.evaluate(() => window.show([], null).sum);
  assert.equal(sum, 0);
});

test('opt-in layer kinds still compile and draw', async () => {
  const result = await page.evaluate(async (C) => {
    const { RARITY_CONFIGS } = await import('/dist/index.js');
    const layers = RARITY_CONFIGS[0].layers;
    const saved = [...layers];
    const out = {};
    for (const kind of ['sphere', 'flash', 'partic2', 'partic3', 'orb']) {
      layers.splice(0, layers.length, { ...saved[0], kind, dmp: undefined });
      const s = window.show([{ rarity: 0, x: C, y: C }], 0);
      out[kind] = { error: s.error, lit: s.sum > 0 };
    }
    layers.splice(0, layers.length, ...saved);
    return out;
  }, C);
  for (const [kind, r] of Object.entries(result)) assert.deepEqual(r, { error: 0, lit: true }, kind);
});

test('nothing was logged as an error', () => assert.deepEqual(page.errors, []));
