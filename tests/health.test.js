import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP, night } from './night.js';
import { Pilot } from './pilot.js';

const BLOW = { damage: 999, from: { x: 0, z: 0 }, push: 2 };

/** Hits every keeper as hard as anything can, whatever they were doing. */
function strikeAll(game) {
  return game.heroes.map((hero) => {
    hero.safe = 0;
    return hero.takeHit(BLOW);
  });
}

test('with infinite health, hits land and push but cost nothing', () => {
  const game = night({ difficulty: 'rough', infiniteHealth: true });
  let felt = 0;
  game.on('heroHit', () => (felt += 1));
  const before = game.heroes.map(({ pos }) => pos.clone());
  assert.ok(strikeAll(game).every((amount) => amount > 0));
  for (let t = 0; t < 0.3; t += STEP) game.update(STEP);
  assert.equal(felt, 3);
  game.heroes.forEach((hero, i) => {
    assert.equal(hero.hp, hero.maxHp);
    assert.ok(hero.standing && hero.pos.distanceTo(before[i]) > 0.3);
  });
});

test('infinite health can be turned on and off in the middle of a night', () => {
  const game = night();
  const [first, second] = game.heroes;
  first.takeHit(BLOW);
  second.hp = 5;
  assert.ok(!first.standing);
  game.setInfiniteHealth(true);
  for (const hero of game.heroes) assert.ok(hero.standing && hero.hp === hero.maxHp);
  assert.equal(game.outcome, null);
  game.setInfiniteHealth(false);
  strikeAll(game);
  assert.equal(game.outcome, 'lost');
  assert.equal(game.stats.infiniteHealth, true, 'the night remembers that it was used');
});

test('a clumsy player with infinite health wins on a rough sea and never falls', () => {
  const game = night({ difficulty: 'rough', seed: 2, infiniteHealth: true });
  game.begin();
  const pilot = new Pilot(game, { care: 0.2, seed: 2 });
  for (let t = 0; t < 900 && !game.outcome; t += STEP) game.update(STEP, pilot.intent(STEP));
  assert.equal(game.outcome, 'won');
  assert.equal(game.stats.falls, 0);
});
