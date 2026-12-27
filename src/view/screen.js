import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Darkened corners, flashes, fades, and the pull across the picture while the watch turns back. */
const LENS = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uTurn: { value: 0 },
    uAspect: { value: 1 },
    uBlaze: { value: 0 },
    uVeil: { value: 0 },
  },
  vertexShader: `
    varying vec2 vSpot;
    void main() {
      vSpot = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uTurn;
    uniform float uAspect;
    uniform float uBlaze;
    uniform float uVeil;
    varying vec2 vSpot;
    void main() {
      vec2 p = vSpot - 0.5;
      float r = length(p * vec2(uAspect, 1.0));
      vec3 color;
      if (uTurn > 0.001) {
        float wave = sin(r * 26.0 + uTime * 15.0) * 0.012 * uTurn;
        float twist = uTurn * 0.22 * exp(-r * 3.2);
        float s = sin(twist);
        float c = cos(twist);
        vec2 q = vec2(p.x * uAspect, p.y);
        q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * (1.0 - wave);
        vec2 at = vec2(q.x / uAspect, q.y) + 0.5;
        vec2 split = p * 0.022 * uTurn;
        color = vec3(texture2D(tDiffuse, at + split).r, texture2D(tDiffuse, at).g, texture2D(tDiffuse, at - split).b);
        float grey = dot(color, vec3(0.3, 0.55, 0.15));
        color = mix(color, grey * vec3(1.18, 1.0, 0.72), uTurn * 0.72);
      } else {
        color = texture2D(tDiffuse, vSpot).rgb;
      }
      float corner = smoothstep(0.35, 1.05, r);
      color = color * (1.0 - corner * 0.55) + vec3(1.0, 0.86, 0.62) * uBlaze * uBlaze * 3.0;
      gl_FragColor = vec4(color * (1.0 - uVeil), 1.0);
    }`,
};

const LEVELS = {
  low: { density: 0.75, samples: 0, bloom: false, shadow: 1024 },
  medium: { density: 1, samples: 4, bloom: true, shadow: 2048 },
  high: { density: 1.75, samples: 4, bloom: true, shadow: 2048 },
};

/** Draws the scene with glow and lens effects, and lowers resolution when frames run long. */
export class Screen {
  constructor(renderer, scene, camera, onLevel) {
    this.renderer = renderer;
    this.onLevel = onLevel;
    this.scene = scene;
    this.camera = camera;
    this.size = new Vector2(1, 1);
    this.scale = 1;
    this.pace = 1 / 60;
    this.patience = 2;
    this.turn = 0;
    this.glare = 0;
    this.veil = 0;
    this.adaptive = true;
    this.lens = new ShaderPass(LENS);
    this.output = new OutputPass();
    this.setQuality('auto');
  }

  get level() {
    return LEVELS[this.quality === 'auto' ? this.automatic : this.quality];
  }

  setQuality(quality) {
    this.quality = quality;
    this.automatic ??= 'medium';
    this.scale = 1;
    this.#build();
  }

  #build() {
    const { level, renderer, scene, camera } = this;
    this.composer?.dispose();
    this.bloom?.dispose();
    const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: level.samples });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = level.bloom ? new UnrealBloomPass(new Vector2(4, 4), 0.42, 0.55, 0.92) : null;
    if (this.bloom) this.composer.addPass(this.bloom);
    this.composer.addPass(this.lens);
    this.composer.addPass(this.output);
    this.onLevel(level);
    this.resize(this.size.x, this.size.y);
  }

  resize(width, height) {
    this.size.set(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.lens.uniforms.uAspect.value = width / height;
    this.#fit();
  }

  #fit() {
    const density = Math.min(window.devicePixelRatio || 1, this.level.density) * this.scale;
    this.renderer.setPixelRatio(density);
    this.renderer.setSize(this.size.x, this.size.y, false);
    this.composer.setPixelRatio(density);
    this.composer.setSize(this.size.x, this.size.y);
    this.lines = this.size.y * density;
  }

  /** Watches the time between frames and trades sharpness for smoothness when it has to. */
  #adapt(dt) {
    if (dt > 0.25) return;
    this.pace += (dt - this.pace) * 0.04;
    this.patience -= dt;
    if (this.patience > 0) return;
    this.patience = 1.5;
    if (this.pace > 1 / 42 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale - 0.12);
      this.#fit();
    } else if (this.pace > 1 / 30 && this.quality === 'auto' && this.automatic !== 'low') {
      this.automatic = 'low';
      this.setQuality('auto');
    } else if (this.pace < 1 / 57 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.06);
      this.#fit();
    }
  }

  /** Washes the picture out for a moment. */
  blaze(amount) {
    this.glare = Math.max(this.glare, amount);
  }

  draw(dt) {
    if (this.adaptive) this.#adapt(dt);
    this.glare = Math.max(0, this.glare - dt * 0.9);
    this.turn = Math.max(0, this.turn - dt * 1.05);
    this.lens.uniforms.uTime.value += dt;
    this.lens.uniforms.uTurn.value = this.turn * this.turn * (3 - 2 * this.turn);
    this.lens.uniforms.uBlaze.value = this.glare;
    this.lens.uniforms.uVeil.value = this.veil;
    this.composer.render(dt);
  }
}
