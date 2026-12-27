import { KEEPERS } from '../config.js';
import { Echo, walkUp } from './echo.js';
import { LINES, OBJECTIVES } from './story.js';

const crowd = (counts) => Object.entries(counts).flatMap(([kind, count]) => Array(count).fill(kind));

const WAVES = [
  crowd({ murkling: 8 }),
  crowd({ murkling: 6, brinespit: 3 }),
  crowd({ wrackback: 1, murkling: 7, brinespit: 3 }),
  crowd({ murkling: 8, wrackback: 2, brinespit: 4 }),
];

/** Early arrivals, while each lamp is being lit. */
const STRAYS = [['murkling'], ['murkling', 'murkling', 'brinespit'], ['murkling', 'brinespit', 'murkling']];
const STRAY_LIMIT = [4, 5, 6];

/** A wave with this few left is nearly over, so they get pointed out. */
const LAST_FEW = 3;

/** Moves the night along: lamps, siege, silence, the Undertow, and the way out. */
export class Director {
  constructor(game) {
    this.game = game;
    this.stage = null;
    this.clock = 0;
    this.pending = [];
    this.pause = 0;
    this.wave = 0;
  }

  /** Braziers can only be lit by hand while that is the job, or while they have been drained. */
  get lightable() {
    return this.stage === 'lamps' || this.stage === 'dark';
  }

  /** The last creatures of a wave. The night waits for them, so nobody should have to search. */
  get stragglers() {
    if (this.stage !== 'hold' || this.wave === 0 || this.pending.length) return [];
    const left = this.game.creatures.filter((creature) => creature.alive);
    return left.length <= LAST_FEW ? left : [];
  }

  say(key) {
    let wait = 0;
    for (const [who, text] of LINES[key]) {
      this.game.after(wait, () => this.game.emit('say', { who, text }));
      wait += 3.4;
    }
  }

  enter(stage) {
    const { game } = this;
    this.stage = stage;
    this.clock = 0;
    this.pending = [];
    game.emit('objective', { text: OBJECTIVES[stage], stage });
    if (stage === 'lamps') {
      this.pause = 5;
      game.after(1, () => this.say('start'));
    } else if (stage === 'hold') {
      game.save('hold');
      this.wave = 0;
      this.pause = 3.5;
    } else if (stage === 'hush') {
      game.save('hush');
      for (const hero of game.heroes) {
        if (!hero.standing) hero.rise(1);
        hero.mend(hero.maxHp);
      }
      game.after(1.4, () => this.say('hush'));
      game.after(7, () => game.undertow.wake());
      game.after(10.6, () => game.emit('banner', { title: 'The Undertow', detail: 'It drank the tide, and wore the ship that came looking' }));
    } else if (stage === 'undertow') {
      game.after(0.6, () => this.say('first'));
    } else if (stage === 'dark') {
      this.#darken();
    } else if (stage === 'beam') {
      game.lamp.lit = true;
      game.emit('lampLit', {});
      this.say('beam');
    } else if (stage === 'pinned') {
      this.pause = 4;
      game.gun.ready = true;
      game.undertow.pin();
      this.say('gun');
    }
  }

  brazierLit() {
    const { game } = this;
    const lit = game.braziers.filter((brazier) => brazier.lit).length;
    if (this.stage === 'lamps') {
      this.say(`lamp${lit}`);
      this.pause = Math.min(this.pause, 1.2);
      if (lit === 3) this.enter('hold');
    } else if (this.stage === 'dark' && lit === 3) {
      this.enter('beam');
    }
  }

  undertowChanged(phase) {
    if (phase === 'first') this.enter('undertow');
    else if (phase === 'second') this.say('second');
    else if (phase === 'dark') this.enter('dark');
    else if (phase === 'gone') this.game.finish('won');
  }

  #darken() {
    const { game } = this;
    for (const brazier of game.braziers) {
      brazier.lit = false;
      brazier.progress = 0;
    }
    this.pause = 5;
    game.emit('braziersOut', {});
    this.say('dark');
    game.after(3.2, () => this.say('echoes'));
    // The keepers who lit these lamps at the start of the night come back and do it again.
    game.braziers.forEach((brazier, i) => {
      const kept = game.keepsakes[i];
      const def = kept?.def ?? KEEPERS[i];
      const recording = kept?.recording ?? walkUp(brazier);
      game.after(2.8 + i * 2.4, () => {
        const echo = new Echo(game, def, recording, {
          onDone: () => {
            if (!brazier.lit && this.stage === 'dark') game.lightBrazier(brazier);
          },
        });
        game.echoes.push(echo);
        game.emit('echoArrive', { pos: echo.pos, def });
      });
    });
  }

  #release(dt) {
    if (!this.pending.length) return;
    this.pause -= dt;
    if (this.pause > 0) return;
    this.pause = 0.55;
    this.game.spawn(this.pending.shift());
  }

  #stray(dt, limit, kinds) {
    if (this.game.creatures.length >= limit) return;
    this.pause -= dt;
    if (this.pause > 0) return;
    this.pause = this.game.random.range(2, 3.4);
    this.game.spawn(this.game.random.pick(kinds));
  }

  update(dt) {
    const { game } = this;
    this.clock += dt;
    if (game.outcome) return;
    if (this.stage === 'lamps') {
      const lit = game.braziers.filter((brazier) => brazier.lit).length;
      this.#stray(dt, STRAY_LIMIT[lit] ?? 0, STRAYS[lit] ?? STRAYS[0]);
    } else if (this.stage === 'hold') {
      this.#hold(dt);
    } else if (this.stage === 'dark') {
      this.#stray(dt, 3, STRAYS[0]);
    } else if (this.stage === 'beam' && this.clock > 3.2) {
      this.enter('pinned');
    } else if (this.stage === 'pinned') {
      this.#stray(dt, 3, STRAYS[0]);
    }
  }

  #hold(dt) {
    const { game } = this;
    this.#release(dt);
    if (this.pending.length) return;
    const resting = game.creatures.length === 0;
    if (this.wave < WAVES.length) {
      const crowded = game.creatures.length > 1 && this.wave > 0;
      if (crowded) return;
      this.pause -= dt;
      if (this.pause > 0) return;
      this.pending = [...WAVES[this.wave]];
      this.wave += 1;
      this.pause = 0;
      this.say(`wave${this.wave}`);
      game.emit('wave', { number: this.wave, of: WAVES.length });
    } else if (resting) {
      this.enter('hush');
    }
  }
}
