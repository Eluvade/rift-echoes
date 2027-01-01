import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rarity } from '../dist/core/types.js';
import { RiftEngine } from '../dist/RiftEngine.js';

// The engine only sees ports, so plain objects stand in for the browser.
const rig = (size = { width: 800, height: 600 }) => {
  const calls = { frames: [], prepared: [], cancelled: 0, destroyed: 0 };
  let pending = null;
  const engine = new RiftEngine({
    backend: {
      prepare: (kinds) => calls.prepared.push(...kinds),
      render: (f) => calls.frames.push({ count: f.count, width: f.width, time: f.time }),
      destroy: () => { calls.destroyed++; },
    },
    loop: { request: (cb) => { pending = cb; return 1; }, cancel: () => { calls.cancelled++; pending = null; } },
    surface: { measure: () => size },
  });
  return { engine, calls, tick: (ms) => pending(ms), idle: () => pending === null };
};

test('prepares every stock layer up front, and no opt-in ones', () => {
  assert.deepEqual(rig().calls.prepared.sort(), ['flare', 'glow', 'partic', 'ring', 'star']);
});

test('the clock follows real time but clamps a stall', () => {
  const { engine, tick } = rig();
  tick(1000); assert.equal(engine.clock, 0);
  tick(1016); assert.ok(Math.abs(engine.clock - 0.016) < 1e-9);
  tick(9000); assert.ok(Math.abs(engine.clock - 0.066) < 1e-9);
  tick(8000); assert.ok(Math.abs(engine.clock - 0.066) < 1e-9);
});

test('draw() renders without advancing time', () => {
  const { engine, calls } = rig();
  engine.createCargoCache({ rarity: Rarity.Common, x: 400, y: 300 });
  engine.advance(1);
  const before = engine.clock;
  engine.draw();
  assert.equal(engine.clock, before);
  assert.equal(calls.frames.at(-1).count, 3);
});

test('destroy() on a drop plays out, notifies once, then removes it', () => {
  const { engine, calls } = rig();
  const cache = engine.createCargoCache({ rarity: Rarity.Rare, x: 400, y: 300 });
  let finished = 0;
  cache.onFinished = () => { finished++; };
  engine.advance(1);
  cache.destroy();
  cache.destroy({ toward: { x: 0, y: 0 } }); // a second call must not restart it
  engine.advance(0.5); engine.draw();
  assert.ok(!cache.finished && calls.frames.at(-1).count > 0);
  engine.advance(0.5); engine.draw();
  assert.ok(cache.finished);
  assert.equal(finished, 1);
  assert.equal(calls.frames.at(-1).count, 0);
});

test('removeCargoCache() removes at once', () => {
  const { engine, calls } = rig();
  const cache = engine.createCargoCache({ rarity: Rarity.Rare, x: 400, y: 300 });
  engine.advance(1);
  engine.removeCargoCache(cache);
  engine.draw();
  assert.equal(calls.frames.at(-1).count, 0);
});

test('a hidden (zero-size) surface is not rendered to', () => {
  const { engine, calls } = rig({ width: 0, height: 0 });
  engine.draw();
  assert.equal(calls.frames.length, 0);
});

test('destroy() stops the loop and releases the backend exactly once', () => {
  const { engine, calls, tick, idle } = rig();
  tick(0);
  engine.destroy(); engine.destroy();
  assert.ok(idle());
  assert.equal(calls.destroyed, 1);
});
