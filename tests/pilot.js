import { createRandom, flatDistance, heading } from '../src/core/math.js';
import { Companion } from '../src/game/companion.js';
import { idle } from '../src/game/intent.js';

/**
 * Plays the game the way a person would, so tests can finish a whole night. Care runs from 0 to 1:
 * how often danger is noticed, and how much of the time is spent attacking.
 */
export class Pilot {
  constructor(game, { care = 1, seed = 1 } = {}) {
    this.game = game;
    this.care = care;
    this.random = createRandom(seed);
    this.noticed = new Map();
    this.lapse = 0;
    this.minds = new Map(game.heroes.map((hero, i) => [hero, new Companion(hero, i)]));
    this.swap = 0;
  }

  intent(dt) {
    const { game } = this;
    const hero = game.active;
    const danger = game.dangerAt(hero.pos, hero.radius + 0.35);
    let intent = this.minds.get(hero).intent(dt);
    if (this.care < 1) this.#fumble(dt, intent, danger);
    if (!danger || danger.timeLeft(hero.pos) > 0.9) intent = this.#errand(hero) ?? intent;

    const hurt = hero.hp / hero.maxHp;
    intent.echo = game.echoCharge >= 1 && hero.recorder.length > 5 && (hurt < 0.6 || game.creatures.length > 3 || game.undertow.vulnerable);
    this.swap -= dt;
    if (hurt < 0.35 && this.swap <= 0) {
      const best = game.heroes.filter((other) => other.standing).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
      if (best && best !== hero) {
        intent.switchTo = game.heroes.indexOf(best);
        this.swap = 4;
      }
    }
    return intent;
  }

  /** Misses some warnings and stops to think now and then, as people do. */
  #fumble(dt, intent, danger) {
    if (danger) {
      if (!this.noticed.has(danger)) this.noticed.set(danger, this.random.chance(this.care));
      if (!this.noticed.get(danger)) Object.assign(intent, { dodge: false, move: { x: 0, z: 0 } });
    }
    this.lapse -= dt;
    if (this.lapse < -1) this.lapse = this.random.chance(this.care) ? 0 : 0.9;
    if (this.lapse > 0) Object.assign(intent, { attack: false, ability: false });
  }

  /** Walks to the nearest thing that needs doing and does it, unless something is biting. */
  #errand(hero) {
    const { game } = this;
    const jobs = game.marks().filter(({ kind }) => kind !== 'creature');
    const [mark] = jobs.sort((a, b) => flatDistance(a, hero.pos) - flatDistance(b, hero.pos));
    if (!mark) return null;
    const close = game.creatures.filter((creature) => creature.alive && flatDistance(creature.pos, hero.pos) < 4.5);
    if (close.length > (mark.kind === 'gun' ? 2 : 0)) return null;
    const intent = idle();
    if (game.interaction) {
      intent.interact = true;
      return intent;
    }
    const way = game.ground.steer(hero.pos, game.ground.route(hero.pos, mark), hero.radius);
    intent.move = way;
    intent.aimYaw = heading(way.x, way.z);
    return intent;
  }
}
