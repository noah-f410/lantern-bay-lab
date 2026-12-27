import { Vector3 } from 'three';
import { CREATURES } from '../config.js';
import { TAU, damp, dampAngle, flatDistance, heading, lerp, segmentGap, smooth, turn } from '../core/math.js';
import { WATER_LEVEL } from '../world/layout.js';
import { Hazard } from './hazards.js';

const EMERGE = 0.95;
const PUSH_FADE = 7;
/** A creature that walks this long without getting anywhere leaps clear instead. */
const PATIENCE = 2.4;

class Creature {
  constructor(game, kind, landing) {
    this.game = game;
    this.kind = kind;
    this.spec = CREATURES[kind];
    this.radius = this.spec.radius;
    this.height = this.spec.height;
    this.maxHp = this.spec.hp * game.difficulty.creatureHealth;
    this.hp = this.maxHp;
    const inland = this.radius + 0.9;
    this.from = new Vector3(landing.x - landing.dx * 1.6, WATER_LEVEL - 0.8, landing.z - landing.dz * 1.6);
    this.to = new Vector3(landing.x + landing.dx * inland, 0, landing.z + landing.dz * inland);
    this.pos = this.from.clone();
    this.yaw = heading(landing.dx, landing.dz);
    this.impulse = new Vector3();
    this.state = 'emerge';
    this.time = 0;
    this.phase = game.random.range(0, TAU);
    this.speed = 0;
    this.stunned = 0;
    this.rooted = 0;
    this.cracked = 0;
    this.exposed = { by: 1, left: 0 };
    this.flash = 0;
    this.attack = null;
    this.prey = null;
    this.repick = 0;
    this.effort = { walked: 0, x: this.to.x, z: this.to.z };
    this.gone = false;
    this.side = game.random.chance(0.5) ? 1 : -1;
    this.figure = game.figures.creature(kind);
    game.root.add(this.figure.root);
    this.figure.update(0, this);
  }

  get alive() {
    return this.state !== 'dying';
  }

  get targetable() {
    return this.alive && (this.state !== 'emerge' || this.time > EMERGE * 0.6);
  }

  nearest() {
    return this.pos;
  }

  aimPoint() {
    return new Vector3(this.pos.x, this.pos.y + this.height * 0.6, this.pos.z);
  }

  struckBy(a, b, reach) {
    const { x, y, z } = this.pos;
    const low = { x, y: y + this.radius * 0.5, z };
    const high = { x, y: y + this.height - this.radius * 0.4, z };
    return segmentGap(a, b, low, high) <= reach + this.radius;
  }

  enter(state) {
    this.state = state;
    this.time = 0;
  }

  /** Lets someone else have a turn at attacking. */
  yieldTurn() {
    this.game.attackers.delete(this);
  }

  /** Stops whatever it was winding up to do. */
  interrupt() {
    this.hazard?.cancel();
    this.hazard = null;
    this.yieldTurn();
    if (this.state !== 'emerge') this.enter('chase');
  }

  resist() {
    return 1;
  }

  takeHit(hit) {
    if (!this.targetable) return 0;
    const damage = hit.damage * this.resist(hit) * (this.exposed.left > 0 ? this.exposed.by : 1);
    this.hp -= damage;
    this.flash = hit.kind === 'burn' ? Math.max(this.flash, 0.35) : 1;
    if (hit.crack) this.cracked = hit.crack;
    if (hit.expose) this.exposed = { by: hit.expose, left: hit.root };
    if (hit.root) this.rooted = Math.max(this.rooted, hit.root);
    if (hit.stun) {
      this.stunned = Math.max(this.stunned, hit.stun);
      this.interrupt();
    }
    if (hit.push && hit.from) {
      const dx = this.pos.x - hit.from.x;
      const dz = this.pos.z - hit.from.z;
      const length = Math.hypot(dx, dz) || 1;
      const force = (hit.push / this.spec.weight) * (this.rooted > 0 ? 0.3 : 1);
      this.impulse.x += (dx / length) * force;
      this.impulse.z += (dz / length) * force;
    }
    if (this.hp <= 0) this.#die();
    return damage;
  }

  #die() {
    this.interrupt();
    this.enter('dying');
    this.game.creatureFell(this);
  }

  /** Walks a direction, going around props. */
  move(dt, way, speed) {
    const pace = this.rooted > 0 ? 0 : speed;
    const room = this.prey ? flatDistance(this.pos, this.prey.pos) : Infinity;
    const clear = this.game.ground.steer(this.pos, way, this.radius, room);
    this.pos.x += clear.x * pace * dt;
    this.pos.z += clear.z * pace * dt;
    this.speed = damp(this.speed, pace, 10, dt);
    this.phase += pace * dt * 2.1;
    if (pace > 0) this.#watchEffort(dt);
  }

  /** Nothing should hold up the night by getting caught on something. */
  #watchEffort(dt) {
    const { effort } = this;
    effort.walked += dt;
    if (effort.walked < PATIENCE) return;
    const caught = flatDistance(this.pos, effort) < 0.6 && this.prey && flatDistance(this.pos, this.prey.pos) > 4;
    Object.assign(effort, { walked: 0, x: this.pos.x, z: this.pos.z });
    if (!caught) return;
    const { x, z } = this.game.ground.resolve({ x: lerp(this.pos.x, this.prey.pos.x, 0.4), z: lerp(this.pos.z, this.prey.pos.z, 0.4) }, this.radius);
    this.from.copy(this.pos);
    this.to.set(x, 0, z);
    this.enter('emerge');
  }

  face(dt, spot, rate = 9) {
    this.yaw = dampAngle(this.yaw, heading(spot.x - this.pos.x, spot.z - this.pos.z), rate, dt);
  }

  #hunt(dt) {
    this.repick -= dt;
    if (this.repick <= 0 || !this.prey?.standing) {
      this.repick = this.game.random.range(0.8, 1.4);
      this.prey = this.game.preyFor(this);
    }
    return this.prey;
  }

  update(dt) {
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.rooted = Math.max(0, this.rooted - dt);
    this.cracked = Math.max(0, this.cracked - dt);
    this.exposed.left = Math.max(0, this.exposed.left - dt);

    if (this.state === 'dying') {
      this.gone = this.time > 0.7;
    } else if (this.state === 'emerge') {
      const t = Math.min(1, this.time / EMERGE);
      this.pos.lerpVectors(this.from, this.to, smooth(t));
      this.pos.y = lerp(this.from.y, this.to.y, smooth(t * 1.25)) + Math.sin(Math.PI * t) * 0.9;
      if (t >= 1) {
        this.pos.y = 0;
        this.enter('chase');
      }
    } else {
      const prey = this.#hunt(dt);
      if (this.stunned > 0) {
        this.stunned = Math.max(0, this.stunned - dt);
        this.speed = damp(this.speed, 0, 12, dt);
      } else if (prey && !this.game.outcome) {
        this.think(dt, prey);
      } else {
        this.speed = damp(this.speed, 0, 6, dt);
      }
      this.pos.x += this.impulse.x * dt;
      this.pos.z += this.impulse.z * dt;
      this.impulse.multiplyScalar(Math.exp(-PUSH_FADE * dt));
      this.game.ground.resolve(this.pos, this.radius);
    }
    this.figure.update(dt, this);
  }

  dispose() {
    this.hazard?.cancel();
    this.game.figures.give(this.figure);
  }
}

class Murkling extends Creature {
  think(dt, prey) {
    const dx = prey.pos.x - this.pos.x;
    const dz = prey.pos.z - this.pos.z;
    const distance = Math.hypot(dx, dz) || 1;
    if (this.state === 'windup') {
      this.speed = damp(this.speed, 0, 12, dt);
      this.face(dt, prey.pos, 10);
      if (this.time > 0.46) {
        this.leap = { x: Math.sin(this.yaw), z: Math.cos(this.yaw), bitten: false };
        this.enter('lunge');
        this.game.emit('lunge', { creature: this });
      }
    } else if (this.state === 'lunge') {
      const pace = this.rooted > 0 ? 0 : 10;
      this.pos.x += this.leap.x * pace * dt;
      this.pos.z += this.leap.z * pace * dt;
      if (!this.leap.bitten) {
        for (const hero of this.game.heroes) {
          if (flatDistance(hero.pos, this.pos) > this.radius + hero.radius + 0.3) continue;
          if (hero.takeHit({ damage: this.spec.damage, from: this.pos, push: 0.7 }) > 0) this.leap.bitten = true;
        }
      }
      if (this.time > 0.27) {
        this.yieldTurn();
        this.enter('recover');
      }
    } else if (this.state === 'recover') {
      this.speed = damp(this.speed, 0, 12, dt);
      if (this.time > 0.75) this.enter('chase');
    } else if (distance < 2.5 && this.game.claimAttack(this)) {
      this.enter('windup');
    } else if (distance < 3.4) {
      // Waiting for an opening: circle just out of reach.
      const out = distance < 2.6 ? -0.5 : 0;
      this.face(dt, prey.pos);
      this.move(dt, { x: (-dz / distance) * this.side + (dx / distance) * out, z: (dx / distance) * this.side + (dz / distance) * out }, this.spec.speed * 0.55);
    } else {
      const way = this.game.ground.route(this.pos, prey.pos, this.radius);
      this.yaw = dampAngle(this.yaw, heading(way.x, way.z), 9, dt);
      this.move(dt, way, this.spec.speed);
    }
  }
}

class Brinespit extends Creature {
  constructor(game, kind, landing) {
    super(game, kind, landing);
    this.reload = game.random.range(1, 2.4);
  }

  think(dt, prey) {
    const dx = prey.pos.x - this.pos.x;
    const dz = prey.pos.z - this.pos.z;
    const distance = Math.hypot(dx, dz) || 1;
    this.face(dt, prey.pos, 6);
    if (this.state === 'windup') {
      this.speed = damp(this.speed, 0, 8, dt);
      if (this.time < 0.6) return;
      const { random } = this.game;
      const spot = {
        x: prey.pos.x + prey.vel.x * 0.55 + random.range(-0.5, 0.5),
        z: prey.pos.z + prey.vel.z * 0.55 + random.range(-0.5, 0.5),
      };
      const mouth = new Vector3(this.pos.x + Math.sin(this.yaw) * 0.5, 1.4, this.pos.z + Math.cos(this.yaw) * 0.5);
      this.game.lob(mouth, spot, { radius: 1.6, flight: 1.15, damage: this.spec.damage });
      this.reload = random.range(2.6, 3.8);
      this.enter('chase');
      return;
    }
    this.reload -= dt;
    if (this.reload <= 0 && distance < 16) {
      this.enter('windup');
      return;
    }
    let way;
    let pace = 1;
    if (distance < 6) way = { x: -dx / distance, z: -dz / distance };
    else if (distance > 12) way = this.game.ground.route(this.pos, prey.pos, this.radius);
    else {
      way = { x: (-dz / distance) * this.side, z: (dx / distance) * this.side };
      pace = 0.45;
    }
    this.move(dt, way, this.spec.speed * pace);
  }
}

class Wrackback extends Creature {
  constructor(game, kind, landing) {
    super(game, kind, landing);
    this.rush = 2.5;
  }

  /** The shell turns most blows from the front until it is cracked or the creature is dazed. */
  resist(hit) {
    if (this.cracked > 0 || this.stunned > 0 || hit.crack || !hit.from) return 1;
    const side = Math.abs(turn(this.yaw, heading(hit.from.x - this.pos.x, hit.from.z - this.pos.z)));
    if (side > 1.75) return 1;
    this.game.emit('clank', { creature: this });
    return this.spec.armor;
  }

  think(dt, prey) {
    const distance = flatDistance(this.pos, prey.pos);
    this.rush = Math.max(0, this.rush - dt);
    if (this.state === 'windup') {
      this.speed = damp(this.speed, 0, 10, dt);
    } else if (this.state === 'charge') {
      this.speed = 6;
      this.phase += dt * 16;
      if (this.rooted <= 0) {
        this.pos.x += Math.sin(this.yaw) * 13 * dt;
        this.pos.z += Math.cos(this.yaw) * 13 * dt;
      }
      for (const hero of this.game.heroes) {
        if (this.trampled.has(hero) || flatDistance(hero.pos, this.pos) > this.radius + hero.radius + 0.25) continue;
        if (hero.takeHit({ damage: this.spec.damage, from: this.pos, push: 1.6 }) > 0) this.trampled.add(hero);
      }
      if (this.time > 0.74) {
        this.yieldTurn();
        this.daze = 1.5;
        this.enter('recover');
      }
    } else if (this.state === 'slam') {
      if (this.time > 0.35) {
        this.yieldTurn();
        this.daze = 0.75;
        this.enter('recover');
      }
    } else if (this.state === 'recover') {
      this.speed = damp(this.speed, 0, 8, dt);
      if (this.time > this.daze) this.enter('chase');
    } else {
      const lined = Math.abs(turn(this.yaw, heading(prey.pos.x - this.pos.x, prey.pos.z - this.pos.z))) < 0.35;
      if (distance < 3.3 && lined && this.game.claimAttack(this)) this.#slam();
      else if (distance > 5 && distance < 11 && lined && this.rush <= 0 && this.rooted <= 0 && this.game.claimAttack(this)) this.#charge();
      else {
        this.face(dt, prey.pos, 4);
        if (distance > 2.4) this.move(dt, this.game.ground.route(this.pos, prey.pos, this.radius), this.spec.speed);
      }
    }
  }

  #slam() {
    this.attack = 'slam';
    this.enter('windup');
    this.hazard = new Hazard(this.game, {
      shape: 'circle',
      x: this.pos.x + Math.sin(this.yaw) * 2,
      z: this.pos.z + Math.cos(this.yaw) * 2,
      radius: 2.3,
      delay: 0.9,
      onFire: (hazard) => {
        this.hazard = null;
        this.enter('slam');
        this.game.burst(hazard, { damage: this.spec.damage, push: 1.3, kind: 'slam' });
      },
    });
    this.game.hazards.push(this.hazard);
  }

  #charge() {
    this.attack = 'charge';
    this.rush = this.game.random.range(5, 8);
    this.enter('windup');
    this.hazard = new Hazard(this.game, {
      shape: 'strip',
      x: this.pos.x,
      z: this.pos.z,
      yaw: this.yaw,
      length: 11,
      half: 1.25,
      delay: 0.85,
      onFire: () => {
        this.hazard = null;
        this.trampled = new Set();
        this.enter('charge');
        this.game.emit('charge', { creature: this });
      },
    });
    this.game.hazards.push(this.hazard);
  }
}

const KINDS = { murkling: Murkling, brinespit: Brinespit, wrackback: Wrackback };

export const createCreature = (game, kind, landing) => new KINDS[kind](game, kind, landing);
