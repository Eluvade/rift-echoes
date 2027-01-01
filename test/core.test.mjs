import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CargoCache } from '../dist/core/CargoCache.js';
import { CURVES } from '../dist/core/curves.js';
import { REST, burst, despawnPose, trackAt } from '../dist/core/despawn.js';
import { Emitter, P, STRIDE, scaleEmitter } from '../dist/core/Emitter.js';
import { FLOATS_PER_INSTANCE, FrameBuilder, GLOW_MARGIN } from '../dist/core/frame.js';
import { seededRng } from '../dist/core/math.js';
import { RARITY_CONFIGS } from '../dist/core/rarity.js';
import { Rarity } from '../dist/core/types.js';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) <= eps, `${a} should be within ${eps} of ${b}`);
const seeded = () => seededRng(1);
const run = (emitter, seconds, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) emitter.tick(dt); };
const view = { width: 1000, height: 1000, time: 0, breathPhase: () => 0 };
const drop = (params, rng = seeded()) => {
  const cache = new CargoCache({ rarity: Rarity.Unique, x: 500, y: 500, ...params }, 0, rng);
  cache.tick(1 / 60, 1 / 60);
  return cache;
};

test('curves hit their documented keys', () => {
  const keys = { bell: [0, 1, 0], bellLow: [0, 0.2, 0], bellMid: [0, 0.5, 0], rampUp: [0, 0.5, 1], rampDown: [1, 0.5, 0], expand: [0, 0.875, 1], hold: [1, 1, 1] };
  for (const [name, expected] of Object.entries(keys)) {
    [0, 0.5, 1].forEach((t, i) => near(CURVES[name](t), expected[i]));
  }
});

test('tracks hold at both ends and pass through their keys', () => {
  const track = [[0.2, 1], [0.4, 3], [0.5, 0]];
  for (const [t, v] of [[0, 1], ...track, [0.3, 2], [9, 0]]) near(trackAt(track, t), v);
});

test('every tier despawns from rest to nothing, with no effect cut short', () => {
  Object.values(RARITY_CONFIGS).forEach((config, tier) => {
    const despawn = burst(config, tier / Rarity.Unique);
    for (const { kind } of config.layers) {
      assert.deepEqual(despawnPose(despawn, kind, 0), REST);
      const end = despawnPose(despawn, kind, despawn.seconds);
      near(end.scale * end.light, 0);
    }
    for (const { at, layer } of despawn.effects) {
      assert.ok(at + [layer.emitter.lifetime].flat().at(-1) <= despawn.seconds + 1e-9, `${Rarity[tier]} ${layer.kind}`);
    }
  });
});

test('higher tiers despawn longer and throw more sparks', () => {
  const tiers = Object.values(RARITY_CONFIGS).map((c, i) => burst(c, i / Rarity.Unique));
  const sparks = tiers.map((d) => d.effects.find((e) => e.layer.kind === 'partic').layer.emitter.burst);
  for (let i = 1; i < tiers.length; i++) {
    assert.ok(tiers[i].seconds > tiers[i - 1].seconds);
    assert.ok(sparks[i] > sparks[i - 1]);
  }
});

test('sparks sent toward a moving point all reach it', () => {
  const ship = { x: 900, y: 100 };
  const cache = drop();
  cache.destroy({ toward: ship });
  const builder = new FrameBuilder();
  let arrived = 0, now = 1 / 60;
  const seen = new Map();
  while (!cache.finished) {
    ship.y += 2;
    now += 1 / 120;
    cache.tick(now, 1 / 120);
    const sparks = cache.layers.find((l) => l.target);
    if (!sparks) continue;
    const { instances, batches } = builder.build([{ ...cache, config: cache.config, layers: [sparks], pose: () => REST }], { ...view, time: now });
    for (let i = 0; i < (batches[0]?.count ?? 0); i++) {
      const o = i * FLOATS_PER_INSTANCE;
      const seed = instances[o + 13];
      seen.set(seed, Math.hypot(instances[o] - ship.x, instances[o + 1] - ship.y));
    }
  }
  for (const d of seen.values()) if (d < 30) arrived++;
  assert.ok(seen.size > 20);
  assert.equal(arrived, seen.size);
});

test('scaling an emitter scales its distances but not its timing or liveliness', () => {
  const base = RARITY_CONFIGS[Rarity.Epic].layers.find((l) => l.kind === 'partic').emitter;
  const half = scaleEmitter(base, 0.5);
  for (const key of ['attractToCenter', 'velocityFromPoint']) near(half[key], base[key] / 2);
  near(half.spawnShape.radius, base.spawnShape.radius / 2);
  near(half.size.max, base.size.max / 2);
  for (const key of ['lifetime', 'drag', 'spawnRate', 'swirl', 'wanderStrength']) assert.deepEqual(half[key], base[key]);
});

test('particle count is the same at 20 fps as at 120 fps', () => {
  const counts = [1 / 20, 1 / 120].map((dt) => {
    const e = new Emitter({ spawnRate: 20, lifetime: 2, size: { kind: 'fixed', value: 1 } }, seeded());
    run(e, 6, dt);
    return e.liveCount;
  });
  near(counts[0], 40, 2);
  near(counts[1], 40, 2);
});

test('a burst spawns once and stays', () => {
  const e = new Emitter({ spawnRate: 0, burst: 3, lifetime: 1e6, size: { kind: 'fixed', value: 1 } });
  run(e, 5);
  assert.equal(e.liveCount, 3);
});

test('particles are drawn inward', () => {
  const spec = RARITY_CONFIGS[Rarity.Unique].layers.find((l) => l.kind === 'partic').emitter;
  const e = new Emitter({ ...spec, spawnRate: 0, burst: 200, lifetime: 10 }, seeded());
  const mean = () => {
    let sum = 0;
    for (let i = 0; i < e.liveCount; i++) sum += Math.hypot(e.pool[i * STRIDE], e.pool[i * STRIDE + 1]);
    return sum / e.liveCount;
  };
  e.tick(1 / 60);
  const start = mean();
  run(e, 1);
  assert.ok(mean() < start * 0.6, `${mean()} vs ${start}`);
});

test('tiers keep the layer spec: glow inside ring, flare from Legendary, particles from Uncommon', () => {
  const list = Object.values(RARITY_CONFIGS);
  list.forEach(({ layers }, tier) => {
    const by = (kind) => layers.find((l) => l.kind === kind);
    const glow = by('glow'), ring = by('ring');
    assert.ok(by('star'));
    assert.ok(glow.emitter.size.value * glow.dmp[2] < ring.emitter.size.value * ring.dmp[0]);
    assert.equal(!!by('flare'), tier >= Rarity.Legendary);
    assert.equal(!!by('partic'), tier >= Rarity.Uncommon);
  });
});

test('each kind is one contiguous batch however many drops there are', () => {
  const caches = Array.from({ length: 30 }, (_, i) => drop({ rarity: i % 6 }));
  const frame = new FrameBuilder().build(caches, view);
  assert.equal(new Set(frame.batches.map((b) => b.kind)).size, frame.batches.length);
  let next = 0;
  for (const b of frame.batches) { assert.equal(b.first, next); next += b.count; }
  assert.equal(next, frame.count);
  assert.equal(frame.batches.find((b) => b.kind === 'star').count, 30);
});

test('instances carry position, size, colour and shader knobs', () => {
  const cache = drop({ layerMask: [3], size: 0.5 });
  const { spec } = cache.layers[0];
  const { instances, bounds } = new FrameBuilder().build([cache], view);
  const size = spec.emitter.size.value / 2;
  const expected = [500, 500, size, size, ...cache.config.color, 1, ...spec.dmp, 0];
  expected.forEach((v, i) => near(instances[i], v));
  assert.deepEqual(bounds, { x0: 500 - size / 2, y0: 500 - size / 2, x1: 500 + size / 2, y1: 500 + size / 2 });
});

test('off-screen drops cost nothing, but glow reaching in still counts', () => {
  const builder = new FrameBuilder();
  const star = { layerMask: [2], rarity: Rarity.Common };
  const half = RARITY_CONFIGS[Rarity.Common].layers[2].emitter.size.value / 2;
  assert.equal(builder.build([drop({ ...star, x: -half - GLOW_MARGIN - 1 })], view).count, 0);
  assert.equal(builder.build([drop({ ...star, x: -half - GLOW_MARGIN + 1 })], view).count, 1);
});

test('the instance buffer grows without losing what is already packed', () => {
  const caches = Array.from({ length: 200 }, (_, i) => drop({ rarity: Rarity.Common, x: i }));
  const { instances, count, batches } = new FrameBuilder().build(caches, view);
  assert.equal(count, 600);
  const first = batches[0].first * FLOATS_PER_INSTANCE;
  caches.forEach((c, i) => assert.equal(instances[first + i * FLOATS_PER_INSTANCE], c.x));
});
