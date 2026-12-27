import { Vector3 } from 'three';
import { flatDistance, heading, smooth, turn } from '../core/math.js';

const forward = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

/** Pell's ember shot. */
export class Bolt {
  constructor(game, source, action) {
    const { attack } = source.def;
    this.game = game;
    this.source = source;
    this.attack = attack;
    this.life = attack.range / attack.speed;
    const ahead = forward(action.yaw);
    this.pos = new Vector3(source.pos.x + ahead.x * 0.9, 1.35, source.pos.z + ahead.z * 0.9);
    this.vel = new Vector3().subVectors(action.point, this.pos);
    if (this.vel.length() < 0.8 || this.vel.x * ahead.x + this.vel.z * ahead.z < 0) this.vel.set(ahead.x, 0, ahead.z);
    this.vel.normalize().multiplyScalar(attack.speed);
    this.last = this.pos.clone();
    this.done = false;
    this.figure = game.figures.bolt();
    this.figure.root.position.copy(this.pos);
    this.figure.root.lookAt(this.pos.x + this.vel.x, this.pos.y + this.vel.y, this.pos.z + this.vel.z);
    game.root.add(this.figure.root);
  }

  update(dt) {
    this.last.copy(this.pos);
    this.pos.addScaledVector(this.vel, dt);
    this.life -= dt;
    this.figure.root.position.copy(this.pos);
    for (const target of this.game.targets) {
      if (!target.targetable || !target.struckBy(this.last, this.pos, 0.2)) continue;
      this.game.land(this.source, target, {
        damage: this.attack.steps[0].damage,
        push: this.attack.push,
        kind: 'bolt',
        at: this.pos,
      });
      this.done = true;
      return;
    }
    if (this.pos.y < 0.06 && this.game.ground.contains(this.pos.x, this.pos.z)) {
      this.game.emit('spark', { pos: this.pos });
      this.done = true;
    }
    if (this.life <= 0) this.done = true;
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** A lobbed ball of brine. The marked ground where it lands does the damage. */
export class Glob {
  constructor(game, from, to, flight) {
    this.game = game;
    this.from = from.clone();
    this.to = new Vector3(to.x, 0.1, to.z);
    this.flight = flight;
    this.time = 0;
    this.pos = this.from.clone();
    this.done = false;
    this.figure = game.figures.glob();
    game.root.add(this.figure.root);
    this.update(0);
  }

  update(dt) {
    this.time += dt;
    const k = Math.min(1, this.time / this.flight);
    this.pos.lerpVectors(this.from, this.to, k);
    this.pos.y += Math.sin(Math.PI * k) * 5.2;
    this.figure.root.position.copy(this.pos);
    this.figure.wobble(this.time);
    this.done = k >= 1;
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** Oda's bell: a ring that widens and strikes each creature once. */
export class Toll {
  constructor(game, source) {
    this.game = game;
    this.source = source;
    this.spec = source.def.ability;
    this.pos = source.pos.clone();
    this.radius = 0.5;
    this.struck = new Set();
    this.done = false;
    this.figure = game.figures.ring();
    this.figure.root.position.copy(this.pos);
    this.figure.set(this.radius, 1);
    game.root.add(this.figure.root);
  }

  update(dt) {
    this.radius += dt * (6 + 22 * (1 - this.radius / (this.spec.radius * 1.35)));
    const { damage, push, stun, crack } = this.spec;
    if (this.radius < this.spec.radius + 0.4) {
      for (const target of this.game.targets) {
        if (!target.targetable || target.aloft || this.struck.has(target)) continue;
        const near = target.nearest(this.pos);
        if (flatDistance(this.pos, near) - target.radius > this.radius) continue;
        this.struck.add(target);
        this.game.land(this.source, target, { damage, push, stun, crack, kind: 'toll', from: this.pos });
      }
    }
    const spread = this.radius / (this.spec.radius * 1.2);
    this.figure.set(this.radius, Math.max(0, 1 - spread * spread));
    this.done = spread >= 1;
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** Pell's flare: a short throw, then burning ground. */
export class Flare {
  constructor(game, source, action) {
    this.game = game;
    this.source = source;
    this.spec = source.def.ability;
    this.from = new Vector3(source.pos.x, 1.9, source.pos.z);
    this.pos = new Vector3(action.point.x, 0, action.point.z);
    this.time = 0;
    this.tick = 0;
    this.lit = false;
    this.done = false;
    this.figure = game.figures.flare();
    this.figure.root.position.set(0, 0, 0);
    this.figure.pool.visible = false;
    this.figure.pool.position.set(this.pos.x, 0.05, this.pos.z);
    this.figure.spark.visible = true;
    this.figure.spark.position.copy(this.from);
    game.root.add(this.figure.root);
  }

  update(dt) {
    this.time += dt;
    const flight = 0.5;
    if (!this.lit) {
      const k = Math.min(1, this.time / flight);
      this.figure.spark.position.lerpVectors(this.from, this.pos, k);
      this.figure.spark.position.y += Math.sin(Math.PI * k) * 2.4;
      if (k < 1) return;
      this.lit = true;
      this.time = 0;
      this.figure.spark.visible = false;
      this.figure.pool.visible = true;
      this.game.emit('flareLit', { pos: this.pos, radius: this.spec.radius });
    }
    const left = this.spec.burn - this.time;
    const grown = smooth(this.time / 0.25);
    this.figure.pool.scale.setScalar(this.spec.radius * grown);
    this.figure.material.uniforms.uTime.value = this.time;
    this.figure.material.uniforms.uFade.value = Math.min(1, left / 0.8);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick += 0.25;
      for (const target of this.game.targets) {
        if (!target.targetable || target.aloft) continue;
        if (flatDistance(this.pos, target.nearest(this.pos)) - target.radius > this.spec.radius) continue;
        this.game.land(this.source, target, { damage: this.spec.damage * 0.25, kind: 'burn' });
      }
    }
    this.done = left <= 0;
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** Suri's net: flies out in a cone and pins what it lands on. */
export class Net {
  constructor(game, source, action) {
    this.game = game;
    this.source = source;
    this.spec = source.def.ability;
    this.yaw = action.yaw;
    this.from = source.pos.clone();
    this.travel = 0;
    this.struck = new Set();
    this.done = false;
    this.figure = game.figures.net();
    this.figure.root.position.set(this.from.x, 1.2, this.from.z);
    this.figure.root.rotation.y = this.yaw;
    game.root.add(this.figure.root);
    this.#show();
  }

  #show() {
    const k = this.travel / this.spec.range;
    const ahead = forward(this.yaw);
    this.figure.root.position.set(this.from.x + ahead.x * this.travel, 1.3 + Math.sin(k * Math.PI) * 0.9 - k * 1.1, this.from.z + ahead.z * this.travel);
    this.figure.lines.scale.setScalar(0.4 + k * 3.4);
    this.figure.lines.rotation.set(-1.1 * (1 - k), this.travel * 0.25, 0);
    this.figure.material.opacity = Math.min(1, (1 - k) * 5);
  }

  update(dt) {
    this.travel = Math.min(this.spec.range, this.travel + 21 * dt);
    const { arc, damage, root, expose } = this.spec;
    for (const target of this.game.targets) {
      if (!target.targetable || target.aloft || this.struck.has(target)) continue;
      const near = target.nearest(this.from);
      const dx = near.x - this.from.x;
      const dz = near.z - this.from.z;
      const gap = Math.hypot(dx, dz) - target.radius;
      if (gap > this.travel) continue;
      if (gap > 0.4 && Math.abs(turn(this.yaw, heading(dx, dz))) > arc / 2) continue;
      this.struck.add(target);
      this.game.land(this.source, target, { damage, root, expose, kind: 'net' });
    }
    this.#show();
    this.done = this.travel >= this.spec.range;
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** The signal gun's answer. */
export class Shot {
  constructor(game, from, to, onLand) {
    this.game = game;
    this.from = from;
    this.to = to;
    this.onLand = onLand;
    this.time = 0;
    this.pos = from.clone();
    this.done = false;
    this.figure = game.figures.shot();
    this.figure.root.position.copy(from);
    game.root.add(this.figure.root);
  }

  update(dt) {
    this.time += dt;
    const k = Math.min(1, this.time / 1.05);
    this.pos.lerpVectors(this.from, this.to, k);
    this.pos.y += Math.sin(Math.PI * k) * 2.2;
    this.figure.root.position.copy(this.pos);
    if (k < 1) return;
    this.done = true;
    this.onLand();
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}
