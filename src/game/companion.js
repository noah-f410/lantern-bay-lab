import { flatDistance, heading, turn } from '../core/math.js';
import { idle } from './intent.js';

const LEASH = 17;

/** Decides for a keeper the player is not controlling: stay close, stay alive, help out. */
export class Companion {
  constructor(hero, slot) {
    this.hero = hero;
    this.slot = slot;
    this.side = slot % 2 ? 1 : -1;
    this.rethink = 0;
    this.target = null;
  }

  get #ranged() {
    return this.hero.def.attack.kind === 'bolt';
  }

  intent(dt) {
    const { hero } = this;
    const { game } = hero;
    const intent = idle();
    if (!hero.standing || game.outcome) return intent;

    const danger = game.dangerAt(hero.pos, hero.radius + 0.35);
    if (danger && danger.timeLeft(hero.pos) < 0.9) {
      intent.move = danger.escape(hero.pos);
      intent.dodge = danger.timeLeft(hero.pos) < 0.28;
      return intent;
    }

    this.rethink -= dt;
    if (this.rethink <= 0 || !this.target?.targetable) {
      this.rethink = game.random.range(0.35, 0.7);
      this.target = this.#choose();
      if (game.random.chance(0.2)) this.side *= -1;
    }
    if (this.target) this.#fight(intent, this.target);
    else this.#follow(intent);
    return intent;
  }

  #choose() {
    const { hero } = this;
    const { game } = hero;
    let best = null;
    for (const target of game.targets) {
      if (!target.targetable || (target.aloft && !this.#ranged)) continue;
      const near = target.nearest(hero.pos);
      const distance = flatDistance(hero.pos, near);
      if (!target.aloft && flatDistance(game.active.pos, near) > LEASH && distance > 8) continue;
      const score = distance + (target.aloft ? 10 : 0);
      if (!best || score < best.score) best = { target, score };
    }
    return best?.target ?? null;
  }

  #crowd(spot, radius) {
    let count = 0;
    for (const target of this.hero.game.targets) {
      if (!target.targetable || target.aloft) continue;
      if (flatDistance(spot, target.nearest(spot)) - target.radius < radius) count += target.maxHp > 150 ? 2 : 1;
    }
    return count;
  }

  #fight(intent, target) {
    const { hero } = this;
    const { game, def } = hero;
    const near = target.nearest(hero.pos);
    const dx = near.x - hero.pos.x;
    const dz = near.z - hero.pos.z;
    const distance = Math.hypot(dx, dz) || 1;
    const gap = distance - target.radius;
    intent.aimYaw = heading(dx, dz);
    let way = { x: 0, z: 0 };
    let pace = 1;

    if (this.#ranged) {
      intent.aimPoint = target.aimPoint(hero.pos);
      const reach = target.aloft ? 34 : 15;
      if (gap > reach) way = game.ground.route(hero.pos, near);
      else if (gap < 5) way = { x: -dx / distance, z: -dz / distance };
      else {
        way = { x: (-dz / distance) * this.side, z: (dx / distance) * this.side };
        pace = 0.4;
      }
      intent.attack = gap < reach + 6;
      intent.ability = !target.aloft && gap < 14 && this.#crowd(near, 3.4) >= 3;
    } else {
      const reach = def.attack.range;
      if (gap > reach * 0.7) way = game.ground.route(hero.pos, near);
      intent.attack = gap < reach + 0.7;
      const crowd = this.#crowd(hero.pos, def.id === 'oda' ? 6 : 6.5);
      const facing = Math.abs(turn(hero.yaw, intent.aimYaw)) < 0.7;
      intent.ability = crowd >= 3 || (crowd >= 2 && target.maxHp > 150 && gap < 5 && facing);
    }
    way = game.ground.steer(hero.pos, way, hero.radius, distance);
    intent.move = { x: way.x * pace, z: way.z * pace };
  }

  #follow(intent) {
    const { hero } = this;
    const { game } = hero;
    const leader = game.active;
    const angle = leader.yaw + Math.PI + this.side * 0.75;
    const post = { x: leader.pos.x + Math.sin(angle) * 2.3, z: leader.pos.z + Math.cos(angle) * 2.3 };
    const distance = flatDistance(hero.pos, post);
    if (distance < 1.1) return;
    const way = game.ground.steer(hero.pos, game.ground.route(hero.pos, post), hero.radius, distance);
    const pace = Math.min(1, (distance - 0.8) / 2);
    intent.move = { x: way.x * pace, z: way.z * pace };
  }
}
