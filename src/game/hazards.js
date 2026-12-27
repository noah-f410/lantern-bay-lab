import { flatDistance } from '../core/math.js';
import { PIER, QUAY } from '../world/layout.js';

/** Ground that is about to be hit. Marked while it charges, then fires once. */
export class Hazard {
  constructor(game, { shape, x, z, yaw = 0, radius = 1, length = 1, half = 1, delay, onFire }) {
    Object.assign(this, { game, shape, x, z, yaw, radius, length, half, delay, onFire });
    this.time = 0;
    this.fired = false;
    this.done = false;
    this.warning = game.figures.warning({ shape, x, z, yaw, radius, length, half });
    game.root.add(this.warning.root);
  }

  get live() {
    return !this.fired;
  }

  timeLeft() {
    return this.delay - this.time;
  }

  #local(pos) {
    const dx = pos.x - this.x;
    const dz = pos.z - this.z;
    return {
      along: dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw),
      across: dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw),
    };
  }

  contains(pos, margin = 0) {
    if (this.shape === 'circle') return flatDistance(pos, this) < this.radius + margin;
    const { along, across } = this.#local(pos);
    return along > -margin && along < this.length + margin && Math.abs(across) < this.half + margin;
  }

  /** The part of the hazard a body is thrown away from. */
  core(pos) {
    if (this.shape === 'circle') return { x: this.x, z: this.z };
    const { along } = this.#local(pos);
    return { x: this.x + Math.sin(this.yaw) * along, z: this.z + Math.cos(this.yaw) * along };
  }

  /** Shortest way out that stays on the ground. */
  escape(pos) {
    let x;
    let z;
    if (this.shape === 'circle') {
      const distance = flatDistance(pos, this);
      x = distance > 0.05 ? (pos.x - this.x) / distance : Math.sin(this.time * 7);
      z = distance > 0.05 ? (pos.z - this.z) / distance : Math.cos(this.time * 7);
    } else {
      const side = this.#local(pos).across >= 0 ? 1 : -1;
      x = Math.cos(this.yaw) * side;
      z = -Math.sin(this.yaw) * side;
    }
    const clear = (dx, dz) => this.game.ground.contains(pos.x + dx * 1.6, pos.z + dz * 1.6, 0.4);
    if (clear(x, z)) return { x, z };
    if (this.shape === 'circle') {
      if (clear(-z, x)) return { x: -z, z: x };
      if (clear(z, -x)) return { x: z, z: -x };
    }
    return { x: -x, z: -z };
  }

  update(dt) {
    this.time += dt;
    if (!this.fired && this.time >= this.delay) {
      this.fired = true;
      this.onFire?.(this);
    }
    const after = this.time - this.delay;
    this.warning.show(Math.min(1, this.time / this.delay), after > 0 ? Math.max(0, 1 - after / 0.25) : Math.min(1, this.time / 0.15));
    this.done = this.fired && after > 0.25;
  }

  /** Fades out without firing. */
  cancel() {
    if (this.fired) return;
    this.fired = true;
    this.time = this.delay;
  }

  dispose() {
    this.game.figures.give(this.warning);
  }
}

const SWELL_SPEED = 10;
const SWELL_WARNING = 1.7;
const SWELL_FROM = -40;
const LANE = 2.9;

/** A wall of water that crosses the harbor. Stand in a marked lane, or roll through it. */
export class Swell {
  constructor(game, damage) {
    this.game = game;
    this.damage = damage;
    this.time = 0;
    this.z = SWELL_FROM;
    this.done = false;
    this.struck = new Set();
    const { random, active } = game;
    // One lane is always close enough to run to.
    const near = Math.max(QUAY.minX + 4, Math.min(QUAY.maxX - 4, active.pos.x + random.pick([-1, 1]) * random.range(3, 6.5)));
    let far = near + random.range(15, 21) * (near > 0 ? -1 : 1);
    far = Math.max(QUAY.minX + 4, Math.min(QUAY.maxX - 4, far));
    this.lanes = [near, far].sort((a, b) => a - b);
    this.markers = this.lanes.map((x) => {
      const marker = game.figures.warning({
        shape: 'strip',
        x,
        z: PIER.minZ,
        length: QUAY.maxZ - PIER.minZ,
        half: LANE,
        safe: true,
      });
      game.root.add(marker.root);
      return marker;
    });
    this.figure = game.figures.swell();
    this.figure.set([], this.z, 0);
    game.root.add(this.figure.root);
  }

  get live() {
    return !this.done;
  }

  #inLane(x, margin = 0) {
    return this.lanes.some((lane) => Math.abs(x - lane) < LANE - margin);
  }

  timeLeft(pos) {
    return Math.max(0, SWELL_WARNING - this.time) + (pos.z - 0.8 - this.z) / SWELL_SPEED;
  }

  contains(pos, margin = 0) {
    const passed = this.z > pos.z + 1;
    return !passed && !this.#inLane(pos.x, margin);
  }

  escape(pos) {
    const lane = this.lanes.reduce((a, b) => (Math.abs(pos.x - a) < Math.abs(pos.x - b) ? a : b));
    const reachable = Math.abs(lane - pos.x) - LANE < this.timeLeft(pos) * 5;
    // Too far to run: face the water, ready to roll through it.
    if (!reachable) return { x: 0, z: -1 };
    return { x: Math.sign(lane - pos.x) || 1, z: 0 };
  }

  update(dt) {
    this.time += dt;
    const ready = Math.min(1, this.time / SWELL_WARNING);
    if (this.time > SWELL_WARNING) this.z += SWELL_SPEED * dt;
    const leaving = Math.max(0, (this.z - QUAY.maxZ + 2) / 4);
    for (const marker of this.markers) marker.show(ready, 0.8 * (1 - leaving));

    const [a, b] = this.lanes;
    this.figure.set(
      [
        [QUAY.minX - 26, a - LANE],
        [a + LANE, b - LANE],
        [b + LANE, QUAY.maxX + 26],
      ],
      this.z,
      Math.min(ready, 1 - leaving),
    );
    for (const hero of this.game.heroes) {
      if (this.struck.has(hero) || Math.abs(hero.pos.z - this.z) > 0.7 || this.#inLane(hero.pos.x)) continue;
      const from = { x: hero.pos.x, z: this.z - 1 };
      if (hero.takeHit({ damage: this.damage, from, push: 1.6 }) > 0) this.struck.add(hero);
    }
    this.done = leaving >= 1;
  }

  dispose() {
    for (const marker of this.markers) this.game.figures.give(marker);
    this.game.figures.give(this.figure);
  }
}
