import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hazard, Swell } from '../src/game/hazards.js';
import { PIER, QUAY } from '../src/world/layout.js';
import { STEP, night, run } from './night.js';

const SPOTS = [];
for (let x = QUAY.minX + 1; x <= QUAY.maxX - 1; x += 2.5) for (let z = QUAY.minZ + 1; z <= QUAY.maxZ - 1; z += 2.5) SPOTS.push({ x, z });
for (let z = PIER.minZ + 1; z < QUAY.minZ; z += 2.5) SPOTS.push({ x: (PIER.minX + PIER.maxX) / 2, z });

test('a strip covers its length and width and nothing else', () => {
  const strip = new Hazard(night(), { shape: 'strip', x: 0, z: 0, yaw: Math.PI / 2, length: 10, half: 1.5, delay: 1 });
  assert.ok(strip.contains({ x: 5, z: 1.4 }));
  assert.ok(!strip.contains({ x: 5, z: 1.6 }));
  assert.ok(!strip.contains({ x: -0.1, z: 0 }));
  assert.ok(!strip.contains({ x: 10.1, z: 0 }));
  assert.ok(strip.contains({ x: 10.1, z: 0 }, 0.2));
});

test('the way out of a hazard always stays on the ground', () => {
  const game = night();
  for (const spot of SPOTS) {
    for (const shape of [{ shape: 'circle', radius: 2.4 }, { shape: 'strip', x: spot.x - 4, yaw: Math.PI / 2, length: 9, half: 1.6 }]) {
      const hazard = new Hazard(game, { ...spot, delay: 1, ...shape });
      const { x, z } = hazard.escape(spot);
      const open = (way) => game.ground.contains(spot.x + x * way * 1.6, spot.z + z * way * 1.6, 0.4);
      // On the narrow pier a strip can block both sides, and then either way is as good.
      assert.ok(open(1) || !open(-1), `${shape.shape} at ${spot.x}, ${spot.z} leads into the water`);
      hazard.dispose();
    }
  }
});

test('a hazard fires once, and never after it is called off', () => {
  const game = night();
  let fired = 0;
  const spec = { shape: 'circle', x: 0, z: 0, radius: 2, delay: 0.5, onFire: () => (fired += 1) };
  game.hazards.push(new Hazard(game, spec), new Hazard(game, spec));
  game.hazards[1].cancel();
  run(game, 2);
  assert.equal(fired, 1);
  assert.equal(game.hazards.length, 0);
});

test('a swell spares anyone in a marked lane and catches everyone else once', () => {
  const game = night();
  const [inside, outside, rolling] = game.heroes;
  const swell = new Swell(game, 20);
  const [a, b] = swell.lanes;
  inside.pos.set(a, 0, 0);
  outside.pos.set((a + b) / 2, 0, 0);
  rolling.pos.set((a + b) / 2 + 2, 0, 2);
  assert.ok(Math.abs(a - b) > 8, 'the lanes are apart');
  for (let t = 0; t < 12 && !swell.done; t += STEP) {
    rolling.safe = 1;
    swell.update(STEP);
  }
  assert.ok(swell.done);
  assert.equal(inside.hp, inside.maxHp);
  assert.ok(outside.hp < outside.maxHp && outside.hp > outside.maxHp - 21);
  assert.equal(rolling.hp, rolling.maxHp);
});

test('only the last few creatures of a wave are pointed out', () => {
  const game = night();
  const signs = () => game.marks().filter(({ kind }) => kind === 'creature').length;
  const landed = () => game.creatures.filter(({ targetable }) => targetable);
  game.director.enter('hold');
  run(game, 1);
  assert.equal(signs(), 0, 'nothing to point at before the first wave');
  for (let t = 0; t < 30 && !(landed().length > 3 && !game.director.pending.length); t += STEP) game.update(STEP);
  assert.ok(landed().length > 3, 'a wave has landed');
  assert.equal(signs(), 0, 'a full wave needs no pointing out');
  for (const creature of game.creatures.filter(({ alive }) => alive).slice(2)) {
    creature.enter('chase');
    creature.takeHit({ damage: 9999 });
  }
  assert.equal(signs(), 2);
});
