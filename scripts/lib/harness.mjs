// Shared plumbing for every capture / test / bench script: a static server
// rooted at the repo, a headless browser, and a bare "stage" page that runs any
// build of the library at an exact canvas size with a seeded Math.random.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const OUT = join(ROOT, 'captures');
export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Unique'];

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg',
};

const GL_ARGS = {
  // Deterministic software rasteriser — what every capture uses.
  software: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  // The machine's real GPU, for benchmarks.
  hardware: ['--use-gl=angle', '--ignore-gpu-blocklist', '--enable-gpu'],
};

export async function startServer() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (path === '/stage') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><link rel="icon" href="data:,"><body style="margin:0;background:#0a0a0c">');
      return;
    }
    const rel = normalize(path).replace(/^(\.\.[/\\])+/, '');
    try {
      const body = await readFile(join(ROOT, rel));
      res.writeHead(200, { 'Content-Type': MIME[extname(rel).toLowerCase()] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Launch an engine: chromium (default), firefox or webkit (Safari's). Set
 *  BROWSER to choose; BROWSER_PATH points at a specific build. */
export const launch = ({ gl = 'software' } = {}) => {
  const name = process.env.BROWSER ?? 'chromium';
  return playwright[name].launch({
    headless: true,
    executablePath: process.env.BROWSER_PATH,
    args: name === 'chromium' ? GL_ARGS[gl] : [],
  });
};

/** Run `fn({ browser, url })` with a server and browser that always get closed. */
export async function withBrowser(fn, { gl } = {}) {
  const server = await startServer();
  const browser = await launch({ gl });
  try {
    return await fn({ browser, url: server.url });
  } finally {
    await browser.close();
    server.close();
  }
}

/** Open a page and collect everything it reports as an error in `page.errors`. */
export async function openPage(browser, { width = 1600, height = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.errors = [];
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('pageerror', (e) => page.errors.push(String(e)));
  return page;
}

/** Open one of the example pages and fast-forward it to steady state. */
export async function openExample(browser, url, path, { warm = 5, ...viewport } = {}) {
  const page = await openPage(browser, viewport);
  await page.goto(`${url}/examples/${path}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.riftRenderer, null, { timeout: 10_000 });
  await page.evaluate(() => window.riftRenderer.ready());
  await settle(page, warm);
  return page;
}

/** Advance the sim (wall-clock waits are unreliable under SwiftShader), then
 *  let two animation frames present the result. */
export async function settle(page, seconds) {
  await page.evaluate(async (s) => {
    const frame = () => new Promise(requestAnimationFrame);
    await frame();
    window.riftRenderer.advance(s);
    await frame(); await frame();
  }, seconds);
}

/** Bare page with `window.stage = { renderer, Rarity }` built from `dist`. */
export async function openStage(browser, url, { dist = 'dist', seed = 1, ...viewport } = {}) {
  const page = await openPage(browser, viewport);
  await page.addInitScript((s) => {
    // mulberry32 — same drops, same particles, every run.
    Math.random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
  await page.goto(`${url}/stage`);
  await page.evaluate(async (path) => {
    const { RiftRenderer, Rarity } = await import(path);
    const renderer = new RiftRenderer();
    await renderer.ready();
    window.riftRenderer = renderer;
    window.stage = { renderer, Rarity };
  }, `/${dist}/index.js`);
  return page;
}
