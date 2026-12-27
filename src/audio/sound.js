import { clamp } from '../core/math.js';
import { Engine } from './engine.js';
import { Music } from './music.js';

const LISTENS = [
  'perform', 'impact', 'spark', 'flareLit', 'heroHit', 'heroDown', 'heroRise', 'dodge', 'switch',
  'creatureSpawn', 'creatureDown', 'lunge', 'charge', 'clank', 'slam', 'armRise', 'armBroken', 'swell', 'spit',
  'undertow', 'brazierLit', 'braziersOut', 'lampLit', 'gunfire', 'gunHit', 'turnBack', 'echoEnd', 'echoArrive',
  'echoDenied', 'wave', 'objective', 'outcome',
];

/** Which music goes with which part of the night. */
const MOOD_OF = { pinned: 'beam', finale: 'quiet' };
/** Each brazier answers with the next note of the chord. */
const LAMP_NOTES = [293.66, 349.23, 440];

/** Everything the harbor sounds like. Silent until the first click, as browsers ask. */
export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.offs = [];
    this.wanted = 'quiet';
    this.last = {};
    this.ear = null;
    document.addEventListener('visibilitychange', () => {
      if (!this.engine) return;
      if (document.hidden) this.engine.context.suspend();
      else this.engine.context.resume();
    });
  }

  wake() {
    if (this.engine) {
      if (this.engine.context.state === 'suspended' && !document.hidden) this.engine.context.resume();
      return;
    }
    if (!window.AudioContext) return;
    this.use(new Engine());
  }

  use(engine) {
    this.engine = engine;
    this.score = new Music(engine);
    this.score.play(this.wanted);
    this.sea = engine.loop({ filter: { from: 520 } });
    this.wind = engine.loop({ filter: { type: 'bandpass', from: 420, q: 1.6 } });
    this.rain = engine.loop({ low: false, filter: { type: 'highpass', from: 2600 } });
    this.fire = engine.loop({ filter: { type: 'bandpass', from: 240, q: 0.7 } });
    this.buoy = 4;
    this.level();
  }

  /** Applies the volume settings. */
  level() {
    if (!this.engine) return;
    const { music, effects, out, musicRoom, effectsRoom, now } = this.engine;
    const { settings } = this;
    const move = (node, value) => node.gain.setTargetAtTime(value, now, 0.05);
    move(music, settings.music ** 1.5);
    move(musicRoom, settings.music ** 1.5);
    move(effects, settings.effects ** 1.5);
    move(effectsRoom, settings.effects ** 1.5);
    move(out, settings.muted ? 0 : 0.9);
  }

  mood(name) {
    this.wanted = name;
    this.score?.play(name);
  }

  /** Holds the harbor's breath while the game is paused. */
  rest(on) {
    if (!this.engine) return;
    this.engine.out.gain.setTargetAtTime(on || this.settings.muted ? 0 : 0.9, this.engine.now, 0.12);
  }

  listen(game) {
    for (const off of this.offs) off();
    this.game = game;
    this.lamps = 0;
    this.offs = LISTENS.map((type) =>
      game.on(type, (detail) => {
        if (this.engine) this[type](detail);
        else if (type === 'objective') this.objective(detail);
      }),
    );
  }

  /** Where a sound comes from: how far to one side, and how loud from here. */
  #place(pos, reach = 26) {
    if (!pos || !this.ear) return { pan: 0, near: 1 };
    const dx = pos.x - this.ear.x;
    const dz = pos.z - this.ear.z;
    const far = Math.hypot(dx, dz);
    const side = far > 0.5 ? (dx * -Math.cos(this.ear.yaw) + dz * Math.sin(this.ear.yaw)) / far : 0;
    return { pan: side * clamp(far / 5, 0, 0.75), near: 1 / (1 + (far / reach) ** 2 * 2.4) };
  }

  /** Keeps a crowd from firing the same sound many times at once. */
  #often(name, gap) {
    const { now } = this.engine;
    if (now - (this.last[name] ?? -1) < gap) return true;
    this.last[name] = now;
    return false;
  }

  #boom(pos, size, { wet = 0.4, reach = 34 } = {}) {
    const { pan, near } = this.#place(pos, reach);
    this.engine.tone({ freq: 96, to: 30, release: 0.5 + size * 0.5, gain: 0.5 * size * near, pan, wet });
    this.engine.hiss({ low: true, release: 0.4 + size * 0.5, gain: 0.55 * size * near, pan, wet, filter: { from: 900, to: 120 } });
  }

  #splash(pos, size) {
    const { pan, near } = this.#place(pos);
    this.engine.hiss({ attack: 0.02, release: 0.45 + size * 0.35, gain: 0.13 * size * near, pan, wet: 0.35, filter: { type: 'bandpass', from: 1900, to: 420, q: 0.6 } });
    this.engine.hiss({ low: true, attack: 0.02, release: 0.4 + size * 0.3, gain: 0.3 * size * near, pan, wet: 0.2, filter: { from: 600, to: 150 } });
  }

  #roar(length, gain, from, to, delay = 0) {
    const at = this.engine.now + delay;
    for (const [ratio, detune] of [[1, 0], [1.01, 14], [0.5, -9], [1.52, 6]]) {
      this.engine.tone({ freq: from * ratio, to: to * ratio, detune, type: 'sawtooth', at, attack: length * 0.22, hold: length * 0.25, release: length * 0.55, gain: gain * 0.26, wet: 0.7, wobble: { rate: 17 + ratio * 6, depth: from * 0.12 }, filter: { from: 260, to: 720, over: length * 0.4, q: 1.4 } });
    }
    this.engine.hiss({ low: true, at, attack: length * 0.25, hold: length * 0.2, release: length * 0.6, gain: gain * 0.8, wet: 0.6, filter: { from: 180, to: 520, over: length * 0.5 } });
  }

  // What the night announces -------------------------------------------------

  objective({ stage }) {
    this.mood(MOOD_OF[stage] ?? stage);
  }

  wave() {
    for (const [freq, delay] of [[110, 0], [146.83, 0.34]]) {
      for (const detune of [-8, 7]) {
        this.engine.tone({ freq, detune, type: 'sawtooth', at: this.engine.now + delay, attack: 0.09, hold: 0.5, release: 0.8, gain: 0.07, wet: 0.7, filter: { from: 260, to: 760, over: 0.3 } });
      }
    }
  }

  perform({ source, action, def }) {
    const { engine } = this;
    const { pan, near } = this.#place(source.pos);
    const level = near * (source.active || source.isEcho ? 1 : 0.5);
    if (action.kind === 'melee') {
      const heavy = def.id === 'oda';
      const last = action.step === 2;
      engine.hiss({ attack: 0.03, release: heavy ? 0.24 : 0.15, gain: 0.11 * level * (last ? 1.4 : 1), pan, filter: { type: 'bandpass', from: heavy ? 380 : 900, to: heavy ? 1100 : 2600, over: 0.12, q: 1.2 } });
    } else if (action.kind === 'bolt') {
      engine.tone({ freq: 640, to: 170, type: 'triangle', release: 0.13, gain: 0.15 * level, pan, wet: 0.15 });
      engine.hiss({ release: 0.09, gain: 0.1 * level, pan, wet: 0.1, filter: { type: 'bandpass', from: 2600, to: 900, q: 0.8 } });
    } else if (action.kind === 'toll') {
      engine.bell({ freq: 146.83, ring: 4.2, gain: 0.3 * level, pan, wet: 0.6 });
      this.#boom(source.pos, 0.5 * level);
    } else if (action.kind === 'flare') {
      engine.hiss({ attack: 0.05, release: 0.4, gain: 0.13 * level, pan, wet: 0.2, filter: { type: 'bandpass', from: 500, to: 1700, q: 0.9 } });
    } else if (action.kind === 'net') {
      for (let i = 0; i < 4; i += 1) engine.hiss({ at: engine.now + i * 0.045, release: 0.09, gain: 0.09 * level, pan, filter: { type: 'bandpass', from: 1500 + i * 420, q: 2 } });
    }
  }

  impact({ source, target, kind, dealt, at }) {
    if (kind === 'burn') {
      if (!this.#often('burn', 0.14)) this.engine.hiss({ release: 0.05, gain: 0.03, filter: { type: 'highpass', from: 2400 } });
      return;
    }
    const mine = source.active || source.isEcho;
    if (this.#often(mine ? 'blow' : 'other', mine ? 0.03 : 0.09)) return;
    const { pan, near } = this.#place(at);
    const level = near * (mine ? 1 : 0.4) * clamp(0.7 + dealt / 60, 0.7, 1.4);
    if (kind === 'bolt') {
      this.engine.hiss({ release: 0.07, gain: 0.14 * level, pan, filter: { type: 'bandpass', from: 1900, to: 700, q: 0.9 } });
      this.engine.tone({ freq: target.aloft ? 240 : 300, to: 90, release: 0.1, gain: 0.16 * level, pan });
      return;
    }
    this.engine.tone({ freq: 170, to: 52, release: 0.16, gain: 0.42 * level, pan });
    this.engine.hiss({ release: 0.08, gain: 0.24 * level, pan, filter: { from: 2400, to: 500 } });
    if (source.def.id === 'oda' && kind === 'melee') this.engine.bell({ freq: 392 + Math.random() * 14, ring: 0.7, gain: 0.05 * level, pan, wet: 0.3 });
  }

  spark({ pos }) {
    const { pan, near } = this.#place(pos);
    this.engine.hiss({ release: 0.04, gain: 0.05 * near, pan, filter: { type: 'highpass', from: 2000 } });
  }

  clank({ creature }) {
    if (this.#often('clank', 0.07)) return;
    const { pan, near } = this.#place(creature.pos);
    for (const freq of [1170, 1790, 2610, 3420]) this.engine.tone({ freq, type: 'triangle', release: 0.16, gain: 0.05 * near, pan, wet: 0.3 });
  }

  flareLit({ pos }) {
    const { pan, near } = this.#place(pos);
    this.engine.hiss({ low: true, attack: 0.02, release: 0.8, gain: 0.6 * near, pan, wet: 0.3, filter: { from: 1500, to: 240 } });
    this.engine.tone({ freq: 130, to: 44, release: 0.36, gain: 0.32 * near, pan });
  }

  heroHit({ hero }) {
    const { pan, near } = this.#place(hero.pos);
    const level = near * (hero.active ? 1 : 0.35);
    this.engine.tone({ freq: 120, to: 46, release: 0.2, gain: 0.5 * level, pan });
    this.engine.hiss({ release: 0.12, gain: 0.2 * level, pan, filter: { from: 1100, to: 260 } });
  }

  heroDown() {
    this.engine.tone({ freq: 220, to: 73, type: 'sawtooth', attack: 0.02, release: 0.9, gain: 0.13, wet: 0.5, filter: { from: 900, to: 200 } });
    this.engine.bell({ freq: 98, ring: 2.4, gain: 0.14, wet: 0.6 });
  }

  heroRise() {
    [293.66, 440, 587.33].forEach((freq, i) => this.engine.tone({ freq, type: 'triangle', at: this.engine.now + i * 0.08, release: 0.6, gain: 0.09, wet: 0.5 }));
  }

  dodge({ hero }) {
    const { pan, near } = this.#place(hero.pos);
    this.engine.hiss({ attack: 0.05, release: 0.26, gain: 0.1 * near * (hero.active ? 1 : 0.5), pan, filter: { type: 'bandpass', from: 420, to: 900, q: 0.8 } });
  }

  switch() {
    [440, 659.25].forEach((freq, i) => this.engine.tone({ freq, type: 'triangle', at: this.engine.now + i * 0.06, release: 0.28, gain: 0.08, wet: 0.3 }));
  }

  creatureSpawn({ creature }) {
    this.#splash(creature.from, 0.6 + creature.radius * 0.5);
  }

  lunge({ creature }) {
    if (this.#often('lunge', 0.1)) return;
    const { pan, near } = this.#place(creature.pos);
    this.engine.tone({ freq: 210, to: 330, type: 'sawtooth', attack: 0.03, release: 0.18, gain: 0.1 * near, pan, wet: 0.2, wobble: { rate: 38, depth: 50 }, filter: { type: 'bandpass', from: 700, to: 1300, q: 2 } });
  }

  creatureDown({ creature }) {
    const { pan, near } = this.#place(creature.pos);
    const size = creature.radius / 0.5;
    this.engine.tone({ freq: 330 / size, to: 62 / size, type: 'sawtooth', attack: 0.01, release: 0.4 + size * 0.12, gain: 0.13 * near, pan, wet: 0.3, wobble: { rate: 24, depth: 70 / size }, filter: { from: 1300, to: 260 } });
    this.#splash(creature.pos, 0.5 * size);
  }

  charge({ creature }) {
    const { pan, near } = this.#place(creature.pos);
    this.engine.tone({ freq: 92, to: 132, type: 'sawtooth', attack: 0.06, hold: 0.2, release: 0.5, gain: 0.22 * near, pan, wet: 0.3, wobble: { rate: 26, depth: 18 }, filter: { from: 380, to: 900 } });
  }

  slam({ hazard, kind }) {
    const pos = hazard.core(this.game.active.pos);
    if (kind === 'brine') {
      this.#splash(pos, 0.9);
      return;
    }
    this.#boom(pos, kind === 'arm' ? 1.1 : 0.7);
    if (kind === 'arm') this.#splash(pos, 1.4);
  }

  armRise({ pos }) {
    this.#splash(pos, 2);
    const { pan, near } = this.#place(pos, 40);
    this.engine.tone({ freq: 64, to: 98, type: 'sawtooth', attack: 0.2, release: 0.9, gain: 0.17 * near, pan, wet: 0.5, wobble: { rate: 9, depth: 7 }, filter: { from: 240, to: 520 } });
  }

  armBroken({ pos }) {
    const { pan, near } = this.#place(pos, 40);
    this.engine.tone({ freq: 760, to: 170, type: 'sawtooth', attack: 0.02, release: 0.9, gain: 0.13 * near, pan, wet: 0.6, wobble: { rate: 21, depth: 90 }, filter: { type: 'bandpass', from: 1500, to: 480, q: 1.2 } });
    this.#splash(pos, 1.8);
    this.#boom(pos, 0.7);
  }

  swell() {
    this.engine.hiss({ low: true, attack: 1.7, hold: 1.8, release: 2.2, gain: 0.95, wet: 0.3, filter: { from: 140, to: 900, over: 3.4 } });
    this.engine.hiss({ attack: 1.9, hold: 1.4, release: 1.9, gain: 0.07, wet: 0.3, filter: { type: 'bandpass', from: 700, to: 1700, over: 3.4, q: 0.5 } });
  }

  spit({ pos }) {
    const { pan } = this.#place(pos);
    this.engine.tone({ freq: 88, to: 210, type: 'sawtooth', attack: 0.05, release: 0.5, gain: 0.2, pan, wet: 0.5, wobble: { rate: 31, depth: 30 }, filter: { from: 420, to: 1100 } });
    this.#splash({ x: pos.x, z: pos.z + 20 }, 1.2);
  }

  undertow({ phase }) {
    if (phase === 'waking') {
      this.mood('hush');
      this.#roar(3.8, 0.5, 34, 52);
      this.#roar(2.1, 1, 62, 41, 3.5);
      this.#boom(null, 0.9);
    } else if (phase === 'second') this.#roar(2, 0.9, 58, 40);
    else if (phase === 'dark') this.#roar(2.6, 0.8, 74, 33);
    else if (phase === 'dying') {
      this.#roar(4.6, 1.05, 82, 27, 0.2);
      for (let i = 1; i < 6; i += 1) this.game.after(i * 0.7, () => this.#boom(null, 0.8, { wet: 0.6 }));
    }
  }

  brazierLit({ brazier }) {
    const { pan, near } = this.#place(brazier, 60);
    this.engine.hiss({ low: true, attack: 0.05, release: 1.1, gain: 0.8 * near, pan, wet: 0.3, filter: { from: 260, to: 1300, over: 0.25 } });
    this.engine.tone({ freq: 62, to: 104, attack: 0.04, release: 0.4, gain: 0.3 * near, pan });
    this.engine.bell({ freq: LAMP_NOTES[this.lamps % 3], ring: 3.4, gain: 0.17, pan, wet: 0.7, bright: 0.7 });
    this.lamps += 1;
  }

  braziersOut() {
    this.lamps = 0;
    this.engine.hiss({ attack: 1.3, release: 0.16, gain: 0.26, wet: 0.5, filter: { type: 'bandpass', from: 300, to: 2600, over: 1.4, q: 0.9 } });
    this.engine.tone({ freq: 440, to: 55, type: 'triangle', attack: 0.05, release: 1.9, gain: 0.15, wet: 0.6 });
    this.game.after(1.5, () => this.#boom(null, 1));
  }

  lampLit() {
    [146.83, 220, 293.66, 369.99, 440, 587.33].forEach((freq, i) => {
      this.engine.tone({ freq, type: 'sawtooth', at: this.engine.now + i * 0.05, attack: 0.7, hold: 0.8, release: 2, gain: 0.045, pan: (i - 2.5) * 0.25, wet: 0.7, filter: { from: 400, to: 2600, over: 1.4 } });
    });
    this.engine.bell({ freq: 293.66, ring: 5, gain: 0.2, wet: 0.7 });
  }

  gunfire({ pos }) {
    this.#boom(pos, 1.6, { wet: 0.8, reach: 60 });
    this.engine.hiss({ release: 0.3, gain: 0.5, wet: 0.7, filter: { from: 6000, to: 500 } });
    this.engine.hiss({ at: this.engine.now + 0.08, attack: 0.2, release: 1, gain: 0.08, wet: 0.4, filter: { type: 'bandpass', from: 2400, to: 700, q: 2 } });
  }

  gunHit() {
    this.#boom(null, 1.8, { wet: 1 });
    this.engine.hiss({ release: 1.4, gain: 0.4, wet: 0.8, filter: { from: 5000, to: 260 } });
    this.engine.bell({ freq: 73.42, ring: 6, gain: 0.3, wet: 0.8 });
  }

  /** The watch runs backwards: ticks that hurry, a breath drawn in, and a bell the wrong way round. */
  turnBack() {
    const { engine } = this;
    for (let i = 0; i < 8; i += 1) {
      const at = engine.now + 0.62 * (1 - (1 - i / 8) ** 1.7);
      engine.tone({ freq: 2100 + i * 130, type: 'triangle', at, attack: 0.001, release: 0.035, gain: 0.09, wet: 0.3 });
    }
    engine.hiss({ attack: 0.55, release: 0.12, gain: 0.16, wet: 0.5, filter: { type: 'bandpass', from: 500, to: 3200, over: 0.6, q: 1.2 } });
    for (const freq of [220, 293.66, 440, 698.46]) engine.tone({ freq: freq * 0.5, to: freq, attack: 0.6, release: 0.5, gain: 0.06, wet: 0.7 });
    engine.bell({ freq: 440, at: engine.now + 0.66, ring: 2, gain: 0.12, wet: 0.7, bright: 0.6 });
  }

  echoDenied() {
    if (this.#often('denied', 0.15)) return;
    for (const delay of [0, 0.09]) this.engine.tone({ freq: 340, to: 250, type: 'triangle', at: this.engine.now + delay, release: 0.05, gain: 0.1 });
  }

  echoEnd({ pos }) {
    const { pan, near } = this.#place(pos);
    this.engine.bell({ freq: 880, ring: 1.4, gain: 0.05 * near, pan, wet: 0.7, bright: 0.4 });
  }

  echoArrive({ pos }) {
    const { pan } = this.#place(pos);
    [440, 554.37, 659.25].forEach((freq, i) => this.engine.bell({ freq, at: this.engine.now + i * 0.09, ring: 2.6, gain: 0.07, pan, wet: 0.8, bright: 0.4 }));
  }

  outcome({ outcome }) {
    if (outcome === 'won') this.game.after(1.4, () => this.mood('won'));
    else {
      this.mood('lost');
      [220, 174.61, 146.83].forEach((freq, i) => this.engine.bell({ freq, at: this.engine.now + i * 0.5, ring: 3, gain: 0.13, wet: 0.7, bright: 0.5 }));
    }
  }

  // Every frame --------------------------------------------------------------

  update(dt, game, rig) {
    const { position } = rig.camera;
    this.ear = { x: position.x, z: position.z, yaw: rig.yaw };
    if (!this.engine) return;
    const { now } = this.engine;
    const { undertow, active } = game;
    const slide = (param, value, pace = 0.4) => param.setTargetAtTime(value, now, pace);
    const surge = 0.5 + 0.5 * Math.sin(now * 0.52) * Math.sin(now * 0.19 + 1);
    const stormy = undertow.visible;
    const dry = game.director.stage === 'hush' && undertow.phase === 'asleep';
    slide(this.sea.level, dry ? 0.02 : 0.2 + surge * 0.16 + (stormy ? 0.14 : 0));
    slide(this.sea.tone, 380 + surge * 320);
    slide(this.wind.level, 0.1 + 0.07 * Math.sin(now * 0.31) + (stormy ? 0.16 : 0));
    slide(this.wind.tone, 360 + 130 * Math.sin(now * 0.23));
    slide(this.rain.level, stormy ? 0.028 : 0, 1.4);

    let warmth = 0;
    for (const { x, z, glow } of game.braziers) warmth = Math.max(warmth, glow / (1 + ((x - active.pos.x) ** 2 + (z - active.pos.z) ** 2) / 22));
    slide(this.fire.level, warmth * 0.34);
    if (Math.random() < dt * 9 * warmth) this.engine.hiss({ release: 0.02 + Math.random() * 0.03, gain: 0.07 * warmth, filter: { type: 'bandpass', from: 1200 + Math.random() * 2600, q: 3 } });

    this.buoy -= dt;
    if (this.buoy <= 0 && !stormy) {
      this.buoy = 7 + Math.random() * 9;
      const { pan, near } = this.#place({ x: Math.random() < 0.5 ? -15 : 17, z: -33 }, 60);
      this.engine.bell({ freq: 523.25 + Math.random() * 8, ring: 1.6, gain: 0.035 * near, pan, wet: 0.8, bright: 0.6 });
    }

    const close = game.creatures.filter((creature) => creature.alive).length;
    this.score.boost = game.director.stage === 'lamps' ? clamp(close / 3, 0, 1) : 0;
    this.score.update();
  }
}
