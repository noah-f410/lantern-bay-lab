import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/im-fell-double-pica-sc/latin-400.css';
import './style.css';
import { Figures } from './actors/figures.js';
import { Sound } from './audio/sound.js';
import { Game } from './game/game.js';
import { idle } from './game/intent.js';
import { INTRO } from './game/story.js';
import { Input } from './input.js';
import { Settings } from './settings.js';
import { h } from './ui/dom.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { Assets } from './view/assets.js';
import { Materials } from './view/materials.js';
import { Stage } from './view/stage.js';

/** The rules move in steps no longer than this, however slow the picture gets. */
const STEP = 1 / 45;
/** Time nearly stops for a heartbeat when a heavy blow lands. */
const HELD = 0.06;

/** Where the keepers stand for the title, and again when morning comes. */
const EVENING = [
  { x: -0.15, z: -1.4, yaw: Math.PI - 0.1 },
  { x: -1.7, z: -2.2, yaw: Math.PI + 0.12 },
  { x: 1.35, z: -2.1, yaw: Math.PI - 0.22 },
];
const MORNING = [
  { x: 0.1, z: -11.6, yaw: Math.PI + 0.1 },
  { x: -1.35, z: -11.1, yaw: Math.PI - 0.15 },
  { x: 1.5, z: -11.2, yaw: Math.PI + 0.3 },
];

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

class App {
  constructor() {
    this.settings = new Settings();
    const ui = document.getElementById('ui');
    this.canvas = document.getElementById('view');
    this.hud = new Hud(ui);
    this.toast = h('p', { class: 'toast', role: 'status' });
    this.screens = new Screens(ui, this.settings, {
      start: () => this.#play(),
      retry: () => this.#play(this.game.checkpoint),
      resume: () => this.#resume(),
      leave: () => this.#title(),
      changed: (name) => this.#apply(name),
    });
    ui.append(this.toast);
    this.sound = new Sound(this.settings);
    this.input = new Input(this.canvas, this.settings);
    this.input.onPause = () => this.#pause();
    this.input.onMute = () => this.#mute();
    this.state = 'loading';
    // Goes up whenever the scene changes, so a wait that began earlier knows to stop.
    this.turn = 0;
    this.veil = { now: 1, goal: 1, pace: 1 };
    this.last = 0;
  }

  async load() {
    const progress = this.screens.loading();
    try {
      const assets = new Assets();
      await assets.load((share) => progress(share * 0.9));
      const materials = new Materials(assets);
      this.figures = new Figures(materials);
      this.stage = new Stage(this.canvas, assets, materials);
      this.stage.screen.setQuality(this.settings.quality);
      this.stage.rig.shake = this.settings.shake;
      this.#resize();
      this.#newNight();
      this.#pose(EVENING);
      await this.stage.warm(this.game);
      progress(1);
    } catch (error) {
      console.error(error);
      const supported = document.createElement('canvas').getContext('webgl2');
      this.screens.failed(supported ? 'Some of the harbor did not load. Check your connection and try again.' : 'This browser cannot draw the harbor. It needs WebGL 2.');
      return;
    }
    window.addEventListener('resize', () => this.#resize());
    document.addEventListener('visibilitychange', () => document.hidden && this.#pause());
    window.addEventListener('pointerdown', () => this.sound.wake());
    window.addEventListener('keydown', () => this.sound.wake());
    this.#title();
    requestAnimationFrame(this.#frame);
  }

  #resize() {
    this.stage.resize(window.innerWidth, window.innerHeight);
  }

  #newNight(checkpoint = null) {
    this.game?.dispose();
    const { difficulty, infiniteHealth } = this.settings;
    this.game = new Game({ figures: this.figures, difficulty, seed: Math.floor(Math.random() * 1e9), checkpoint, infiniteHealth });
    this.stage.show(this.game);
    this.hud.listen(this.game);
    this.sound.listen(this.game);
    const { rig } = this.stage;
    this.game.on('gunfire', () => {
      rig.film('finale');
      this.hud.show(false);
    });
    this.game.on('undertow', ({ phase, boss }) => {
      if (phase === 'waking') rig.watch(boss.eye.aimPoint(), 5.2);
    });
    this.game.on('outcome', ({ outcome }) => this.#ended(outcome));
  }

  #pose(spots) {
    this.game.heroes.forEach((hero, i) => {
      hero.pos.set(spots[i].x, 0, spots[i].z);
      hero.yaw = spots[i].yaw;
      hero.figure.update(0, hero, true);
    });
  }

  #fade(goal, seconds) {
    this.veil.goal = goal;
    this.veil.pace = 1 / seconds;
  }

  #title() {
    this.turn += 1;
    this.input.stop();
    this.hud.show(false);
    this.#newNight();
    this.#pose(EVENING);
    this.stage.rig.film('title');
    this.sound.mood('title');
    this.state = 'title';
    this.veil.now = 1;
    this.#fade(0, 1.4);
    this.screens.title();
  }

  /** Starts a night, or goes back to the last light. Must be called from a click to hide the pointer. */
  async #play(checkpoint = null) {
    this.turn += 1;
    const { turn } = this;
    this.input.lock();
    this.sound.wake();
    this.screens.close();
    this.state = 'between';
    this.hud.show(false);
    this.sound.mood('quiet');
    this.#fade(1, 0.5);
    await wait(0.6);
    if (turn !== this.turn) return;
    if (!checkpoint) await this.screens.tell(INTRO);
    if (turn !== this.turn) return;
    this.#newNight(checkpoint);
    this.stage.rig.settle(this.game.active);
    this.state = 'playing';
    this.input.start();
    this.hud.show(true);
    this.#fade(0, 1);
    this.game.begin();
  }

  #pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.stop();
    this.sound.rest(true);
    this.screens.pause();
  }

  #resume() {
    this.screens.close();
    this.sound.rest(false);
    this.state = 'playing';
    this.input.start();
    this.input.lock();
  }

  async #ended(outcome) {
    const { turn, game } = this;
    this.state = 'ended';
    this.input.stop();
    const { stats, elapsed: seconds } = game;
    if (outcome === 'lost') {
      await wait(1.4);
      if (turn !== this.turn) return;
      this.hud.show(false);
      this.screens.lost({ canRetry: Boolean(game.checkpoint), seconds });
      return;
    }
    this.hud.show(false);
    const { difficulty } = this.settings;
    // A night that could not be lost sets no record.
    const quickest = !stats.infiniteHealth && this.settings.finished(difficulty, seconds);
    await wait(0.8);
    this.#fade(1, 1.6);
    await wait(1.8);
    if (turn !== this.turn) return;
    this.#pose(MORNING);
    this.stage.setWeather('dawn');
    this.stage.rig.film('victory');
    this.#fade(0, 2.6);
    await wait(4.2);
    if (turn !== this.turn) return;
    this.screens.won({ seconds, stats, quickest, difficulty });
  }

  #mute() {
    this.settings.set('muted', !this.settings.muted);
    this.sound.level();
    this.toast.textContent = this.settings.muted ? 'Sound off' : 'Sound on';
    this.toast.classList.add('on');
    clearTimeout(this.toasting);
    this.toasting = setTimeout(() => this.toast.classList.remove('on'), 1400);
  }

  #apply(name) {
    if (name === 'quality') this.stage.screen.setQuality(this.settings.quality);
    else if (name === 'shake') this.stage.rig.shake = this.settings.shake;
    else if (name === 'infiniteHealth') this.game.setInfiniteHealth(this.settings.infiniteHealth);
    else this.sound.level();
  }

  #advance(dt) {
    const { stage, game, input } = this;
    const { effects } = stage;
    const pace = effects.still > 0 ? HELD : 1;
    effects.still = Math.max(0, effects.still - dt);
    const intent = input.read(stage.rig, game);
    const steps = Math.max(1, Math.ceil((dt * pace) / STEP));
    for (let i = 0; i < steps; i += 1) {
      game.update((dt * pace) / steps, intent);
      // A press counts once, but a held key keeps counting.
      Object.assign(intent, { ability: false, dodge: false, echo: false, switchTo: -1 });
    }
    this.hud.update(dt, game, stage.rig);
  }

  #frame = (now) => {
    requestAnimationFrame(this.#frame);
    const passed = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    const dt = Math.min(0.1, passed);
    const { veil, stage, game } = this;
    if (this.state !== 'paused') {
      if (this.state === 'playing' || this.state === 'ended') this.#advance(dt);
      else {
        for (const hero of game.heroes) hero.figure.update(dt, hero);
        game.undertow.figure.update(dt, game.undertow);
      }
      stage.update(dt, game);
      this.sound.update(dt, game, stage.rig);
    }
    const left = veil.goal - veil.now;
    veil.now += Math.sign(left) * Math.min(Math.abs(left), veil.pace * dt);
    stage.screen.veil = veil.now;
    stage.draw(passed);
  };
}

const app = new App();
app.load();
if (import.meta.env.DEV) Object.assign(window, { app, idle });
