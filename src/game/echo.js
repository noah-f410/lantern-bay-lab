import { Vector3 } from 'three';
import { lerp, turn } from '../core/math.js';

/** Remembers the last few seconds of a keeper: where they stood and what they did. */
export class Recorder {
  constructor(window) {
    this.window = window;
    this.clear();
  }

  clear() {
    this.clock = 0;
    this.frames = [];
    this.actions = [];
  }

  get length() {
    return this.frames.length ? this.clock - this.frames[0].t : 0;
  }

  frame(dt, data) {
    this.clock += dt;
    this.frames.push({ ...data, t: this.clock });
    const oldest = this.clock - this.window;
    while (this.frames.length > 2 && this.frames[1].t <= oldest) this.frames.shift();
    while (this.actions.length && this.actions[0].t < this.frames[0].t) this.actions.shift();
  }

  action(data) {
    this.actions.push({ ...data, t: this.clock });
  }

  /** Copies out the most recent seconds, with times counted from the start of the copy. */
  take(seconds = this.window) {
    const start = Math.max(this.clock - seconds, this.frames[0]?.t ?? this.clock);
    const recent = (item) => item.t >= start - 1e-6;
    const rebase = (item) => ({ ...item, t: Math.max(0, item.t - start) });
    return {
      duration: this.clock - start,
      frames: this.frames.filter(recent).map(rebase),
      actions: this.actions.filter(recent).map(rebase),
    };
  }
}

/** A keeper's own past, walking the same steps and landing the same blows again. */
export class Echo {
  constructor(game, def, recording, { onDone = null } = {}) {
    this.game = game;
    this.def = def;
    this.recording = recording;
    this.onDone = onDone;
    this.isEcho = true;
    this.power = 1;
    this.pos = new Vector3();
    this.yaw = 0;
    this.clock = 0;
    this.cursor = 0;
    this.nextAction = 0;
    this.leaving = 0;
    this.done = false;
    this.figure = game.figures.echo(def);
    game.root.add(this.figure.root);
    this.#pose();
    this.figure.update(0, this, true);
  }

  #pose() {
    const { frames } = this.recording;
    while (this.cursor < frames.length - 2 && frames[this.cursor + 1].t <= this.clock) this.cursor += 1;
    const a = frames[this.cursor];
    const b = frames[Math.min(this.cursor + 1, frames.length - 1)];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (this.clock - a.t) / (b.t - a.t))) : 0;
    this.pos.set(lerp(a.x, b.x, k), 0, lerp(a.z, b.z, k));
    this.yaw = a.yaw + turn(a.yaw, b.yaw) * k;
    this.state = a.state;
    this.time = a.time + (this.clock - a.t);
    this.step = a.step;
    this.speed = a.speed;
    this.phase = lerp(a.phase, b.phase, k);
  }

  update(dt) {
    const { duration, actions } = this.recording;
    if (this.leaving > 0) {
      this.leaving += dt;
      this.done = this.leaving > 0.6;
    } else {
      this.clock = Math.min(this.clock + dt, duration);
      this.#pose();
      while (this.nextAction < actions.length && actions[this.nextAction].t <= this.clock) {
        this.game.perform(this, actions[this.nextAction]);
        this.nextAction += 1;
      }
      if (this.clock >= duration) {
        this.leaving = 1e-6;
        this.onDone?.();
        this.game.emit('echoEnd', { pos: this.pos });
      }
    }
    const fade = this.leaving > 0 ? 1 - this.leaving / 0.6 : Math.min(1, this.clock / 0.35);
    this.figure.setOpacity(fade);
    this.figure.update(dt, this);
  }

  dispose() {
    this.game.figures.give(this.figure);
  }
}

/** Stands in for a missing recording: a keeper walking up to a brazier and lighting it. */
export function walkUp(brazier, seconds = 6) {
  const reach = 2.2;
  const inland = brazier.z < -16 ? 9 : 7;
  const frames = [];
  for (let t = 0; t <= seconds; t += 0.05) {
    const walk = Math.min(1, t / 3.4);
    const walking = walk < 1;
    frames.push({
      t,
      x: brazier.x,
      z: brazier.z + reach + (1 - walk) * inland,
      yaw: Math.PI,
      state: walking ? 'free' : 'interact',
      time: walking ? t : t - 3.4,
      step: 0,
      speed: walking ? 2.4 : 0,
      phase: Math.min(t, 3.4) * 6,
      hp: 0,
    });
  }
  return { duration: frames.at(-1).t, frames, actions: [] };
}
