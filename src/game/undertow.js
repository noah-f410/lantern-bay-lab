import { Vector3 } from 'three';
import { UNDERTOW } from '../config.js';
import { clamp, flatDistance, heading, nearestOnSegment, segmentGap, smooth, turn } from '../core/math.js';
import { ARM_ANCHORS } from '../world/layout.js';
import { Hazard, Swell } from './hazards.js';

const HOME = { x: 0, z: -50 };
const EYE = new Vector3(0, 3.9, -43.2);
const MOUTH = new Vector3(0, 1.8, -42);
const EDGE = 2.5;
const AIM = 1.25;
const DROP = 0.16;
const STRAIN = 210;

const reachOf = (anchor) => (anchor.pier ? 7.5 : 14.6);

/** One arm: rises, aims at someone, comes down, and lies there long enough to be hit back. */
class Arm {
  constructor(game, boss) {
    this.game = game;
    this.boss = boss;
    this.anchor = ARM_ANCHORS[0];
    this.yaw = 0;
    this.state = 'away';
    this.time = 0;
    this.emerge = 0;
    this.fall = 0;
    this.charge = 0;
    this.flash = 0;
    this.strain = 0;
    this.radius = 0.85;
    this.maxHp = STRAIN * 2;
    this.from = new Vector3();
    this.to = new Vector3();
    this.figure = game.figures.arm();
    game.root.add(this.figure.root);
    this.figure.update(0, this);
  }

  get targetable() {
    return this.state === 'rest';
  }

  nearest(pos) {
    return nearestOnSegment(pos, this.from, this.to);
  }

  aimPoint(from) {
    const { x, z } = this.nearest(from);
    return new Vector3(x, 0.8, z);
  }

  struckBy(a, b, reach) {
    return segmentGap(a, b, this.from, this.to) <= reach + this.radius;
  }

  #enter(state) {
    this.state = state;
    this.time = 0;
  }

  takeHit(hit) {
    if (!this.targetable) return 0;
    const dealt = this.boss.hurt(hit.damage);
    this.flash = hit.kind === 'burn' ? 0.35 : 1;
    this.strain += dealt;
    if (this.strain >= STRAIN) {
      this.boss.hurt(45);
      this.game.emit('armBroken', { pos: this.aimPoint(this.game.active.pos) });
      this.leave();
    }
    return dealt;
  }

  strike(anchor, yaw, rest) {
    this.anchor = anchor;
    this.yaw = yaw;
    this.rest = rest;
    this.strain = 0;
    const x = Math.sin(yaw);
    const z = Math.cos(yaw);
    this.from.set(anchor.x + x * EDGE, 0.75, anchor.z + z * EDGE);
    this.to.set(anchor.x + x * reachOf(anchor), 0.6, anchor.z + z * reachOf(anchor));
    this.#enter('rise');
    this.game.emit('armRise', { pos: anchor });
  }

  leave() {
    this.hazard?.cancel();
    this.hazard = null;
    if (this.state !== 'away') this.#enter('leave');
  }

  update(dt) {
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.state === 'rise') {
      this.emerge = clamp(this.time / 0.75, 0, 1);
      this.fall = 0;
      this.charge = 0;
      if (this.emerge >= 1) {
        this.#enter('aim');
        this.hazard = new Hazard(this.game, {
          shape: 'strip',
          x: this.from.x - Math.sin(this.yaw) * 0.6,
          z: this.from.z - Math.cos(this.yaw) * 0.6,
          yaw: this.yaw,
          length: reachOf(this.anchor) - EDGE + 1,
          half: 1.35,
          delay: AIM,
          onFire: (hazard) => {
            this.hazard = null;
            this.fall = 1;
            this.#enter('rest');
            this.game.burst(hazard, { damage: UNDERTOW.slam, push: 1.7, kind: 'arm' });
          },
        });
        this.game.hazards.push(this.hazard);
      }
    } else if (this.state === 'aim') {
      const left = AIM - (this.hazard?.time ?? AIM);
      this.charge = 1 - left / AIM;
      this.fall = left < DROP ? (1 - left / DROP) ** 2 : 0;
    } else if (this.state === 'rest') {
      this.charge = 0;
      this.fall = 1;
      if (this.time > this.rest) this.#enter('leave');
    } else if (this.state === 'leave') {
      this.charge = 0;
      this.fall = Math.min(this.fall, 1 - smooth(this.time / 0.45));
      this.emerge = Math.min(this.emerge, 1 - clamp((this.time - 0.15) / 0.8, 0, 1));
      if (this.emerge <= 0) this.#enter('away');
    }
    this.figure.update(dt, this);
  }

  dispose() {
    this.hazard?.cancel();
    this.game.figures.give(this.figure);
  }
}

export class Undertow {
  constructor(game) {
    this.game = game;
    this.home = HOME;
    this.maxHp = UNDERTOW.hp * game.difficulty.bossHealth;
    this.hp = this.maxHp;
    this.phase = 'asleep';
    this.time = 0;
    this.rise = 0;
    this.sink = 0;
    this.lid = 0;
    this.pain = 0;
    this.flash = 0;
    this.shudder = 0;
    this.wait = 1.2;
    this.brood = 9;
    this.last = null;
    this.gaze = new Vector3(0, 1, 0);
    this.figure = game.figures.undertow();
    game.root.add(this.figure.root);
    this.arms = [new Arm(game, this), new Arm(game, this), new Arm(game, this)];
    this.eye = this.#eye();
    this.figure.update(0, this);
  }

  /** The eye hangs over open water, so only something thrown or shot can reach it. */
  #eye() {
    const boss = this;
    return {
      aloft: true,
      radius: 1.9,
      maxHp: 1000,
      get targetable() {
        return boss.vulnerable && boss.lid > 0.6;
      },
      nearest: () => EYE,
      aimPoint: () => EYE.clone(),
      struckBy: (a, b, reach) => segmentGap(a, b, EYE, EYE) <= reach + 1.9,
      takeHit: (hit) => boss.hurt(hit.damage * 0.75),
    };
  }

  get vulnerable() {
    return this.phase === 'first' || this.phase === 'second' || this.phase === 'pinned';
  }

  get visible() {
    return !['asleep', 'gone'].includes(this.phase);
  }

  get share() {
    return this.hp / this.maxHp;
  }

  targets() {
    return this.vulnerable ? [...this.arms, this.eye] : [];
  }

  #enter(phase) {
    this.phase = phase;
    this.time = 0;
    this.game.emit('undertow', { phase, boss: this });
  }

  wake() {
    this.#enter('waking');
  }

  pin() {
    for (const arm of this.arms) arm.leave();
    this.#enter('pinned');
  }

  strikeDown() {
    for (const arm of this.arms) arm.leave();
    this.hp = 0;
    this.#enter('dying');
  }

  hurt(amount) {
    if (!this.vulnerable) return 0;
    this.hp = Math.max(this.maxHp * 0.04, this.hp - amount);
    this.flash = Math.max(this.flash, 0.6);
    if (this.phase === 'first' && this.share <= UNDERTOW.second) {
      this.wait = Math.max(this.wait, 1.6);
      this.last = 'spit';
      this.#enter('second');
    } else if (this.phase === 'second' && this.share <= UNDERTOW.dark) {
      this.hp = this.maxHp * UNDERTOW.dark;
      for (const arm of this.arms) arm.leave();
      for (const hazard of this.game.hazards) hazard.cancel?.();
      this.wait = 6;
      this.#enter('dark');
    }
    return amount;
  }

  update(dt) {
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 4);
    this.shudder = Math.max(0, this.shudder - dt * 0.8);
    const { active } = this.game;
    this.gaze.set(active.pos.x, 1.2, active.pos.z);

    if (this.phase === 'waking') {
      this.rise = clamp(this.time / 3.6, 0, 1);
      this.lid = this.time > 3.5 ? 1 : 0;
      if (this.time < 3.4) this.shudder = 0.5;
      if (this.time > 5.4) this.#enter('first');
    } else if (this.phase === 'first' || this.phase === 'second') {
      this.rise = 1;
      this.lid = this.time % 7 > 6.82 ? 0 : 1;
      this.#act(dt);
    } else if (this.phase === 'dark') {
      this.lid = 0;
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = 4.5;
        this.#slam(1.6);
      }
    } else if (this.phase === 'pinned') {
      this.lid = 1;
      this.pain = 1;
      this.shudder = Math.max(this.shudder, 0.25);
    } else if (this.phase === 'dying') {
      this.pain = 1;
      this.shudder = this.time < 3.5 ? 1 : 0.3;
      this.lid = this.time < 2.6 ? 1 : 0;
      this.sink = smooth((this.time - 1.4) / 4.4);
      if (this.time > 6) this.#enter('gone');
    }
    for (const arm of this.arms) arm.update(dt);
    this.figure.root.visible = this.phase !== 'gone';
    if (this.phase !== 'gone') this.figure.update(dt, this);
  }

  #act(dt) {
    const late = this.phase === 'second';
    if (late) {
      this.brood -= dt;
      if (this.brood <= 0) {
        this.brood = 14;
        const room = 3 - this.game.creatures.length;
        for (let i = 0; i < room; i += 1) this.game.after(i * 0.5, () => this.game.spawn('murkling'));
      }
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    const { random } = this.game;
    const roll = random.next();
    let move = 'slam';
    if (late && this.last !== 'swell' && roll < 0.3) move = 'swell';
    else if (this.last !== 'spit' && roll < (late ? 0.55 : 0.32)) move = 'spit';
    this.last = move;
    if (move === 'swell') {
      this.game.hazards.push(new Swell(this.game, UNDERTOW.swell));
      this.game.emit('swell', {});
      this.wait = 4.4;
    } else if (move === 'spit') {
      this.#spit(late ? 5 : 3);
      this.wait = late ? 2.5 : 3;
    } else {
      this.#slam(late ? 2.7 : 3.1);
      if (late || this.share < 0.82) this.game.after(0.55, () => this.vulnerable && this.#slam(2.7));
      this.wait = late ? 3.1 : 3.5;
    }
  }

  #slam(rest) {
    const arm = this.arms.find((candidate) => candidate.state === 'away');
    if (!arm) return;
    const { random, active, heroes } = this.game;
    const standing = heroes.filter((hero) => hero.standing);
    const target = random.chance(0.65) && active.standing ? active : random.pick(standing.length ? standing : heroes);
    const options = ARM_ANCHORS.filter((anchor) => !this.arms.some((other) => other !== arm && other.state !== 'away' && other.anchor === anchor))
      .map((anchor) => {
        const wanted = heading(target.pos.x - anchor.x, target.pos.z - anchor.z);
        const off = turn(anchor.yaw, wanted);
        const over = Math.max(0, flatDistance(anchor, target.pos) - reachOf(anchor) + 0.5);
        return { anchor, yaw: anchor.yaw + clamp(off, -0.7, 0.7), miss: over + Math.max(0, Math.abs(off) - 0.7) * 6 };
      })
      .sort((a, b) => a.miss - b.miss);
    const hits = options.filter((option) => option.miss === 0);
    const choice = hits.length ? random.pick(hits) : options[0];
    arm.strike(choice.anchor, choice.yaw, rest);
  }

  #spit(count) {
    const { random, active, heroes, ground } = this.game;
    this.shudder = Math.max(this.shudder, 0.4);
    this.game.emit('spit', { pos: MOUTH });
    for (let i = 0; i < count; i += 1) {
      const target = i === 0 ? active : random.pick(heroes);
      const spread = i === 0 ? 0.6 : 4.5;
      const spot = {
        x: target.pos.x + target.vel.x * 0.5 + random.range(-spread, spread),
        z: target.pos.z + target.vel.z * 0.5 + random.range(-spread, spread),
      };
      ground.resolve(spot, 0.3);
      this.game.lob(MOUTH, spot, { radius: 1.9, flight: 1.35 + i * 0.14, damage: UNDERTOW.spit });
    }
  }

  dispose() {
    for (const arm of this.arms) arm.dispose();
    this.game.figures.give(this.figure);
  }
}
