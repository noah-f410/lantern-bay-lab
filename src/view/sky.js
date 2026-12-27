import { Color, DataUtils, DirectionalLight, FogExp2, PMREMGenerator, Vector3 } from 'three';
import { damp, heading, lerp } from '../core/math.js';

const MOODS = {
  night: { background: 0.2, environment: 0.42, moon: 2.1, moonColor: '#a8c4f2', fog: 0.0165, exposure: 1.05, tint: '#c3d2e2' },
  storm: { background: 0.17, environment: 0.4, moon: 2.3, moonColor: '#9cc3ee', fog: 0.0095, exposure: 1.05, tint: '#b4d2d6' },
  dawn: { background: 0.4, environment: 0.5, moon: 2.4, moonColor: '#ffb877', fog: 0.0065, exposure: 0.92, tint: '#fff0e0' },
};
const MOON_HEADING = Math.PI + 0.42;
const HEIGHT = { night: 0.62, dawn: 0.42 };
const BRIGHTEST = { night: 12, dawn: 2.2 };

/** Reads the brightest part of a sky and the colour along its horizon. */
function survey(texture) {
  const { data, width, height } = texture.image;
  const half = data instanceof Uint16Array;
  const read = (index) => (half ? DataUtils.fromHalfFloat(data[index]) : data[index]);
  let brightest = { value: -1, x: 0 };
  const horizon = [0, 0, 0];
  let samples = 0;
  const stride = Math.max(1, Math.floor(width / 512));
  for (let y = 0; y < height / 2; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const at = (y * width + x) * 4;
      const light = read(at) + read(at + 1) + read(at + 2);
      if (light > brightest.value) brightest = { value: light, x };
      if (y > height * 0.465 && y < height * 0.49) {
        for (let c = 0; c < 3; c += 1) horizon[c] += Math.min(4, read(at + c));
        samples += 1;
      }
    }
  }
  const around = ((brightest.x + 0.5) / width - 0.5) * Math.PI * 2;
  return {
    heading: heading(Math.cos(around), Math.sin(around)),
    horizon: new Color(...horizon.map((sum) => sum / samples)),
  };
}

/** Softens the sun or moon in the picture. The real light comes from a lamp, so this only stops glare. */
function soften(texture, most) {
  const { data } = texture.image;
  const half = data instanceof Uint16Array;
  const limit = half ? DataUtils.toHalfFloat(most) : most;
  for (let i = 0; i < data.length; i += 1) if (i % 4 !== 3 && data[i] > limit) data[i] = limit;
  texture.needsUpdate = true;
}

/** Sky, moonlight and fog. Turns each sky so its light comes from over the bay. */
export class Sky {
  constructor(renderer, scene, assets) {
    this.renderer = renderer;
    this.scene = scene;
    const pmrem = new PMREMGenerator(renderer);
    this.skies = Object.fromEntries(
      Object.entries(assets.skies).map(([name, texture]) => {
        const { heading: found, horizon } = survey(texture);
        soften(texture, BRIGHTEST[name]);
        return [name, { texture, horizon, turn: MOON_HEADING - found, light: pmrem.fromEquirectangular(texture).texture }];
      }),
    );
    pmrem.dispose();

    this.moon = new DirectionalLight('#ffffff', 1);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.035;
    Object.assign(this.moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 });
    scene.add(this.moon, this.moon.target);
    this.direction = new Vector3();
    scene.fog = new FogExp2('#000000', 0.015);
    this.power = 1;
    this.use('night');
  }

  use(mood, instantly = true) {
    this.mood = MOODS[mood];
    const name = mood === 'dawn' ? 'dawn' : 'night';
    this.sky = this.skies[name];
    this.scene.background = this.sky.texture;
    this.scene.environment = this.sky.light;
    this.scene.backgroundRotation.y = this.sky.turn;
    this.scene.environmentRotation.y = this.sky.turn;
    this.direction
      .set(Math.sin(MOON_HEADING), HEIGHT[name], Math.cos(MOON_HEADING))
      .normalize();
    this.moon.color.set(this.mood.moonColor);
    if (instantly) this.#settle(1);
  }

  #settle(k) {
    const { mood, scene } = this;
    this.power = lerp(this.power, mood.background, k);
    scene.backgroundIntensity = this.power;
    scene.environmentIntensity = lerp(scene.environmentIntensity, mood.environment, k);
    this.moon.intensity = lerp(this.moon.intensity, mood.moon, k);
    scene.fog.density = lerp(scene.fog.density, mood.fog, k);
    this.renderer.toneMappingExposure = lerp(this.renderer.toneMappingExposure, mood.exposure, k);
    scene.fog.color.copy(this.sky.horizon).multiply(new Color(mood.tint)).multiplyScalar(this.power);
  }

  /** Follows whoever the camera follows, so shadows stay sharp where they are looked at. */
  update(dt, focus) {
    this.#settle(1 - Math.exp(-0.9 * dt));
    this.moon.target.position.set(Math.round(focus.x), 0, Math.round(focus.z));
    this.moon.position.copy(this.moon.target.position).addScaledVector(this.direction, 55);
  }
}
