import { ACESFilmicToneMapping, Color, HemisphereLight, PCFShadowMap, PointLight, Scene, Vector3, WebGLRenderer } from 'three';
import { damp } from '../core/math.js';
import { WATER_LEVEL } from '../world/layout.js';
import { CameraRig } from './camera.js';
import { Effects } from './effects.js';
import { Harbor, LIGHTHOUSE } from './harbor.js';
import { Screen } from './screen.js';
import { Sky } from './sky.js';
import { Water } from './water.js';

const COLD = new Color('#3fe6d2');
const SORE = new Color('#ff8a3c');

/** Everything that is drawn. It watches a night being played and never changes it. */
export class Stage {
  constructor(canvas, assets, materials) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene = new Scene();
    this.sky = new Sky(this.renderer, this.scene, assets);
    this.water = new Water();
    this.harbor = new Harbor(assets);
    this.rig = new CameraRig();
    this.screen = new Screen(this.renderer, this.scene, this.rig.camera, (level) => this.#shadows(level.shadow));
    this.effects = new Effects(this, assets, materials);
    this.fill = new HemisphereLight('#7f9fc0', '#1b2024', 0.5);
    this.lantern = new PointLight('#ffb068', 0, 12, 1.7);
    this.eyeLight = new PointLight(COLD, 0, 60, 1.35);
    this.eyeLight.position.set(0, 4.4, -38.5);
    this.scene.add(this.water.mesh, this.harbor.root, this.fill, this.lantern, this.eyeLight);
    this.held = new Vector3();
    this.at = new Vector3();
    this.weather = 'night';
  }

  #shadows(size) {
    const { shadow } = this.sky.moon;
    if (shadow.mapSize.x === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  /** Builds every shader and uploads every model before play, so nothing stutters when it first appears. */
  async warm(game) {
    const { figures, heroes } = game;
    const extras = [
      ...['murkling', 'brinespit', 'wrackback'].map((kind) => figures.creature(kind)),
      ...heroes.map(({ def }) => figures.echo(def)),
      figures.bolt(),
      figures.glob(),
      figures.ring(),
      figures.flare(),
      figures.net(),
      figures.swell(),
      figures.shot(),
      figures.warning({ shape: 'circle', x: 0, z: -6 }),
    ];
    for (const { root } of extras) this.scene.add(root);
    this.rig.film('title');
    this.update(0.01, game);
    this.renderer.setRenderTarget(this.screen.composer.renderTarget1);
    await this.renderer.compileAsync(this.scene, this.rig.camera);
    this.renderer.setRenderTarget(null);
    this.draw(0);
    for (const figure of extras) figures.give(figure);
  }

  /** Shows a night. Anything left over from the last one is cleared away. */
  show(game) {
    this.effects.listen(game);
    this.scene.add(game.root);
    this.tide = WATER_LEVEL;
    this.setWeather('night');
  }

  setWeather(mood, instantly = true) {
    this.weather = mood;
    this.sky.use(mood, instantly);
  }

  resize(width, height) {
    this.screen.resize(width, height);
  }

  /** The water drops away before the Undertow wakes, and comes home when it is gone. */
  #moveTide(dt, game) {
    const { stage } = game.director;
    let level = WATER_LEVEL;
    if (game.outcome === 'won') level = -1.2;
    else if (stage === 'hush') level = game.undertow.phase === 'waking' ? -1.9 : -3.3;
    this.tide = damp(this.tide, level, stage === 'hush' && level < -3 ? 0.55 : 1.1, dt);
    this.water.mesh.position.y = this.tide;
    this.water.uniforms.uSwell.value = damp(this.water.uniforms.uSwell.value, game.undertow.visible ? 1.9 : 1, 0.7, dt);
  }

  #light(dt, game) {
    const pell = game.heroes[1];
    pell.figure.joints.muzzle.getWorldPosition(this.at);
    this.lantern.position.copy(this.at);
    this.lantern.intensity = damp(this.lantern.intensity, pell.standing ? 13 : 4, 6, dt);

    const { undertow } = game;
    const open = undertow.visible ? undertow.rise * undertow.lid * (1 - undertow.sink) : 0;
    this.eyeLight.intensity = damp(this.eyeLight.intensity, open * 120, 9, dt);
    this.eyeLight.color.lerpColors(COLD, SORE, undertow.pain);
  }

  /** Tells the water which lamps to reflect. */
  #reflect(game) {
    const { uLampAt, uLampColor } = this.water.uniforms;
    const set = (i, x, y, z, color, power) => {
      uLampAt.value[i].set(x, y, z);
      uLampColor.value[i].copy(color).multiplyScalar(power);
    };
    this.harbor.fires.forEach(({ x, z, light, power }, i) => set(i, x, 1.9, z, light.color, power * 1.5));
    set(3, LIGHTHOUSE.x, 22.6, LIGHTHOUSE.z, this.harbor.spot.color, game.lamp.glow * 7);
    set(4, 0, 4, -42, this.eyeLight.color, this.eyeLight.intensity * 0.022);
    const { flash } = this.effects;
    set(5, flash.position.x, flash.position.y, flash.position.z, flash.color, Math.min(4, flash.intensity * 0.02));
  }

  update(dt, game) {
    const { undertow, lamp } = game;
    const stormy = undertow.visible && undertow.phase !== 'gone';
    if (stormy && this.weather === 'night') this.setWeather('storm', false);
    this.rig.update(dt, game);
    this.sky.update(dt, this.rig.mode === 'play' ? this.rig.focus : game.active.pos);
    this.#moveTide(dt, game);
    const held = lamp.lit && undertow.visible ? this.held.copy(undertow.eye.aimPoint()) : null;
    this.harbor.update(dt, { braziers: game.braziers, lamp: lamp.glow, held }, this.water);
    this.harbor.clearView(dt, this.rig.camera.position, this.rig.mode === 'play' ? this.rig.focus : this.rig.camera.position);
    this.water.update(dt, this.sky, this.scene.fog);
    this.#light(dt, game);
    this.effects.update(dt, game, { rain: stormy ? 1 : 0, fog: this.scene.fog.color, calm: this.weather === 'dawn' });
    this.#reflect(game);
  }

  draw(dt) {
    this.screen.draw(dt);
  }
}
