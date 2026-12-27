import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ECHO, KEEPERS } from '../src/config.js';
import { flatDistance } from '../src/core/math.js';
import { Echo, Recorder, walkUp } from '../src/game/echo.js';
import { idle } from '../src/game/intent.js';
import { STEP, night, run } from './night.js';

/** Walks along the quay, swinging now and then. */
function stroll(game) {
  let clock = 0;
  return () => {
    clock += STEP;
    return { ...idle(), move: { x: clock < 2 ? 1 : 0, z: 0 }, attack: clock > 2, aimYaw: Math.PI / 2 };
  };
}

test('the recorder keeps only the last few seconds', () => {
  const recorder = new Recorder(3);
  for (let i = 0; i < 600; i += 1) {
    recorder.frame(STEP, { x: i });
    if (i % 60 === 0) recorder.action({ i });
  }
  assert.ok(recorder.length >= 3 && recorder.length < 3 + STEP * 3, `kept ${recorder.length}`);
  const { duration, frames, actions } = recorder.take();
  assert.ok(Math.abs(duration - 3) < STEP * 2);
  assert.ok(frames[0].t < STEP * 2 && frames.at(-1).x === 599);
  assert.ok(actions.length >= 2 && actions.every(({ t }) => t >= 0 && t <= duration));
});

test('turning back returns the keeper to where they were, with the health they had', () => {
  const game = night();
  const hero = game.active;
  const start = hero.pos.clone();
  run(game, 4, stroll(game));
  const away = hero.pos.clone();
  assert.ok(flatDistance(start, away) > 4);
  hero.hp = 20;
  game.echoCharge = 1;
  assert.equal(game.turnBack(), true);
  assert.ok(flatDistance(start, hero.pos) < 0.3);
  assert.ok(hero.hp > 100);
  assert.equal(game.echoCharge, 0);
  assert.equal(game.echoes.length, 1);
});

test('an echo walks the same steps and lands the same blows, then fades', () => {
  const game = night();
  const hero = game.active;
  const lived = [];
  game.on('perform', ({ source, action }) => source === hero && lived.push(action.step));
  run(game, 4, stroll(game));
  const away = hero.pos.clone();
  assert.ok(lived.length > 0);
  game.echoCharge = 1;
  game.turnBack();
  const [echo] = game.echoes;
  const repeated = [];
  game.on('perform', ({ source, action }) => source === echo && repeated.push(action.step));
  run(game, 4.1);
  assert.deepEqual(repeated, lived);
  assert.ok(flatDistance(echo.pos, away) < 0.3, 'the echo ends where the keeper had got to');
  run(game, 1);
  assert.equal(game.echoes.length, 0);
});

test('the watch cannot be turned before it is ready', () => {
  const game = night();
  let denied = 0;
  game.on('echoDenied', () => (denied += 1));
  game.echoCharge = 0.9;
  run(game, 3);
  assert.equal(game.turnBack(), false);
  game.echoCharge = 1;
  game.active.recorder.clear();
  assert.equal(game.turnBack(), false);
  assert.equal(denied, 2);
  assert.ok(ECHO.shortest > 0);
});

test('a stand-in echo walks up to a brazier and reports when it is lit', () => {
  const game = night();
  for (const brazier of game.braziers) {
    let done = 0;
    const echo = new Echo(game, KEEPERS[0], walkUp(brazier), { onDone: () => (done += 1) });
    for (let t = 0; t < 8 && !echo.done; t += STEP) {
      echo.update(STEP);
      assert.ok(game.ground.contains(echo.pos.x, echo.pos.z, 0), 'the echo keeps to the ground');
    }
    assert.equal(done, 1);
    assert.ok(flatDistance(echo.pos, brazier) < 2.7);
  }
});
