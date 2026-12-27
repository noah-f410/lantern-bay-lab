import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import { TAU, createRandom } from '../core/math.js';
import { PIER, QUAY } from '../world/layout.js';

export const LAMPS = 6;

/** Direction, length and height of each long wave. The shader and the buoys share these. */
const WAVES = [
  [0.2, 0.98, 21, 0.13],
  [-0.55, 0.83, 13, 0.08],
  [0.84, 0.54, 8.5, 0.045],
  [-0.9, 0.2, 5.6, 0.025],
];

/** Small ripples that tile, built from waves that fit the square a whole number of times. */
function rippleTexture(size = 256) {
  const random = createRandom(77);
  const waves = Array.from({ length: 34 }, () => {
    const fx = Math.round(random.range(-11, 11));
    const fy = Math.round(random.range(-11, 11));
    const frequency = Math.hypot(fx, fy) || 1;
    return { fx, fy, height: 1 / frequency ** 1.15, shift: random.range(0, TAU) };
  }).filter(({ fx, fy }) => fx || fy);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sx = 0;
      let sy = 0;
      for (const { fx, fy, height, shift } of waves) {
        const slope = Math.cos(TAU * ((fx * x + fy * y) / size) + shift) * height;
        sx += slope * fx;
        sy += slope * fy;
      }
      const nx = -sx * 0.16;
      const ny = -sy * 0.16;
      const length = Math.hypot(nx, ny, 1);
      data.set([(nx / length + 1) * 127.5, (ny / length + 1) * 127.5, 255 / length, 255], (y * size + x) * 4);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export class Water {
  constructor() {
    const box = ({ minX, maxX, minZ, maxZ }) => new Vector4((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, (maxZ - minZ) / 2);
    this.uniforms = {
      uTime: { value: 0 },
      uSwell: { value: 1 },
      uWaves: { value: WAVES.map((wave) => new Vector4(...wave)) },
      uRipple: { value: rippleTexture() },
      uSky: { value: null },
      uSkyTurn: { value: new Matrix3() },
      uSkyPower: { value: 0.2 },
      uDeep: { value: new Color('#03161c') },
      uShallow: { value: new Color('#0a3a3e') },
      uFogColor: { value: new Color() },
      uFogDensity: { value: 0.015 },
      uMoon: { value: new Vector3() },
      uMoonColor: { value: new Color() },
      uQuay: { value: box(QUAY) },
      uPier: { value: box(PIER) },
      uLampAt: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
      uLampColor: { value: Array.from({ length: LAMPS }, () => new Color(0)) },
    };
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uSwell;
        uniform vec4 uWaves[4];
        varying vec3 vWorld;
        varying vec2 vSlope;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec2 slope = vec2(0.0);
          float lift = 0.0;
          for (int i = 0; i < 4; i++) {
            vec4 wave = uWaves[i];
            float k = 6.28318 / wave.z;
            float phase = dot(wave.xy, world.xz) * k - uTime * sqrt(9.8 * k) * 0.8;
            lift += sin(phase) * wave.w;
            slope += wave.xy * cos(phase) * wave.w * k;
          }
          world.y += lift * uSwell;
          vSlope = slope * uSwell;
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uRipple;
        uniform sampler2D uSky;
        uniform mat3 uSkyTurn;
        uniform float uSkyPower;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uMoon;
        uniform vec3 uMoonColor;
        uniform vec4 uQuay;
        uniform vec4 uPier;
        uniform vec3 uLampAt[${LAMPS}];
        uniform vec3 uLampColor[${LAMPS}];
        varying vec3 vWorld;
        varying vec2 vSlope;

        vec3 skyAt(vec3 direction) {
          vec3 d = uSkyTurn * direction;
          vec2 spot = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          return min(textureLod(uSky, spot, 0.0).rgb, vec3(9.0)) * uSkyPower;
        }

        float edge(vec2 p, vec4 box) {
          vec2 q = abs(p - box.xy) - box.zw;
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        }

        void main() {
          vec2 p = vWorld.xz;
          vec3 toEye = cameraPosition - vWorld;
          float distance_ = length(toEye);
          vec3 view = toEye / distance_;
          float calm = 1.0 / (1.0 + distance_ * 0.018);
          vec2 a = texture2D(uRipple, p * 0.07 + uTime * vec2(0.011, 0.017)).xy * 2.0 - 1.0;
          vec2 b = texture2D(uRipple, p.yx * 0.19 - uTime * vec2(0.023, 0.013)).xy * 2.0 - 1.0;
          vec2 tilt = -vSlope + (a * 0.75 + b * 0.5) * calm;
          vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));

          float facing = max(dot(n, view), 0.0);
          float fresnel = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
          vec3 bounce = reflect(-view, n);
          bounce.y = abs(bounce.y);
          vec3 body = mix(uDeep, uShallow, 0.25 + 0.5 * smoothstep(-0.2, 0.35, a.x + b.y));
          vec3 color = mix(body, skyAt(bounce), fresnel);

          vec3 halfway = normalize(uMoon + view);
          color += uMoonColor * pow(max(dot(n, halfway), 0.0), 420.0) * 2.6;

          for (int i = 0; i < ${LAMPS}; i++) {
            vec3 toLamp = uLampAt[i] - vWorld;
            float far = length(toLamp);
            vec3 way = toLamp / far;
            float glint = pow(max(dot(n, normalize(way + view)), 0.0), 130.0);
            color += uLampColor[i] * (glint * 7.0 + 0.018 * max(dot(n, way), 0.0)) / (1.0 + far * far * 0.012);
          }

          float shore = min(edge(p, uQuay), edge(p, uPier) + 0.35);
          float churn = a.x * 0.8 + b.x * 0.9;
          float lap = sin(uTime * 1.1 - shore * 3.2 + churn * 2.2) * 0.5 + 0.5;
          float foam = smoothstep(1.7, 0.1, shore + churn * 1.1) * (0.35 + 0.65 * lap);
          foam += smoothstep(0.62, 0.95, a.y + b.x) * 0.1 * calm;
          color = mix(color, vec3(0.62, 0.74, 0.76) * (0.1 + uSkyPower), clamp(foam, 0.0, 0.75));

          float fog = 1.0 - exp(-pow(uFogDensity * distance_, 2.0));
          gl_FragColor = vec4(mix(color, uFogColor, fog), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new PlaneGeometry(460, 460, 180, 180).rotateX(-Math.PI / 2), material);
    this.mesh.position.set(0, -1.7, -40);
    this.time = 0;
    this.turned = new Matrix4();
  }

  /** Height of the long waves at a spot, for anything that floats. */
  heightAt(x, z) {
    let lift = 0;
    for (const [dx, dz, length, height] of WAVES) {
      const k = TAU / length;
      lift += Math.sin((dx * x + dz * z) * k - this.time * Math.sqrt(9.8 * k) * 0.8) * height;
    }
    return this.mesh.position.y + lift * this.uniforms.uSwell.value;
  }

  update(dt, sky, fog) {
    this.time += dt;
    const { uniforms } = this;
    uniforms.uTime.value = this.time;
    uniforms.uSky.value = sky.sky.texture;
    uniforms.uSkyTurn.value.setFromMatrix4(this.turned.makeRotationY(-sky.sky.turn));
    uniforms.uSkyPower.value = sky.power;
    uniforms.uFogColor.value.copy(fog.color);
    uniforms.uFogDensity.value = fog.density;
    uniforms.uMoon.value.copy(sky.direction);
    uniforms.uMoonColor.value.copy(sky.moon.color).multiplyScalar(sky.moon.intensity);
  }
}
