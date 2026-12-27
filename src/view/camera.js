import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp, dampAngle, heading, smooth } from '../core/math.js';
import { BRAZIERS, QUAY, SIGNAL_GUN, STATUE } from '../world/layout.js';

const FOV = 62;
const BOOM = 4.7;
const SHOULDER = 0.85;
const EYE_LINE = 1.6;
const LOWEST = -0.55;
const HIGHEST = 1;
const WALL = QUAY.maxZ - 0.3;
const FARTHEST = 60;

/** Things tall enough to come between the camera and a keeper. */
const SOLIDS = [
  { x: STATUE.x, z: STATUE.z, radius: 1.7, top: 3.7 },
  ...BRAZIERS.map(({ x, z }) => ({ x, z, radius: 1, top: 1.5 })),
];

/** Follows the keeper in play over one shoulder, and films the moments between. */
export class CameraRig {
  constructor() {
    this.camera = new PerspectiveCamera(FOV, 1, 0.12, 420);
    this.mode = 'title';
    this.clock = 0;
    this.yaw = Math.PI;
    this.pitch = 0.14;
    this.focus = new Vector3(0, EYE_LINE, -3);
    this.boom = BOOM;
    this.glide = 0;
    this.trauma = 0;
    this.shake = 1;
    this.wide = 0;
    this.pull = null;
    this.ahead = new Vector3(0, 0, -1);
    this.spot = new Vector3();
    this.onTarget = false;
  }

  /** Switches between title, play, finale and victory. */
  film(mode) {
    this.mode = mode;
    this.clock = 0;
    this.pull = null;
  }

  /** Puts the camera straight behind a keeper. */
  settle(hero) {
    this.film('play');
    this.yaw = hero.yaw;
    this.pitch = 0.14;
    this.boom = BOOM;
    this.glide = 0;
    this.focus.set(hero.pos.x, EYE_LINE, hero.pos.z);
  }

  look(right, down) {
    this.yaw -= right;
    this.pitch = clamp(this.pitch + down, LOWEST, HIGHEST);
  }

  jolt(amount) {
    this.trauma = Math.min(1, this.trauma + amount * this.shake);
  }

  /** Slides to a new keeper instead of cutting. */
  drift() {
    this.glide = 0.6;
  }

  /** Turns towards something the player should not miss. */
  watch(point, seconds) {
    this.pull = { point, left: seconds };
  }

  get direction() {
    const flat = Math.cos(this.pitch);
    return this.ahead.set(Math.sin(this.yaw) * flat, -Math.sin(this.pitch), Math.cos(this.yaw) * flat);
  }

  /** What the crosshair is on: a creature, the ground, or open air. */
  aim(game) {
    const { position } = this.camera;
    const ahead = this.direction;
    let best = null;
    for (const target of game.targets) {
      if (!target.targetable) continue;
      const point = target.aimPoint(game.active.pos);
      const reach = this.spot.subVectors(point, position).dot(ahead);
      if (reach < this.boom + 0.4 || reach > 70) continue;
      const miss = this.spot.addScaledVector(ahead, -reach).length();
      const allowed = target.radius * 0.85 + 0.3 + reach * 0.011;
      if (miss < allowed && (!best || reach < best.reach)) best = { point, reach };
    }
    this.onTarget = Boolean(best);
    if (best) return best.point;
    const drop = ahead.y < -0.01 ? (position.y - 0.05) / -ahead.y : FARTHEST;
    return position.clone().addScaledVector(ahead, Math.min(drop, FARTHEST));
  }

  update(dt, game) {
    this.clock += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    if (this.mode === 'title') this.#title();
    else if (this.mode === 'finale') this.#finale(dt, game);
    else if (this.mode === 'victory') this.#victory(game);
    else this.#follow(dt, game);
    this.#rattle();
    const fov = this.mode === 'play' ? FOV + this.wide * 6 : this.mode === 'title' ? 48 : 52;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  #follow(dt, game) {
    const hero = game.active;
    if (this.pull) {
      const { point } = this.pull;
      const k = Math.min(1, this.clock) * 2.6;
      this.yaw = dampAngle(this.yaw, heading(point.x - this.focus.x, point.z - this.focus.z), k, dt);
      const flat = Math.hypot(point.x - this.focus.x, point.z - this.focus.z);
      this.pitch = damp(this.pitch, Math.atan2(this.focus.y - point.y, flat), k, dt);
      this.pull.left -= dt;
      if (this.pull.left <= 0) this.pull = null;
    }
    this.glide = Math.max(0, this.glide - dt);
    const rate = this.glide > 0 ? 6 + 12 * (1 - this.glide / 0.6) : 18;
    this.focus.x = damp(this.focus.x, hero.pos.x, rate, dt);
    this.focus.z = damp(this.focus.z, hero.pos.z, rate, dt);
    this.focus.y = damp(this.focus.y, hero.standing ? EYE_LINE : 1.15, 6, dt);
    this.wide = damp(this.wide, hero.state === 'dodge' ? 1 : 0, 9, dt);

    const ahead = this.direction;
    const { position } = this.camera;
    const reach = this.#clearance(ahead);
    this.boom = damp(this.boom, reach, reach < this.boom ? 26 : 5, dt);
    const side = SHOULDER * Math.min(1, this.boom / 2.4);
    position.copy(this.focus).addScaledVector(ahead, -this.boom);
    position.x += -Math.cos(this.yaw) * side;
    position.z = Math.min(position.z + Math.sin(this.yaw) * side, WALL + 0.45);
    position.y = Math.max(0.35, position.y);
    this.camera.lookAt(this.spot.copy(position).add(ahead));
  }

  /** How far back the camera can go before it meets the wall, the ground or something solid. */
  #clearance(ahead) {
    const { focus } = this;
    let reach = BOOM;
    if (ahead.z < -0.01) reach = Math.min(reach, (WALL - focus.z) / -ahead.z);
    if (ahead.y > 0.01) reach = Math.min(reach, (focus.y - 0.35) / ahead.y);
    const flat = Math.hypot(ahead.x, ahead.z);
    for (const { x, z, radius, top } of SOLIDS) {
      const ox = x - focus.x;
      const oz = z - focus.z;
      const along = -(ox * ahead.x + oz * ahead.z) / flat;
      const aside = Math.abs(ox * ahead.z - oz * ahead.x) / flat;
      if (along <= 0 || aside >= radius) continue;
      const near = (along - Math.sqrt(radius * radius - aside * aside)) / flat;
      if (near > 0.2 && near < reach && focus.y - ahead.y * near < top) reach = near;
    }
    return Math.max(0.7, reach);
  }

  #title() {
    const t = this.clock * 0.11;
    this.camera.position.set(-2.6 + Math.sin(t) * 0.45, 1.35 + Math.sin(t * 1.3) * 0.1, 4.1 + Math.cos(t * 0.8) * 0.3);
    this.camera.lookAt(this.spot.set(-3.4 + Math.sin(t * 0.7) * 0.35, 2.6, -14));
  }

  /** From behind the gun, first with the shot and then with what it hit. */
  #finale(dt, game) {
    const back = smooth(this.clock / 7);
    this.camera.position.set(SIGNAL_GUN.x + 2.1 - back * 1.4, 1.75 + back * 1.5, SIGNAL_GUN.z + 4.4 + back * 3);
    const shot = game.fliers.find((flier) => flier.onLand);
    const aim = shot ? shot.pos : game.undertow.eye.aimPoint();
    this.watched ??= aim.clone();
    this.watched.lerp(aim, 1 - Math.exp(-7 * dt));
    this.camera.lookAt(this.watched);
  }

  #victory(game) {
    const middle = this.spot.set(0, 0, 0);
    for (const { pos } of game.heroes) middle.addScaledVector(pos, 1 / game.heroes.length);
    const around = 0.5 + Math.sin(this.clock * 0.09 - 0.7) * 0.62;
    const far = 5.6 - smooth(this.clock / 9) * 0.6;
    this.camera.position.set(middle.x + Math.sin(around) * far, 1.35 + Math.sin(this.clock * 0.07) * 0.15, middle.z + Math.cos(around) * far);
    // Keeps the keepers on the left, clear of the results.
    middle.x += Math.cos(around) * 1.5;
    middle.z -= Math.sin(around) * 1.5;
    middle.y = 1.72;
    this.camera.lookAt(middle);
  }

  #rattle() {
    const amount = this.trauma * this.trauma;
    if (amount < 1e-4) return;
    const t = this.clock;
    this.camera.rotation.x += amount * 0.045 * (Math.sin(t * 47) + Math.sin(t * 71 + 1)) * 0.5;
    this.camera.rotation.y += amount * 0.045 * (Math.sin(t * 53 + 2) + Math.sin(t * 83)) * 0.5;
    this.camera.rotation.z += amount * 0.05 * Math.sin(t * 61 + 4);
    this.camera.position.y += amount * 0.09 * Math.sin(t * 67);
  }
}
