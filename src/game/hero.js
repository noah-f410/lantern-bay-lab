import { Vector3 } from 'three';
import { ECHO } from '../config.js';
import { TAU, clamp, damp, dampAngle, heading } from '../core/math.js';
import { Recorder } from './echo.js';

const DODGE_TIME = 0.46;
const DODGE_SAFE = 0.38;
const RISE_AFTER = 10;
const STRIDE = 2.6;
const PUSH_FADE = 7;

export class Hero {
  constructor(game, def, spot) {
    this.game = game;
    this.def = def;
    this.pos = new Vector3(spot.x, 0, spot.z);
    this.vel = new Vector3();
    this.impulse = new Vector3();
    this.yaw = Math.PI;
    this.radius = 0.42;
    this.maxHp = def.maxHp;
    this.hp = def.maxHp;
    this.state = 'free';
    this.time = 0;
    this.step = 0;
    this.phase = 0;
    this.speed = 0;
    this.cooldowns = { ability: 0, dodge: 0 };
    this.safe = 0;
    this.comboLeft = 0;
    this.flash = 0;
    this.released = false;
    this.aim = null;
    this.held = { action: null, left: 0 };
    this.roll = { x: 0, z: 0 };
    this.downFor = 0;
    this.progress = 0;
    this.recorder = new Recorder(ECHO.window);
    this.figure = game.figures.keeper(def);
    game.root.add(this.figure.root);
    this.figure.update(0, this, true);
  }

  get standing() {
    return this.state !== 'down';
  }

  get active() {
    return this.game.active === this;
  }

  /** Companions hit more softly, so the keeper you control decides the fight. */
  get power() {
    return this.active ? 1 : 0.4;
  }

  enter(state) {
    this.state = state;
    this.time = 0;
    this.released = false;
  }

  update(dt, intent) {
    this.time += dt;
    this.cooldowns.ability = Math.max(0, this.cooldowns.ability - dt);
    this.cooldowns.dodge = Math.max(0, this.cooldowns.dodge - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.comboLeft = Math.max(0, this.comboLeft - dt);
    this.flash = Math.max(0, this.flash - dt * 4.5);
    this.#hold(dt, intent);

    let pace = 1;
    if (this.state === 'down') {
      pace = 0;
      this.downFor += dt;
      if (this.downFor >= RISE_AFTER && !this.game.outcome) this.rise(0.4);
    } else if (this.state === 'dodge') {
      if (this.time >= DODGE_TIME) this.enter('free');
    } else if (this.state === 'attack') {
      pace = this.#attack(intent);
    } else if (this.state === 'ability') {
      pace = this.#ability();
    } else if (this.state === 'hit') {
      pace = 0.25;
      if (this.time > 0.26) this.enter('free');
    } else if (this.state === 'interact') {
      pace = 0;
      if (!intent.interact || !this.game.canInteract(this)) this.enter('free');
    }
    if (this.state === 'free') this.#begin(intent);

    this.#walk(dt, intent, pace);
    this.figure.update(dt, this);
    if (this.standing) {
      this.recorder.frame(dt, {
        x: this.pos.x,
        z: this.pos.z,
        yaw: this.yaw,
        state: this.state,
        time: this.time,
        step: this.step,
        speed: this.speed,
        phase: this.phase,
        hp: this.hp,
      });
    }
  }

  /** Remembers a press for a moment, so one made mid-swing still counts. */
  #hold(dt, intent) {
    this.held.left = Math.max(0, this.held.left - dt);
    if (intent.dodge) this.held = { action: 'dodge', left: 0.2 };
    else if (intent.ability) this.held = { action: 'ability', left: 0.3 };
  }

  #wants(action) {
    return this.held.left > 0 && this.held.action === action && this.cooldowns[action] <= 0;
  }

  #begin(intent) {
    if (this.#wants('dodge')) this.#startDodge(intent);
    else if (this.#wants('ability')) this.#startAbility(intent);
    else if (intent.interact && this.game.canInteract(this)) this.enter('interact');
    else if (intent.attack) this.#startAttack(intent);
  }

  #startDodge(intent) {
    this.held.left = 0;
    const length = Math.hypot(intent.move.x, intent.move.z);
    this.roll =
      length > 0.1
        ? { x: intent.move.x / length, z: intent.move.z / length }
        : { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
    this.enter('dodge');
    this.yaw = heading(this.roll.x, this.roll.z);
    this.safe = Math.max(this.safe, DODGE_SAFE);
    this.cooldowns.dodge = this.def.dodge.cooldown + DODGE_TIME;
    this.comboLeft = 0;
    this.game.emit('dodge', { hero: this });
  }

  #startAttack(intent) {
    const { attack } = this.def;
    if (this.comboLeft <= 0) this.step = 0;
    this.aim = this.game.aimFor(this, intent, attack);
    this.enter('attack');
    if (attack.kind === 'melee') {
      const reach = this.aim.gap === null ? attack.lunge * 0.35 : clamp(this.aim.gap - 0.5, 0, attack.lunge);
      this.shove(Math.sin(this.aim.yaw), Math.cos(this.aim.yaw), reach);
    }
  }

  #attack(intent) {
    const { attack } = this.def;
    const step = attack.steps[this.step];
    if (this.#wants('dodge')) {
      this.#startDodge(intent);
      return 0;
    }
    if (!this.released && this.time >= step.hitAt) {
      this.released = true;
      if (attack.kind === 'bolt') this.aim = this.game.aimFor(this, intent, attack);
      this.#act({ kind: attack.kind, step: this.step, yaw: this.aim.yaw, point: this.aim.point });
    }
    if (this.time >= step.duration) {
      this.step = (this.step + 1) % attack.steps.length;
      this.comboLeft = 0.5;
      this.enter('free');
    }
    return attack.pace;
  }

  #startAbility(intent) {
    this.held.left = 0;
    this.aim = this.game.aimFor(this, intent, this.def.ability);
    this.cooldowns.ability = this.def.ability.cooldown;
    this.enter('ability');
  }

  #ability() {
    const { ability } = this.def;
    if (!this.released && this.time >= ability.hitAt) {
      this.released = true;
      this.#act({ kind: ability.kind, yaw: this.aim.yaw, point: this.aim.point });
    }
    if (this.time >= ability.duration) this.enter('free');
    return 0.15;
  }

  /** Does something now, and remembers it so an echo can do it again. */
  #act(action) {
    this.recorder.action(action);
    this.game.perform(this, action);
  }

  /** Slides the body a set distance, quickly at first. */
  shove(x, z, distance) {
    this.impulse.x += x * distance * PUSH_FADE;
    this.impulse.z += z * distance * PUSH_FADE;
  }

  #walk(dt, intent, pace) {
    if (this.state === 'dodge') {
      const speed = (this.def.dodge.distance / DODGE_TIME) * (1.35 - 0.7 * (this.time / DODGE_TIME));
      this.vel.set(this.roll.x * speed, 0, this.roll.z * speed);
    } else {
      const speed = this.def.speed * pace;
      this.vel.x = damp(this.vel.x, intent.move.x * speed, 14, dt);
      this.vel.z = damp(this.vel.z, intent.move.z * speed, 14, dt);
    }
    this.pos.x += (this.vel.x + this.impulse.x) * dt;
    this.pos.z += (this.vel.z + this.impulse.z) * dt;
    this.impulse.multiplyScalar(Math.exp(-PUSH_FADE * dt));
    this.game.ground.resolve(this.pos, this.radius);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.phase += ((this.speed * dt) / STRIDE) * TAU;

    if (this.state === 'attack' || this.state === 'ability') {
      this.yaw = dampAngle(this.yaw, this.aim.yaw, 26, dt);
    } else if (this.state === 'interact') {
      const { at } = this.game.interaction;
      this.yaw = dampAngle(this.yaw, heading(at.x - this.pos.x, at.z - this.pos.z), 12, dt);
    } else if (this.state === 'free' && this.speed > 0.5) {
      this.yaw = dampAngle(this.yaw, heading(this.vel.x, this.vel.z), 12, dt);
    }
  }

  takeHit({ damage, from = null, push = 0.5 }) {
    if (!this.standing || this.safe > 0 || this.game.outcome) return 0;
    const share = this.active ? 1 : 0.55;
    const amount = damage * this.game.difficulty.creatureDamage * share;
    if (!this.game.infiniteHealth) this.hp = Math.max(0, this.hp - amount);
    this.safe = 0.3;
    this.flash = 1;
    if (from) {
      const dx = this.pos.x - from.x;
      const dz = this.pos.z - from.z;
      const length = Math.hypot(dx, dz) || 1;
      this.shove(dx / length, dz / length, push);
    }
    this.game.emit('heroHit', { hero: this, amount });
    if (this.hp <= 0) {
      this.enter('down');
      this.downFor = 0;
      this.progress = 0;
      this.recorder.clear();
      this.game.heroFell(this);
    } else if (amount >= 10 && !this.def.poise && this.state !== 'ability' && this.state !== 'dodge') {
      this.enter('hit');
    }
    return amount;
  }

  mend(amount) {
    if (this.standing) this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  rise(share) {
    this.hp = Math.max(this.hp, this.maxHp * share);
    this.safe = 1.6;
    this.progress = 0;
    this.enter('free');
    this.game.emit('heroRise', { hero: this });
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}
