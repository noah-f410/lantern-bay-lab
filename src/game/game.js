import { Group, Vector3 } from 'three';
import { DIFFICULTIES, ECHO, KEEPERS } from '../config.js';
import { Emitter } from '../core/emitter.js';
import { createRandom, damp, flatDistance, heading, turn } from '../core/math.js';
import { Ground } from '../world/ground.js';
import { BRAZIERS, LANDINGS, SIGNAL_GUN, START } from '../world/layout.js';
import { Companion } from './companion.js';
import { createCreature } from './creatures.js';
import { Director } from './director.js';
import { Echo } from './echo.js';
import { Hazard } from './hazards.js';
import { Hero } from './hero.js';
import { idle } from './intent.js';
import { Bolt, Flare, Glob, Net, Shot, Toll } from './projectiles.js';
import { Undertow } from './undertow.js';

const FIRE_REACH = 4.2;

/** One night in the harbor. Holds every rule and no drawing code; the view listens to it. */
export class Game extends Emitter {
  constructor({ figures, difficulty = 'rough', seed = 1, checkpoint = null, infiniteHealth = false }) {
    super();
    this.root = new Group();
    this.figures = figures;
    this.difficulty = DIFFICULTIES[difficulty];
    this.random = createRandom(seed);
    this.ground = new Ground();
    this.checkpoint = checkpoint;
    this.elapsed = checkpoint?.elapsed ?? 0;
    this.keepsakes = checkpoint?.keepsakes ?? [];
    this.stats = structuredClone(
      checkpoint?.stats ?? { damage: { oda: 0, pell: 0, suri: 0 }, felled: 0, echoes: 0, falls: 0 },
    );
    const lit = Boolean(checkpoint);
    this.braziers = BRAZIERS.map((spot) => ({ ...spot, lit, glow: lit ? 1 : 0, progress: 0 }));
    this.gun = { ...SIGNAL_GUN, ready: false, fired: false, progress: 0 };
    this.lamp = { lit: false, glow: 0 };
    this.outcome = null;
    this.slow = 0;
    this.echoCharge = checkpoint ? 1 : 0.4;
    this.interaction = null;
    this.targets = [];
    this.creatures = [];
    this.echoes = [];
    this.hazards = [];
    this.fliers = [];
    this.timers = [];
    this.attackers = new Set();
    this.landed = [];
    this.heroes = KEEPERS.map((def, i) => new Hero(this, def, START[i]));
    this.minds = this.heroes.map((hero, i) => new Companion(hero, i));
    this.active = this.heroes[0];
    this.undertow = new Undertow(this);
    this.director = new Director(this);
    this.on('undertow', ({ phase }) => this.director.undertowChanged(phase));
    this.setInfiniteHealth(infiniteHealth);
  }

  /**
   * With infinite health, hits still land and push, but no keeper loses any health. It can change in
   * the middle of a night, and the night remembers that it was used.
   */
  setInfiniteHealth(on) {
    this.infiniteHealth = on;
    if (!on) return;
    this.stats.infiniteHealth = true;
    for (const hero of this.heroes) {
      if (!hero.standing) hero.rise(1);
      hero.mend(hero.maxHp);
    }
  }

  /** Starts the night once everyone who wants to listen is listening. */
  begin() {
    this.director.enter(this.checkpoint?.stage ?? 'lamps');
  }

  save(stage) {
    this.checkpoint = {
      stage,
      elapsed: this.elapsed,
      keepsakes: this.keepsakes,
      stats: structuredClone(this.stats),
    };
  }

  after(seconds, run) {
    this.timers.push({ left: seconds, run });
  }

  finish(outcome) {
    if (this.outcome) return;
    this.outcome = outcome;
    if (outcome === 'won') {
      this.director.say('won');
      for (const hero of this.heroes) {
        if (!hero.standing) hero.rise(0.5);
        hero.enter('cheer');
      }
    }
    this.emit('outcome', { outcome });
  }

  update(dt, intent = idle()) {
    if (!this.outcome) this.elapsed += dt;
    this.slow = Math.max(0, this.slow - dt);
    const sea = this.slow > 0 ? dt * 0.22 : dt;
    this.#runTimers(dt);
    this.targets = [...this.creatures, ...this.undertow.targets()];
    if (this.outcome) intent = idle();
    else {
      if (intent.switchTo >= 0) this.control(this.heroes[intent.switchTo]);
      if (intent.echo) this.turnBack();
      this.echoCharge = Math.min(1, this.echoCharge + ECHO.gainPerSecond * dt);
    }

    this.interaction = this.#findInteraction();
    this.heroes.forEach((hero, i) => {
      const plan = hero === this.active || this.outcome ? intent : this.minds[i].intent(dt);
      hero.update(dt, plan);
    });
    this.#interact(dt);
    for (const creature of this.creatures) creature.update(sea);
    this.#keepApart();
    for (const echo of this.echoes) echo.update(dt);
    for (const hazard of this.hazards) hazard.update(sea);
    for (const flier of this.fliers) flier.update(flier instanceof Glob ? sea : dt);
    this.undertow.update(sea);
    this.director.update(dt);
    this.#tendFires(dt);
    this.#sweep();
  }

  #runTimers(dt) {
    const due = [];
    this.timers = this.timers.filter((timer) => {
      timer.left -= dt;
      if (timer.left <= 0) due.push(timer);
      return timer.left > 0;
    });
    for (const timer of due) timer.run();
  }

  #sweep() {
    for (const name of ['echoes', 'hazards', 'fliers']) {
      if (!this[name].some((item) => item.done)) continue;
      this[name] = this[name].filter((item) => {
        if (item.done) item.dispose();
        return !item.done;
      });
    }
    if (this.creatures.some((creature) => creature.gone)) {
      this.creatures = this.creatures.filter((creature) => {
        if (creature.gone) creature.dispose();
        return !creature.gone;
      });
    }
  }

  // Heroes ------------------------------------------------------------------

  control(hero) {
    if (!hero?.standing || hero === this.active) return;
    this.active = hero;
    this.emit('switch', { hero });
  }

  heroFell(hero) {
    this.stats.falls += 1;
    this.emit('heroDown', { hero });
    const standing = this.heroes.filter((other) => other.standing);
    if (!standing.length) this.finish('lost');
    else if (hero === this.active) {
      standing.sort((a, b) => flatDistance(a.pos, hero.pos) - flatDistance(b.pos, hero.pos));
      this.control(standing[0]);
    }
  }

  /** Gives back eight seconds: the keeper returns to where they stood and their past fights on. */
  turnBack() {
    const hero = this.active;
    if (this.echoCharge < 1 || !hero.standing || hero.recorder.length < ECHO.shortest) {
      this.emit('echoDenied', {});
      return false;
    }
    const recording = hero.recorder.take();
    const [then] = recording.frames;
    const from = hero.pos.clone();
    hero.pos.set(then.x, 0, then.z);
    hero.yaw = then.yaw;
    hero.vel.set(0, 0, 0);
    hero.impulse.set(0, 0, 0);
    hero.hp = Math.max(hero.hp, then.hp);
    hero.cooldowns.ability = 0;
    hero.safe = Math.max(hero.safe, 1.2);
    hero.enter('free');
    hero.recorder.clear();
    hero.figure.update(0, hero, true);
    this.echoes.push(new Echo(this, hero.def, recording));
    this.echoCharge = 0;
    this.slow = ECHO.slow;
    this.stats.echoes += 1;
    this.emit('turnBack', { hero, from, to: hero.pos.clone() });
    return true;
  }

  /** Works out where a move should point, with a little help towards whatever is close. */
  aimFor(hero, intent, move) {
    if (move.kind === 'bolt' || move.kind === 'flare') {
      const ahead = { x: Math.sin(intent.aimYaw), z: Math.cos(intent.aimYaw) };
      const point = intent.aimPoint
        ? intent.aimPoint.clone()
        : new Vector3(hero.pos.x + ahead.x * 12, 1.2, hero.pos.z + ahead.z * 12);
      if (move.kind === 'flare') {
        const dx = point.x - hero.pos.x;
        const dz = point.z - hero.pos.z;
        const far = Math.max(1, Math.hypot(dx, dz) / move.reach);
        point.set(hero.pos.x + dx / far, 0, hero.pos.z + dz / far);
        this.ground.resolve(point, 0.5);
      }
      return { yaw: heading(point.x - hero.pos.x, point.z - hero.pos.z), point, gap: null };
    }
    const moving = Math.hypot(intent.move.x, intent.move.z) > 0.2;
    const wish = moving ? heading(intent.move.x, intent.move.z) : intent.aimYaw;
    const range = (move.range ?? 3) + (move.lunge ?? 0);
    let best = null;
    for (const target of this.targets) {
      if (!target.targetable || target.aloft) continue;
      const near = target.nearest(hero.pos);
      const gap = flatDistance(hero.pos, near) - target.radius;
      if (gap > range) continue;
      const yaw = heading(near.x - hero.pos.x, near.z - hero.pos.z);
      const off = Math.abs(turn(wish, yaw));
      if (off > 1.4 && gap > 0.8) continue;
      const score = gap + off * 1.7;
      if (!best || score < best.score) best = { score, gap, yaw };
    }
    return best ? { yaw: best.yaw, gap: best.gap, point: null } : { yaw: wish, gap: null, point: null };
  }

  /** Carries out a move for a keeper, or for the echo of one. */
  perform(source, action) {
    const { def } = source;
    if (action.kind === 'melee') this.#swing(source, action);
    else if (action.kind === 'bolt') this.fliers.push(new Bolt(this, source, action));
    else if (action.kind === 'toll') this.fliers.push(new Toll(this, source));
    else if (action.kind === 'flare') this.fliers.push(new Flare(this, source, action));
    else if (action.kind === 'net') this.fliers.push(new Net(this, source, action));
    this.emit('perform', { source, action, def });
  }

  #swing(source, action) {
    const { attack } = source.def;
    const step = attack.steps[action.step];
    const arc = step.arc ?? attack.arc;
    for (const target of this.targets) {
      if (!target.targetable || target.aloft) continue;
      const near = target.nearest(source.pos);
      const dx = near.x - source.pos.x;
      const dz = near.z - source.pos.z;
      const gap = Math.hypot(dx, dz) - target.radius;
      if (gap > attack.range) continue;
      if (gap > 0.3 && Math.abs(turn(action.yaw, heading(dx, dz))) > arc / 2) continue;
      this.land(source, target, { damage: step.damage, push: step.push ?? attack.push, kind: 'melee' });
    }
  }

  land(source, target, hit) {
    const from = hit.from ?? (hit.kind === 'melee' || hit.kind === 'bolt' ? source.pos : null);
    const dealt = target.takeHit({ ...hit, from, damage: hit.damage * source.power });
    if (dealt <= 0) return 0;
    this.stats.damage[source.def.id] += dealt;
    if (source.isEcho || source.active) {
      this.echoCharge = Math.min(1, this.echoCharge + dealt * ECHO.gainPerDamage);
    }
    this.emit('impact', { source, target, kind: hit.kind, dealt, at: hit.at ?? target.aimPoint(source.pos) });
    return dealt;
  }

  // Creatures ---------------------------------------------------------------

  spawn(kind) {
    const { pos } = this.active;
    const options = LANDINGS.map((spot) => ({ spot, distance: flatDistance(spot, pos) }))
      .filter(({ spot, distance }) => distance > 6 && !this.landed.includes(spot))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 6);
    const { spot } = this.random.pick(options);
    this.landed = [spot, ...this.landed].slice(0, 3);
    const creature = createCreature(this, kind, spot);
    this.creatures.push(creature);
    this.emit('creatureSpawn', { creature });
    return creature;
  }

  creatureFell(creature) {
    this.stats.felled += 1;
    this.emit('creatureDown', { creature });
  }

  /** Only a few may attack at once, so a crowd stays readable. */
  claimAttack(creature) {
    if (this.attackers.has(creature)) return true;
    if (this.attackers.size >= this.difficulty.attackers) return false;
    this.attackers.add(creature);
    return true;
  }

  preyFor(creature) {
    let best = null;
    for (const hero of this.heroes) {
      if (!hero.standing) continue;
      const score = flatDistance(hero.pos, creature.pos) * (hero === this.active ? 0.85 : 1);
      if (!best || score < best.score) best = { hero, score };
    }
    return best?.hero ?? null;
  }

  #keepApart() {
    const push = (a, b, reach, share) => {
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= reach) return;
      const nx = distance > 1e-3 ? dx / distance : 1;
      const nz = distance > 1e-3 ? dz / distance : 0;
      const overlap = (reach - distance) * 0.35;
      a.pos.x -= nx * overlap * (1 - share);
      a.pos.z -= nz * overlap * (1 - share);
      b.pos.x += nx * overlap * share;
      b.pos.z += nz * overlap * share;
    };
    const bodies = this.creatures.filter((creature) => creature.alive && creature.state !== 'emerge');
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      for (let k = i + 1; k < bodies.length; k += 1) {
        const b = bodies[k];
        push(a, b, a.radius + b.radius, a.spec.weight / (a.spec.weight + b.spec.weight));
      }
      if (a.state === 'lunge' || a.state === 'charge') continue;
      for (const hero of this.heroes) {
        if (hero.standing && hero.state !== 'dodge') push(hero, a, (a.radius + hero.radius) * 0.95, a.spec.weight > 2 ? 0.15 : 0.7);
      }
    }
    for (let i = 0; i < this.heroes.length; i += 1) {
      for (let k = i + 1; k < this.heroes.length; k += 1) {
        const a = this.heroes[i];
        const b = this.heroes[k];
        push(a, b, 0.85, a === this.active ? 1 : b === this.active ? 0 : 0.5);
      }
    }
    for (const body of [...bodies, ...this.heroes]) this.ground.resolve(body.pos, body.radius);
  }

  // Danger ------------------------------------------------------------------

  dangerAt(pos, margin = 0) {
    let worst = null;
    for (const hazard of this.hazards) {
      if (!hazard.live || !hazard.contains(pos, margin)) continue;
      const left = hazard.timeLeft(pos);
      if (left > -0.05 && (!worst || left < worst.left)) worst = { hazard, left };
    }
    return worst?.hazard ?? null;
  }

  burst(hazard, { damage, push, kind }) {
    for (const hero of this.heroes) {
      if (hazard.contains(hero.pos, hero.radius * 0.5)) hero.takeHit({ damage, from: hazard.core(hero.pos), push });
    }
    this.emit('slam', { hazard, kind });
  }

  lob(from, spot, { radius, flight, damage }) {
    this.fliers.push(new Glob(this, from, spot, flight));
    this.hazards.push(
      new Hazard(this, {
        shape: 'circle',
        x: spot.x,
        z: spot.z,
        radius,
        delay: flight,
        onFire: (hazard) => this.burst(hazard, { damage, push: 0.8, kind: 'brine' }),
      }),
    );
  }

  // Lamps and the gun -------------------------------------------------------

  #findInteraction() {
    const hero = this.active;
    if (!hero.standing || this.outcome) return null;
    const options = [];
    const offer = (target, at, reach, option) => {
      const distance = flatDistance(hero.pos, at);
      if (distance <= reach) options.push({ target, at, distance, ...option });
    };
    for (const ally of this.heroes) {
      if (ally.standing) continue;
      const [name] = ally.def.name.split(' ');
      offer(ally, ally.pos, 2.1, { label: `Help ${name} up`, seconds: 1.3, finish: () => ally.rise(0.55) });
    }
    if (this.director.lightable) {
      for (const brazier of this.braziers) {
        if (brazier.lit) continue;
        offer(brazier, brazier, 2.7, { label: 'Light the brazier', seconds: 3, finish: () => this.lightBrazier(brazier, hero) });
      }
    }
    if (this.gun.ready && !this.gun.fired) {
      offer(this.gun, this.gun, 2.9, { label: 'Fire the signal gun', seconds: 1.1, finish: () => this.fireGun() });
    }
    return options.sort((a, b) => a.distance - b.distance)[0] ?? null;
  }

  canInteract(hero) {
    return hero === this.active && this.interaction !== null;
  }

  #interact(dt) {
    const { interaction, active } = this;
    const working = interaction && active.state === 'interact' ? interaction.target : null;
    for (const spot of [...this.braziers, this.gun, ...this.heroes]) {
      if (spot !== working) spot.progress = Math.max(0, spot.progress - dt * 0.3);
    }
    if (!working) return;
    working.progress += dt / interaction.seconds;
    if (working.progress < 1) return;
    working.progress = 0;
    interaction.finish();
    this.interaction = null;
    active.enter('free');
  }

  lightBrazier(brazier, by = null) {
    brazier.lit = true;
    if (by && this.director.stage === 'lamps') {
      this.keepsakes[this.braziers.indexOf(brazier)] = { def: by.def, recording: by.recorder.take() };
    }
    for (const hero of this.heroes) {
      if (flatDistance(hero.pos, brazier) < 8) hero.mend(25);
    }
    this.emit('brazierLit', { brazier, by });
    this.director.brazierLit();
  }

  fireGun() {
    this.gun.fired = true;
    this.director.stage = 'finale';
    this.slow = 1.6;
    const muzzle = new Vector3(this.gun.x, 1.15, this.gun.z - 1.3);
    this.emit('gunfire', { pos: muzzle });
    const target = this.undertow.eye.aimPoint();
    this.fliers.push(
      new Shot(this, muzzle, target, () => {
        this.emit('gunHit', { pos: target });
        for (const creature of this.creatures) creature.takeHit({ damage: 9999, crack: 1, kind: 'light' });
        this.undertow.strikeDown();
      }),
    );
  }

  #tendFires(dt) {
    for (const brazier of this.braziers) {
      brazier.glow = damp(brazier.glow, brazier.lit ? 1 : 0, brazier.lit ? 2.5 : 5, dt);
      if (!brazier.lit) continue;
      for (const hero of this.heroes) {
        if (flatDistance(hero.pos, brazier) < FIRE_REACH) hero.mend(5 * this.difficulty.mend * dt);
      }
    }
    this.lamp.glow = damp(this.lamp.glow, this.lamp.lit ? 1 : 0, 1.4, dt);
  }

  /** Places worth pointing the player towards right now. */
  marks() {
    const marks = [];
    if (this.outcome) return marks;
    if (this.director.lightable) {
      for (const brazier of this.braziers) {
        if (!brazier.lit) marks.push({ x: brazier.x, y: 1.9, z: brazier.z, kind: 'brazier' });
      }
    }
    if (this.gun.ready && !this.gun.fired) marks.push({ x: this.gun.x, y: 2, z: this.gun.z, kind: 'gun' });
    for (const hero of this.heroes) {
      if (!hero.standing) marks.push({ x: hero.pos.x, y: 1.6, z: hero.pos.z, kind: 'help', hero });
    }
    for (const { pos, height } of this.director.stragglers) marks.push({ x: pos.x, y: pos.y + height, z: pos.z, kind: 'creature' });
    return marks;
  }

  dispose() {
    for (const list of [this.heroes, this.creatures, this.echoes, this.hazards, this.fliers]) {
      for (const item of list) item.dispose();
    }
    this.undertow.dispose();
    this.root.removeFromParent();
  }
}
