import { Figures } from '../src/actors/figures.js';
import { Game } from '../src/game/game.js';
import { idle } from '../src/game/intent.js';
import { Materials } from '../src/view/materials.js';

export const STEP = 1 / 60;

/** A night with nothing drawn, ready to be stepped by hand. */
export function night({ difficulty = 'calm', seed = 1, checkpoint = null } = {}) {
  return new Game({ figures: new Figures(new Materials()), difficulty, seed, checkpoint });
}

/** Runs the rules for a while. The intent can be fixed, or worked out afresh each step. */
export function run(game, seconds, intent = idle) {
  for (let t = 0; t < seconds; t += STEP) game.update(STEP, intent());
}
