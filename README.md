<p align="center">
  <a href="https://abyssalrift.eluvade.com/">
    <img alt="Rift Echoes — Unique-tier cargo cache" title="Rift Echoes" src="./examples/unique.gif" width="560"/>
  </a>
</p>

<h1 align="center">Rift Echoes</h1>
<p align="center">@eluvade/rift-echoes</p>

<div align="center">
  <a href="https://eluvade.com/">
    <img alt="Developer Logo" title="Bunny Eluvade" src="https://avatars.githubusercontent.com/u/32546052?v=4" width="66">
  </a>
</div>

<p align="center">
  <a href="https://www.npmjs.com/package/@eluvade/rift-echoes"><img alt="npm version" src="https://img.shields.io/npm/v/@eluvade/rift-echoes"></a>
  <a href="https://www.npmjs.com/package/@eluvade/rift-echoes"><img alt="TypeScript types included" src="https://img.shields.io/npm/types/@eluvade/rift-echoes"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

Rift Echoes renders animated, rarity-tiered loot-drop effects ("cargo caches")
in the browser. It's a self-contained **WebGL2 + TypeScript** module with **zero
runtime dependencies** — no three.js, no PixiJS. Each drop is composed from
additively-blended emitter layers rendered into an HDR framebuffer and finished
with bloom and tonemapping.

Built for [Abyssal Rift](https://abyssalrift.eluvade.com) — a 2D space
exploration MMORPG.

**[▶ Live demo](https://eluvade.github.io/rift-echoes/examples/)** &nbsp;·&nbsp; **[Layer × rarity grid](https://eluvade.github.io/rift-echoes/examples/grid.html)** &nbsp;·&nbsp; **[npm](https://www.npmjs.com/package/@eluvade/rift-echoes)**

<p align="center">
  <img alt="Layer × rarity grid — every layer isolated against every tier" title="Layer × rarity breakdown" src="./examples/rarity-grid.png" width="900"/>
</p>

## Features

- Six rarity tiers — Common, Uncommon, Rare, Epic, Legendary, Unique — each with
  its own colour, star shape, and particle density.
- Pure WebGL2 instanced rendering; emitters of the same kind batch into a single
  draw call across every live drop.
- HDR pipeline (`RGBA16F` → pyramid bloom → ACES) so emissive cores can bloom past 1.0.
- Work scales with what's lit: off-screen drops are skipped, post-processing is
  limited to the lit region, and an empty scene costs no GPU time.
- Many drops share one canvas and one renderer; place each by `x`/`y`.

## Install

```sh
npm install @eluvade/rift-echoes
```

### Without a build step (CDN)

The package is a native ES module with zero dependencies, so you can import it
straight from a CDN inside a plain `<script type="module">` — no bundler, no
package manager, just an HTML file:

```html
<script type="module">
  import { RiftRenderer, Rarity } from 'https://esm.sh/@eluvade/rift-echoes@1.0.0';

  // Omit `canvas` and a full-screen one is created and appended for you.
  // All textures are generated procedurally — nothing is fetched.
  const renderer = new RiftRenderer();
  await renderer.ready();

  const dpr = window.devicePixelRatio || 1;
  renderer.createCargoCache({
    rarity: Rarity.Unique,
    x: (innerWidth / 2) * dpr,   // createCargoCache uses device pixels
    y: (innerHeight / 2) * dpr,
    size: 1.5,
  });
</script>
```

[esm.sh](https://esm.sh) is used above; [jsDelivr](https://www.jsdelivr.com)
(`https://cdn.jsdelivr.net/npm/@eluvade/rift-echoes@1.0.0/+esm`) and
[unpkg](https://unpkg.com) (`https://unpkg.com/@eluvade/rift-echoes@1.0.0`) serve
the same module. Pin `@1.0.0` for reproducibility, or drop it to track latest.

## Usage

```ts
import { RiftRenderer, Rarity } from '@eluvade/rift-echoes';

// Pass your own canvas, or omit it to have one appended full-screen.
const renderer = new RiftRenderer();

// Renderer init is async (GL setup); wait before spawning.
await renderer.ready();

const drop = renderer.createCargoCache({
  rarity: Rarity.Legendary,
  x: 400,   // device pixels
  y: 300,
  size: 1.0,
});

// When the drop expires:
drop.destroy();
// Or when something collects it, send the sparks to that point:
drop.destroy({ toward: collector });   // any object with live x, y
```

## API

### `new RiftRenderer(options)`

`new RiftRenderer()` works with no arguments; the only option is optional.

| option        | type                | description                                                        |
| ------------- | ------------------- | ------------------------------------------------------------------ |
| `canvas`      | `HTMLCanvasElement` | Optional. If omitted, a full-screen canvas is created and appended. |

- `renderer.ready(): Promise<void>` — resolves once textures are loaded and the
  render loop is running.
- `renderer.createCargoCache(params): CargoCache` — spawns a drop. `params`:
  `{ rarity, x?, y?, size? }`.
- `renderer.removeCargoCache(cache)` — removes a drop at once, without the despawn.
- `renderer.draw()` — draws the current state once, without advancing time.
- `renderer.destroy()` — tears down GL resources and stops the loop.

### `CargoCache`

- `cache.x`, `cache.y` — mutable; move a live drop by assigning.
- `cache.destroy({ toward? })` — plays the despawn and removes the drop. Higher
  tiers get a bigger one. Pass `toward: { x, y }` (same device pixels as the drop)
  to send the sparks there; it is read every frame, so a live object is followed.
- `cache.finished` — `true` once the despawn has fully played out.

### `Rarity` / `RARITY_CONFIGS`

`Rarity` is an enum (`Common`…`Unique`). `RARITY_CONFIGS` exposes the layer
recipe for each tier (colour + ordered emitter layers) if you want to inspect or
fork the visual definitions.


## Examples

Two live harnesses live under `examples/` and are deployed to GitHub Pages:

- **[Single-drop tuning harness](https://eluvade.github.io/rift-echoes/examples/)**
  — `examples/index.html`. Spawn one drop and tune it live: pick the rarity,
  toggle individual layers, override a layer's DMP, and respawn / destroy. URL
  params: `?rarity=<Rarity>`, `?layers=<i,j>`, `?dmp=<a,b,c,d>`,
  `?freeze=<radians>`. Exposes `window.riftRenderer` / `window.riftCache`.
- **[Layer × rarity grid](https://eluvade.github.io/rift-echoes/examples/grid.html)**
  — `examples/grid.html`. Every layer isolated against every rarity tier in one
  canvas, with per-row sliders to tune each layer.

To run them locally: `npm run build`, then serve the repo root with any static
server (e.g. `npx serve .`) and open `examples/index.html` or
`examples/grid.html`.

## Development

```sh
npm run build                     # tsc → dist/
npm test                          # core + engine unit tests (no browser)
npm run test:visual               # pixel checks (npx playwright install chromium);
                                  # BROWSER=firefox or BROWSER=webkit to switch engine
npm run bench                     # frame times on your GPU
node scripts/compare.mjs <label> [dist ...]        # all tiers side by side, per build
node scripts/shoot.mjs <label> <Rarity> [layers]   # single headless screenshot
node scripts/contact.mjs <label>  # per-layer × per-rarity contact sheet (PNG)
```

The code is split into ports and adapters:

- `src/core/` — emitters, recipes, curves, frame building. Plain TypeScript, no
  DOM or GL, so it runs and tests in Node.
- `src/ports.ts` — what the engine needs from outside: `RenderBackend`,
  `FrameLoop`, `Surface`.
- `src/RiftEngine.ts` — live drops and the clock; talks only to ports.
- `src/adapters/` — the WebGL2 backend (shaders, bloom) and the browser canvas.
- `src/RiftRenderer.ts` — wires the adapters into the engine.

## License

[MIT](LICENSE)
