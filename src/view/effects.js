import { AdditiveBlending, Box3, Color, Group, Mesh, PlaneGeometry, PointLight, ShaderMaterial, Vector3 } from 'three';
import { KEEPERS } from '../config.js';
import { TAU, clamp, damp, flatDistance, lerp, smooth } from '../core/math.js';
import { Bars } from './bars.js';
import { Particles } from './particles.js';
import { Rain } from './rain.js';
import { Trail } from './trail.js';

const EMBER = [2.8, 1.05, 0.26];
const BRINE = [0.2, 1.5, 1.3];
const GOLD = [2.3, 1.5, 0.55];
const PALE = [1.5, 1.6, 1.75];
const INK = [0.008, 0.016, 0.02];
const DUST = [0.12, 0.125, 0.13];
const SMOKE = [0.05, 0.055, 0.065];
const SPRAY = [0.2, 0.31, 0.34];

const LISTENS = [
  'perform', 'impact', 'spark', 'flareLit', 'heroHit', 'heroDown', 'heroRise', 'dodge', 'switch',
  'creatureSpawn', 'creatureDown', 'charge', 'clank', 'slam', 'armRise', 'armBroken', 'swell', 'spit',
  'undertow', 'brazierLit', 'braziersOut', 'lampLit', 'gunfire', 'gunHit', 'turnBack', 'echoEnd', 'echoArrive',
];

const spread = (reach) => (Math.random() * 2 - 1) * reach;
const between = (low, high) => low + Math.random() * (high - low);
const brighten = (color, power) => {
  const { r, g, b } = new Color(color).lerp(new Color('#fff2d8'), 0.2);
  return [r * power, g * power, b * power];
};

/** Turns what happens in a night into sparks, smoke, light and shaking. */
export class Effects {
  constructor({ scene, rig, screen }, assets, materials) {
    Object.assign(this, { scene, rig, screen });
    this.root = new Group();
    scene.add(this.root);
    this.glow = new Particles(1500);
    this.haze = new Particles(700, { glowing: false });
    this.rain = new Rain();
    this.bars = new Bars();
    this.trails = new Map(KEEPERS.map((def) => [def.id, new Trail(def.color)]));
    this.tones = Object.fromEntries(KEEPERS.map((def) => [def.id, brighten(def.color, 2.4)]));
    this.flash = new PointLight('#ffffff', 0, 34, 1.5);
    this.flashLife = 0;
    this.still = 0;
    this.wet = 0;
    this.mist = 0;
    this.pulse = 0;
    this.offs = [];
    this.#makeRing();
    this.#makeWatch(assets, materials);
    this.root.add(this.glow.points, this.haze.points, this.rain.lines, this.bars.mesh, this.flash, this.ring, this.watch);
    for (const trail of this.trails.values()) this.root.add(trail.mesh);
  }

  /** The mark under whoever is being played. */
  #makeRing() {
    this.ringMaterial = new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uPulse: { value: 0 } },
      vertexShader: `
        varying vec2 vSpot;
        void main() {
          vSpot = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uPulse;
        varying vec2 vSpot;
        void main() {
          float r = length(vSpot) * 2.0;
          float line = smoothstep(0.05, 0.0, abs(r - 0.62)) * 0.55;
          float glow = smoothstep(0.62, 0.3, r) * 0.05;
          float wave = smoothstep(0.12, 0.0, abs(r - 0.6 - (1.0 - uPulse) * 1.3)) * uPulse;
          gl_FragColor = vec4(uColor, line + glow + wave);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.ring = new Mesh(new PlaneGeometry(3, 3).rotateX(-Math.PI / 2), this.ringMaterial);
    this.ring.renderOrder = 3;
  }

  /** The watch itself, seen for a moment as time runs back. */
  #makeWatch(assets, materials) {
    this.watch = new Group();
    this.watchSkin = materials.ghost('#ffcf7a');
    const model = assets.prop('pocket_watch');
    model.traverse((node) => {
      if (!node.isMesh) return;
      node.material = this.watchSkin;
      node.castShadow = false;
      node.receiveShadow = false;
      node.renderOrder = 6;
    });
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    const holder = new Group();
    model.position.sub(box.getCenter(new Vector3()));
    holder.add(model);
    // Its thinnest side runs through the dial, so turn that towards whoever is looking.
    if (size.y <= size.x && size.y <= size.z) holder.rotation.x = Math.PI / 2;
    else if (size.x <= size.z) holder.rotation.y = -Math.PI / 2;
    holder.scale.setScalar(1.5 / Math.max(size.x, size.y, size.z));
    this.watch.add(holder);
    this.watch.visible = false;
    this.watchLife = 0;
  }

  listen(game) {
    this.hush();
    this.game = game;
    for (const type of LISTENS) this.offs.push(game.on(type, (detail) => this[type](detail)));
    this.ringMaterial.uniforms.uColor.value.set(game.active.def.color);
  }

  hush() {
    for (const off of this.offs) off();
    this.offs = [];
    this.glow.clear();
    this.haze.clear();
    for (const trail of this.trails.values()) trail.clear();
    this.watch.visible = false;
    this.flash.intensity = 0;
    this.still = 0;
  }

  // Building blocks ---------------------------------------------------------

  sparks({ x, y, z }, count, { color, speed = 5, up = 1.5, life = 0.45, size = 0.075, weight = 9, drag = 2, reach = 0.1, floor = true }) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * TAU;
      const tilt = spread(1);
      const flat = Math.sqrt(1 - tilt * tilt);
      const pace = speed * between(0.35, 1);
      this.glow.add({
        x: x + spread(reach), y: y + spread(reach), z: z + spread(reach),
        vx: Math.sin(a) * flat * pace, vy: tilt * pace * 0.7 + up, vz: Math.cos(a) * flat * pace,
        life: life * between(0.5, 1.2), size: size * between(0.6, 1.3), grow: -size * 0.6,
        color, weight, drag, floor,
      });
    }
  }

  puffs({ x, y, z }, count, { color, size = 0.8, grow = 1.4, life = 1.1, speed = 1, up = 0.5, alpha = 0.3, reach = 0.3, weight = 0, drag = 1.6 }) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * TAU;
      const pace = speed * between(0.4, 1);
      this.haze.add({
        x: x + spread(reach), y: y + spread(reach * 0.5), z: z + spread(reach),
        vx: Math.sin(a) * pace, vy: up * between(0.5, 1.2), vz: Math.cos(a) * pace,
        life: life * between(0.7, 1.25), size: size * between(0.7, 1.3), grow,
        color, alpha, weight, drag,
      });
    }
  }

  /** A crown of water thrown up by something heavy. */
  splash({ x, y = 0, z }, size = 1) {
    const at = { x, y, z };
    this.puffs(at, Math.round(9 * size), { color: SPRAY, size: 0.55 * size, grow: 1.1 * size, life: 0.85, speed: 2.4 * size, up: 4.4 * size, alpha: 0.42, reach: 0.4 * size, weight: 9, drag: 0.7 });
    this.sparks(at, Math.round(12 * size), { color: [0.5, 0.75, 0.8], speed: 3.4 * size, up: 4.2 * size, life: 0.8, size: 0.06, weight: 11, drag: 0.4, reach: 0.35 * size, floor: false });
  }

  light(at, color, power, life = 0.22) {
    if (power < this.flash.intensity) return;
    this.flash.position.copy(at);
    this.flash.color.set(color);
    this.flashFull = power;
    this.flash.intensity = power;
    this.flashLife = life;
    this.flashLeft = life;
  }

  /** Shakes harder the closer it is. */
  shake(amount, at = null) {
    const near = at ? clamp(1.25 - flatDistance(at, this.game.active.pos) / 24, 0.15, 1) : 1;
    this.rig.jolt(amount * near);
  }

  // What the night announces -------------------------------------------------

  perform({ source, action, def }) {
    const { x, z } = source.pos;
    const ahead = { x: Math.sin(action.yaw), z: Math.cos(action.yaw) };
    if (action.kind === 'bolt') {
      const muzzle = new Vector3(x + ahead.x * 1, 1.4, z + ahead.z * 1);
      this.sparks(muzzle, 5, { color: EMBER, speed: 2.6, up: 0.4, life: 0.24, size: 0.06, weight: 2 });
      if (source.active) this.light(muzzle, '#ff9b4a', 14, 0.09);
    } else if (action.kind === 'toll') {
      this.puffs({ x, y: 0.1, z }, 16, { color: DUST, size: 0.7, grow: 1.8, speed: 6, up: 0.3, life: 0.8, alpha: 0.2 });
      this.sparks({ x, y: 1, z }, 18, { color: GOLD, speed: 7, up: 1 });
      this.light(new Vector3(x, 1.6, z), '#ffbf62', 60, 0.4);
      if (source.active) this.shake(0.5);
    } else if (action.kind === 'melee' && def.id === 'oda' && action.step === 2) {
      const spot = { x: x + ahead.x * 1.4, y: 0.1, z: z + ahead.z * 1.4 };
      this.puffs(spot, 7, { color: DUST, size: 0.5, speed: 2.4, up: 0.4, alpha: 0.24, life: 0.7 });
      this.sparks(spot, 8, { color: GOLD, speed: 4, up: 2 });
      if (source.active) this.shake(0.28);
    }
  }

  impact({ source, target, kind, dealt, at }) {
    const heavy = clamp(dealt / 34, 0.35, 1.3);
    if (kind === 'burn') {
      this.sparks(at, 2, { color: EMBER, speed: 1.4, up: 2, life: 0.5, weight: -1, reach: 0.4 });
      return;
    }
    const tone = kind === 'bolt' || kind === 'light' ? EMBER : this.tones[source.def.id];
    this.sparks(at, Math.round(6 + 9 * heavy), { color: tone, speed: 5 + 3 * heavy, up: 1.6, size: 0.07 });
    this.sparks(at, 3, { color: BRINE, speed: 3, up: 1.5, size: 0.09, life: 0.55 });
    if (!source.active && !source.isEcho) return;
    if (kind === 'melee') {
      this.light(at, source.def.color, 16 * heavy, 0.12);
      if (source.active) {
        this.shake(0.12 + 0.16 * heavy);
        this.still = Math.max(this.still, 0.03 + 0.035 * heavy);
      }
    } else if (source.active) this.shake(target.aloft ? 0.1 : 0.05);
  }

  spark({ pos }) {
    this.sparks(pos, 4, { color: EMBER, speed: 2.4, up: 1.4, life: 0.3, size: 0.05 });
  }

  flareLit({ pos, radius }) {
    this.sparks({ x: pos.x, y: 0.3, z: pos.z }, 34, { color: EMBER, speed: 7, up: 3, life: 0.8, reach: radius * 0.3 });
    this.puffs({ x: pos.x, y: 0.4, z: pos.z }, 7, { color: SMOKE, size: 1, grow: 2, speed: 1.6, up: 1.2, life: 1.4, alpha: 0.26 });
    this.light(new Vector3(pos.x, 1.4, pos.z), '#ff8a3c', 80, 0.45);
    this.shake(0.3, pos);
  }

  heroHit({ hero, amount }) {
    const at = { x: hero.pos.x, y: 1.1, z: hero.pos.z };
    this.sparks(at, 9, { color: [2.4, 0.5, 0.3], speed: 4, up: 1.5, life: 0.35, size: 0.06 });
    if (hero.active) this.shake(0.3 + amount * 0.012);
  }

  heroDown({ hero }) {
    this.puffs({ x: hero.pos.x, y: 0.2, z: hero.pos.z }, 8, { color: DUST, size: 0.6, speed: 1.4, alpha: 0.24 });
    this.shake(0.4, hero.pos);
  }

  heroRise({ hero }) {
    this.#column(hero.pos, this.tones[hero.def.id], 26);
  }

  dodge({ hero }) {
    this.puffs({ x: hero.pos.x, y: 0.12, z: hero.pos.z }, 5, { color: DUST, size: 0.4, grow: 0.9, speed: 1.2, up: 0.25, life: 0.55, alpha: 0.2 });
  }

  switch({ hero }) {
    this.rig.drift();
    this.pulse = 1;
    this.ringMaterial.uniforms.uColor.value.set(hero.def.color);
  }

  creatureSpawn({ creature }) {
    this.splash({ x: creature.from.x, y: -1.5, z: creature.from.z }, 0.7 + creature.radius * 0.5);
    this.shake(0.08 * creature.spec.weight, creature.pos);
  }

  creatureDown({ creature }) {
    const { x, z } = creature.pos;
    const size = creature.radius / 0.5;
    const at = { x, y: creature.height * 0.5, z };
    this.puffs(at, Math.round(8 + 5 * size), { color: INK, size: 0.45 * size, grow: 1.1 * size, speed: 1.5 * size, up: 0.9, life: 0.9, alpha: 0.34, reach: 0.3 * size });
    this.sparks(at, Math.round(12 + 9 * size), { color: BRINE, speed: 4.4 * size, up: 2.4, life: 0.7, size: 0.085, reach: 0.25 * size });
    if (size > 1.5) this.shake(0.35, creature.pos);
  }

  charge({ creature }) {
    this.puffs({ x: creature.pos.x, y: 0.15, z: creature.pos.z }, 9, { color: DUST, size: 0.7, speed: 2.4, up: 0.4, alpha: 0.28 });
    this.shake(0.22, creature.pos);
  }

  clank({ creature }) {
    this.sparks(creature.aimPoint(), 8, { color: PALE, speed: 6, up: 1.4, life: 0.24, size: 0.05 });
  }

  slam({ hazard, kind }) {
    if (kind === 'arm') {
      const { yaw, length } = hazard;
      for (let d = 1; d < length; d += 1.5) {
        const at = { x: hazard.x + Math.sin(yaw) * d, y: 0.1, z: hazard.z + Math.cos(yaw) * d };
        this.puffs(at, 4, { color: DUST, size: 0.9, grow: 1.8, speed: 3, up: 0.7, alpha: 0.3 });
        this.splash(at, 0.42);
      }
      this.shake(0.75, hazard.core(this.game.active.pos));
    } else if (kind === 'brine') {
      this.splash({ x: hazard.x, y: 0.1, z: hazard.z }, 0.75);
      this.sparks({ x: hazard.x, y: 0.2, z: hazard.z }, 14, { color: BRINE, speed: 5, up: 3, size: 0.09 });
      this.light(new Vector3(hazard.x, 0.8, hazard.z), '#4fe0cf', 20, 0.18);
      this.shake(0.2, hazard);
    } else {
      this.puffs({ x: hazard.x, y: 0.15, z: hazard.z }, 14, { color: DUST, size: 0.9, grow: 1.7, speed: 4, up: 0.6, alpha: 0.34 });
      this.sparks({ x: hazard.x, y: 0.2, z: hazard.z }, 10, { color: PALE, speed: 5, up: 2.4, life: 0.4, size: 0.05 });
      this.shake(0.5, hazard);
    }
  }

  armRise({ pos }) {
    this.splash({ x: pos.x, y: -1.4, z: pos.z }, 2.1);
    this.shake(0.3, pos);
  }

  armBroken({ pos }) {
    this.sparks(pos, 40, { color: BRINE, speed: 8, up: 3, life: 0.9, size: 0.12, reach: 0.6 });
    this.puffs(pos, 14, { color: INK, size: 0.9, grow: 2, speed: 2.4, up: 1.2, alpha: 0.36, reach: 0.8 });
    this.light(pos, '#5ff2e0', 70, 0.35);
    this.shake(0.55, pos);
    this.still = Math.max(this.still, 0.07);
  }

  swell() {
    this.shake(0.45);
  }

  spit({ pos }) {
    this.sparks(pos, 26, { color: BRINE, speed: 6, up: 3, life: 0.8, size: 0.16, reach: 0.8, floor: false });
  }

  undertow({ phase, boss }) {
    const { x, z } = boss.home;
    if (phase === 'waking') {
      this.shake(0.7);
      for (let i = 0; i < 9; i += 1) {
        const a = (i / 9) * TAU;
        this.game.after(0.3 + i * 0.3, () => {
          this.splash({ x: x + Math.sin(a) * 9, y: -1.6, z: z + Math.cos(a) * 7 + 4 }, 3.4);
          this.shake(0.35);
        });
      }
    } else if (phase === 'second' || phase === 'dark') {
      this.splash({ x, y: -1, z: z + 9 }, 4);
      this.shake(0.8);
    } else if (phase === 'dying') {
      for (let i = 0; i < 12; i += 1) {
        this.game.after(i * 0.38, () => {
          const at = { x: x + spread(8), y: between(-1, 6), z: z + 5 + spread(4) };
          this.sparks(at, 24, { color: i % 2 ? EMBER : BRINE, speed: 9, up: 3, life: 1.1, size: 0.24, reach: 1.4, floor: false });
          this.splash({ x: at.x, y: -1.6, z: at.z + 2 }, 2.6);
          this.shake(0.4);
        });
      }
    }
  }

  brazierLit({ brazier }) {
    const at = { x: brazier.x, y: 1, z: brazier.z };
    this.sparks(at, 46, { color: EMBER, speed: 4.6, up: 5.4, life: 1.3, size: 0.09, weight: 2.4, reach: 0.4 });
    this.light(new Vector3(at.x, 2.2, at.z), '#ffa44e', 150, 0.7);
    this.shake(0.22, brazier);
  }

  /** The light is dragged out of each brazier and over the water. */
  braziersOut() {
    const to = this.game.undertow.eye.aimPoint();
    for (const { x, z } of this.game.braziers) {
      this.puffs({ x, y: 1.2, z }, 10, { color: SMOKE, size: 0.8, grow: 2.2, speed: 0.7, up: 1.7, life: 2.2, alpha: 0.4 });
      for (let i = 0; i < 40; i += 1) {
        const life = between(0.9, 1.7);
        this.glow.add({
          x: x + spread(0.4), y: 1 + Math.random(), z: z + spread(0.4),
          vx: (to.x - x) / life, vy: (to.y - 1) / life, vz: (to.z - z) / life,
          life, size: 0.11, color: i % 3 ? EMBER : BRINE,
        });
      }
    }
    this.shake(0.6);
  }

  lampLit() {
    this.screen.blaze(0.5);
    this.shake(0.3);
  }

  gunfire({ pos }) {
    const ahead = { x: pos.x, y: pos.y, z: pos.z - 0.4 };
    this.sparks(ahead, 60, { color: EMBER, speed: 11, up: 2, life: 0.7, size: 0.12 });
    this.puffs(ahead, 14, { color: [0.16, 0.14, 0.13], size: 0.8, grow: 1.7, speed: 2.6, up: 1.1, life: 1.2, alpha: 0.2, reach: 0.4 });
    this.light(pos, '#ffc27a', 260, 0.4);
    this.screen.blaze(0.35);
    this.shake(1);
  }

  gunHit({ pos }) {
    this.sparks(pos, 240, { color: EMBER, speed: 26, up: 6, life: 2, size: 0.55, weight: 5, reach: 1.2, floor: false });
    this.sparks(pos, 120, { color: BRINE, speed: 19, up: 6, life: 2, size: 0.5, weight: 5, reach: 1.2, floor: false });
    this.puffs(pos, 16, { color: SMOKE, size: 3, grow: 5, speed: 6, up: 2.4, life: 2.2, alpha: 0.26, reach: 2 });
    this.light(pos, '#ffd9a0', 1400, 1.4);
    this.screen.blaze(0.95);
    this.shake(1);
  }

  turnBack({ hero, from, to }) {
    this.screen.turn = 1;
    this.watchLife = 1;
    this.watchAt = new Vector3(to.x, 2.95, to.z);
    const tone = this.tones[hero.def.id];
    for (let i = 0; i < 70; i += 1) {
      const k = Math.random();
      const life = between(0.5, 1);
      const x = lerp(from.x, to.x, k) + spread(0.35);
      const z = lerp(from.z, to.z, k) + spread(0.35);
      this.glow.add({ x, y: between(0.1, 1.8), z, vx: (to.x - x) / life, vy: 0.3, vz: (to.z - z) / life, life, size: 0.08, color: i % 2 ? GOLD : tone, drag: 0.4 });
    }
    this.#column(to, GOLD, 34);
    this.light(new Vector3(to.x, 1.5, to.z), '#ffd27a', 70, 0.6);
    this.pulse = 1;
  }

  echoEnd({ pos }) {
    this.sparks({ x: pos.x, y: 1, z: pos.z }, 26, { color: GOLD, speed: 1.6, up: 1.3, life: 1, size: 0.07, weight: -0.6, reach: 0.4 });
  }

  echoArrive({ pos }) {
    this.#column(pos, GOLD, 60);
    this.light(new Vector3(pos.x, 1.6, pos.z), '#ffd27a', 90, 0.8);
  }

  #column({ x, z }, color, count) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * TAU;
      const r = between(0.35, 0.75);
      this.glow.add({
        x: x + Math.sin(a) * r, y: between(0, 0.5), z: z + Math.cos(a) * r,
        vx: Math.cos(a) * 1.2, vy: between(1.4, 3.6), vz: -Math.sin(a) * 1.2,
        life: between(0.6, 1.3), size: 0.075, color, drag: 0.8,
      });
    }
  }

  // Every frame --------------------------------------------------------------

  update(dt, game, { rain, fog, calm }) {
    const { active } = game;
    this.#burn(dt, game);
    this.#drift(dt, game);
    this.#mist(dt, fog, calm);
    this.wet = damp(this.wet, rain, 0.8, dt);
    this.rain.update(dt, this.rig.camera.position, this.wet);
    this.bars.update(game.creatures);

    for (const hero of game.heroes) {
      const { attack } = hero.def;
      const step = attack.steps[hero.step];
      const hot = hero.state === 'attack' && attack.kind === 'melee' && Math.abs(hero.time - step.hitAt) < 0.13;
      this.trails.get(hero.def.id).update(dt, hero.figure.joints, hot);
    }

    this.pulse = Math.max(0, this.pulse - dt * 1.9);
    this.ringMaterial.uniforms.uPulse.value = this.pulse;
    this.ring.visible = this.rig.mode === 'play' && active.standing;
    this.ring.position.set(active.pos.x, 0.03, active.pos.z);

    this.flashLeft = Math.max(0, (this.flashLeft ?? 0) - dt);
    this.flash.intensity = this.flashLeft > 0 ? this.flashFull * (this.flashLeft / this.flashLife) ** 1.6 : 0;
    this.#showWatch(dt);

    const scale = this.screen.lines / (2 * Math.tan((this.rig.camera.fov * Math.PI) / 360));
    this.glow.uniforms.uScale.value = scale;
    this.haze.uniforms.uScale.value = scale;
    this.glow.update(dt);
    this.haze.update(dt);
  }

  #burn(dt, game) {
    for (const { x, z, glow } of game.braziers) {
      if (glow < 0.2) continue;
      if (Math.random() < dt * 11 * glow) {
        this.glow.add({ x: x + spread(0.4), y: 1.1, z: z + spread(0.4), vx: spread(0.5), vy: between(1.4, 2.9), vz: spread(0.4) + 0.3, life: between(0.9, 2.2), size: 0.05, color: EMBER, drag: 0.3 });
      }
      if (Math.random() < dt * 2.4 * glow) {
        this.haze.add({ x: x + spread(0.2), y: 2.2, z: z + spread(0.2), vx: spread(0.2), vy: 1.3, vz: 0.4, life: 2.6, size: 0.7, grow: 2, color: SMOKE, alpha: 0.16 });
      }
    }
  }

  /** What things in flight leave behind them. */
  #drift(dt, game) {
    for (const flier of game.fliers) {
      const { kind } = flier.figure;
      if (kind === 'bolt') {
        if (Math.random() < dt * 60) this.glow.add({ x: flier.pos.x, y: flier.pos.y, z: flier.pos.z, vx: spread(0.5), vy: spread(0.5), vz: spread(0.5), life: 0.26, size: 0.07, color: EMBER });
      } else if (kind === 'glob') {
        if (Math.random() < dt * 34) this.glow.add({ x: flier.pos.x, y: flier.pos.y, z: flier.pos.z, vx: spread(0.4), vy: 0, vz: spread(0.4), life: 0.5, size: 0.1, color: BRINE, weight: 5 });
      } else if (kind === 'shot') {
        for (let i = 0; i < 4; i += 1) this.glow.add({ x: flier.pos.x + spread(0.2), y: flier.pos.y + spread(0.2), z: flier.pos.z + spread(0.2), vx: spread(1), vy: spread(1), vz: spread(1), life: 0.8, size: 0.2, color: EMBER });
      } else if (kind === 'flare' && flier.lit && Math.random() < dt * 30) {
        const a = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * flier.spec.radius;
        this.glow.add({ x: flier.pos.x + Math.sin(a) * r, y: 0.1, z: flier.pos.z + Math.cos(a) * r, vy: between(0.8, 2.2), life: between(0.5, 1.1), size: 0.07, color: EMBER });
      }
    }
    for (const creature of game.creatures) {
      if (!creature.alive) continue;
      if (creature.state === 'charge' && Math.random() < dt * 40) {
        this.puffs({ x: creature.pos.x, y: 0.12, z: creature.pos.z }, 1, { color: DUST, size: 0.7, speed: 0.8, alpha: 0.3 });
      }
      if (creature.stunned > 0 && Math.random() < dt * 12) {
        const a = Math.random() * TAU;
        this.glow.add({ x: creature.pos.x + Math.sin(a) * creature.radius, y: creature.height + 0.25, z: creature.pos.z + Math.cos(a) * creature.radius, vx: Math.cos(a) * 1.6, vz: -Math.sin(a) * 1.6, life: 0.5, size: 0.075, color: GOLD });
      }
    }
    for (const echo of game.echoes) {
      if (Math.random() < dt * 22) this.glow.add({ x: echo.pos.x + spread(0.3), y: between(0.1, 1.7), z: echo.pos.z + spread(0.3), vy: 0.5, life: 0.8, size: 0.05, color: GOLD });
    }
  }

  #mist(dt, fog, calm) {
    this.mist -= dt;
    if (this.mist > 0) return;
    this.mist = 0.16;
    const { focus } = this.rig;
    const { r, g, b } = fog;
    this.haze.add({
      x: focus.x + spread(24), y: between(-0.6, 0.9), z: focus.z - 6 + spread(20),
      vx: spread(0.25) + 0.2, vz: 0.5, life: between(6, 9), size: 3.6, grow: 2.6,
      color: [r * 1.5, g * 1.5, b * 1.5], alpha: calm ? 0.05 : 0.11,
    });
  }

  #showWatch(dt) {
    this.watchLife = Math.max(0, this.watchLife - dt * 0.95);
    this.watch.visible = this.watchLife > 0;
    if (!this.watch.visible) return;
    const gone = 1 - this.watchLife;
    this.watch.position.copy(this.watchAt);
    this.watch.lookAt(this.rig.camera.position);
    this.watch.rotateZ(gone * gone * 7);
    this.watch.scale.setScalar(0.55 + 0.75 * smooth(gone * 3));
    this.watchSkin.uniforms.uOpacity.value = Math.min(1, this.watchLife * 2.2) * 0.9;
    this.watchSkin.uniforms.uTime.value += dt;
  }
}
