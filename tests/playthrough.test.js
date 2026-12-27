import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP, night } from './night.js';
import { Pilot } from './pilot.js';

const LONGEST = 15 * 60;
const IN_ORDER = ['lamps', 'hold', 'hush', 'undertow', 'dark', 'beam', 'pinned'];

function play({ care = 1, ...options }) {
  const game = night(options);
  const stages = [];
  game.on('objective', ({ stage }) => stages.push(stage));
  game.begin();
  const pilot = new Pilot(game, { care, seed: options.seed });
  for (let t = 0; t < LONGEST && !game.outcome; t += STEP) {
    game.update(STEP, pilot.intent(STEP));
    for (const { pos, hp } of [...game.heroes, ...game.creatures]) {
      assert.ok(Number.isFinite(pos.x + pos.y + pos.z + hp), 'positions and health stay finite');
    }
  }
  return { game, stages };
}

const seeds = (count) => Array.from({ length: count }, (_, i) => i + 1);

test('a clumsy player still reaches the morning on a calm sea', () => {
  for (const seed of seeds(5)) {
    const { game, stages } = play({ seed, difficulty: 'calm', care: 0.3 });
    assert.equal(game.outcome, 'won', `seed ${seed}`);
    assert.deepEqual(stages, IN_ORDER, `seed ${seed}`);
  }
});

test('a rough sea can be won, and every night on it comes to an end', () => {
  const outcomes = seeds(6).map((seed) => play({ seed, difficulty: 'rough' }).game.outcome);
  assert.ok(outcomes.every(Boolean), `outcomes: ${outcomes}`);
  assert.ok(outcomes.filter((outcome) => outcome === 'won').length >= 4, `outcomes: ${outcomes}`);
});

test('a night can be finished from each light the keepers fall back to', () => {
  const kept = new Map();
  const game = night({ seed: 3 });
  game.begin();
  const pilot = new Pilot(game);
  for (let t = 0; t < LONGEST && !game.outcome; t += STEP) {
    game.update(STEP, pilot.intent(STEP));
    if (game.checkpoint) kept.set(game.checkpoint.stage, game.checkpoint);
  }
  for (const stage of ['hold', 'hush']) {
    const checkpoint = kept.get(stage);
    assert.equal(checkpoint.stage, stage);
    const again = play({ seed: 8, checkpoint });
    assert.equal(again.game.outcome, 'won', `from ${stage}`);
    assert.equal(again.stages[0], stage);
    assert.ok(again.game.elapsed > checkpoint.elapsed, 'the clock carries on');
  }
});
