import assert from 'node:assert/strict';
import test from 'node:test';
import { CREATURES } from '../src/config.js';
import { flatDistance } from '../src/core/math.js';
import { Ground } from '../src/world/ground.js';
import { BRAZIERS, LANDINGS, OBSTACLES, PIER, QUAY, SIGNAL_GUN, START } from '../src/world/layout.js';

const ground = new Ground();
/** How close each creature has to get before it can hurt someone. */
const STRIKES_FROM = { murkling: 2.5, brinespit: 12, wrackback: 3.3 };

/** Walks the way creatures and companions do, and says how close it got. */
function walk(from, to, radius, near, speed = 4) {
  const pos = { x: from.x, z: from.z };
  ground.resolve(pos, radius);
  const dt = 1 / 30;
  let closest = Infinity;
  for (let t = 0; t < 45; t += dt) {
    const way = ground.steer(pos, ground.route(pos, to, radius), radius, flatDistance(pos, to));
    pos.x += way.x * speed * dt;
    pos.z += way.z * speed * dt;
    ground.resolve(pos, radius);
    closest = Math.min(closest, flatDistance(pos, to));
    if (closest < near) break;
  }
  return closest;
}

test('a body is always put back on the ground and out of the props', () => {
  for (let x = -40; x <= 40; x += 1.7) {
    for (let z = -45; z <= 25; z += 1.7) {
      const pos = ground.resolve({ x, z }, 0.42);
      assert.ok(ground.contains(pos.x, pos.z, 0.41), `${x}, ${z} ended off the ground`);
      for (const obstacle of OBSTACLES) {
        assert.ok(flatDistance(pos, obstacle) > obstacle.radius + 0.42 - 0.25, `${x}, ${z} ended inside a prop`);
      }
    }
  }
});

test('every creature can walk from every landing to anywhere a keeper might stand', () => {
  const spots = [
    ...START,
    ...BRAZIERS.map(({ x, z }) => ({ x, z: z + 1.6 })),
    { x: SIGNAL_GUN.x + 1.6, z: SIGNAL_GUN.z },
    { x: QUAY.minX + 1, z: QUAY.minZ + 1 },
    { x: QUAY.maxX - 1, z: QUAY.minZ + 1 },
    { x: QUAY.minX + 1, z: QUAY.maxZ - 1 },
    { x: QUAY.maxX - 1, z: QUAY.maxZ - 1 },
    { x: PIER.minX + 0.6, z: PIER.minZ + 1 },
    { x: 8.2, z: -7.1 },
    { x: 18.3, z: 2.5 },
  ];
  for (const [kind, { radius }] of Object.entries(CREATURES)) {
    for (const landing of LANDINGS) {
      const from = { x: landing.x + landing.dx * (radius + 0.9), z: landing.z + landing.dz * (radius + 0.9) };
      for (const to of spots) {
        const gap = walk(from, to, radius, STRIKES_FROM[kind]);
        assert.ok(gap < STRIKES_FROM[kind], `${kind} from ${from.x.toFixed(1)}, ${from.z.toFixed(1)} to ${to.x.toFixed(1)}, ${to.z.toFixed(1)} stopped ${gap.toFixed(1)} m away`);
      }
    }
  }
});

test('no prop leaves a gap behind it for something to get caught in', () => {
  const smallest = Math.min(...Object.values(CREATURES).map(({ radius }) => radius)) * 2;
  for (const { x, z, radius } of OBSTACLES) {
    if (z < QUAY.minZ) continue;
    for (const gap of [x - QUAY.minX, QUAY.maxX - x, z - QUAY.minZ, QUAY.maxZ - z].map((distance) => distance - radius)) {
      assert.ok(gap < smallest * 0.7 || gap > 2.05, `the prop at ${x}, ${z} leaves a ${gap.toFixed(2)} m gap`);
    }
  }
});
