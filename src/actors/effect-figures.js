import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { TAU, smooth } from '../core/math.js';
import { mould } from './rig.js';
import { ball } from './shapes.js';

const strip = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.5);
const disc = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** The marking on the ground before something lands there, or a lane that will stay clear. */
export class WarningFigure {
  constructor(materials) {
    this.kind = 'warning';
    this.material = materials.warning();
    this.root = new Mesh(disc, this.material);
    this.root.renderOrder = 2;
  }

  place({ shape, x, z, yaw = 0, radius = 1, length = 1, half = 1, safe = false }) {
    const long = shape === 'strip';
    this.root.geometry = long ? strip : disc;
    this.root.position.set(x, 0.035, z);
    this.root.rotation.y = yaw;
    this.root.scale.set(long ? half * 2 : radius, 1, long ? length : radius);
    this.material.uniforms.uStrip.value = long ? 1 : 0;
    this.material.uniforms.uAspect.value = long ? length / half : 1;
    this.material.uniforms.uSafe.value = safe ? 1 : 0;
    this.show(0, 0);
  }

  show(progress, fade) {
    this.material.uniforms.uProgress.value = progress;
    this.material.uniforms.uFade.value = fade;
  }
}

export class BoltFigure {
  constructor(materials) {
    this.kind = 'bolt';
    this.root = new Mesh(ball(0.075, 12, 10), materials.glow('#ff8a30', 3.2));
    this.root.scale.set(1, 1, 4.2);
  }
}

export class GlobFigure {
  constructor(materials) {
    this.kind = 'glob';
    this.root = new Mesh(ball(0.26, 16, 12), materials.glow('#4fe0cf', 2.2));
  }

  wobble(time) {
    const pulse = Math.sin(time * 26) * 0.14;
    this.root.scale.set(1 + pulse, 1 - pulse, 1 + pulse);
  }
}

/** The bell's ring: a bright wall of sound that widens and thins. */
export class RingFigure {
  constructor() {
    this.kind = 'ring';
    this.root = new Group();
    this.material = new ShaderMaterial({
      uniforms: { uFade: { value: 1 } },
      vertexShader: `
        varying vec2 vSpot;
        void main() {
          vSpot = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uFade;
        varying vec2 vSpot;
        void main() {
          float low = pow(1.0 - vSpot.y, 2.2);
          float ripple = 0.65 + 0.35 * sin(vSpot.y * 34.0);
          gl_FragColor = vec4(vec3(1.0, 0.74, 0.34) * (0.6 + low * 2.4), low * ripple * uFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    const wall = new Mesh(new CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0), this.material);
    this.root.add(wall);
  }

  set(radius, fade) {
    this.root.scale.set(radius, 0.5 + 0.9 * fade, radius);
    this.material.uniforms.uFade.value = fade;
  }
}

/** Ground that has been set alight by a flare. */
export class FlareFigure {
  constructor(materials) {
    this.kind = 'flare';
    this.root = new Group();
    this.spark = new Mesh(ball(0.14, 12, 10), materials.glow('#ff9a45', 8));
    this.material = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
      vertexShader: `
        varying vec2 vSpot;
        void main() {
          vSpot = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform float uFade;
        varying vec2 vSpot;
        void main() {
          float r = length(vSpot);
          if (r > 1.0) discard;
          float a = atan(vSpot.y, vSpot.x);
          float lick = sin(a * 7.0 + uTime * 2.4) * 0.5 + sin(a * 13.0 - uTime * 3.7) * 0.3;
          float body = smoothstep(1.0, 0.55, r + lick * 0.09);
          float rim = smoothstep(0.7, 0.92, r + lick * 0.05) * smoothstep(1.0, 0.95, r);
          float ember = 0.5 + 0.5 * sin(r * 26.0 - uTime * 6.0 + lick * 3.0);
          vec3 color = mix(vec3(1.0, 0.28, 0.06), vec3(1.0, 0.75, 0.3), ember * body);
          gl_FragColor = vec4(color * (0.7 + rim * 2.2), (body * 0.42 + rim * 0.8) * uFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.pool = new Mesh(disc, this.material);
    this.pool.position.y = 0.05;
    this.pool.renderOrder = 3;
    this.root.add(this.spark, this.pool);
  }
}

function netGeometry() {
  const points = [];
  const at = (r, a) => [Math.sin(a) * r, -0.16 * r * r, Math.cos(a) * r];
  for (let ring = 1; ring <= 5; ring += 1) {
    for (let i = 0; i < 20; i += 1) {
      const r = ring / 5;
      const a = (i / 20) * TAU;
      points.push(...at(r, a), ...at(r, a + TAU / 20));
      points.push(...at(r, a), ...at((ring - 1) / 5, a + (ring % 2 ? TAU / 40 : -TAU / 40)));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return geometry;
}

export class NetFigure {
  constructor() {
    this.kind = 'net';
    this.root = new Group();
    this.material = new LineBasicMaterial({ color: '#f1e2ba', transparent: true });
    this.lines = new LineSegments(netGeometry(), this.material);
    this.root.add(this.lines);
  }
}

/** A wall of water with gaps in it. */
export class SwellFigure {
  constructor(materials) {
    this.kind = 'swell';
    this.root = new Group();
    this.skin = materials.brine();
    const wave = mould(new PlaneGeometry(1, 1, 26, 18), (v) => {
      const up = v.y + 0.5;
      const x = v.x;
      const lip = Math.sin(x * 40) * 0.05 + Math.sin(x * 97 + 1) * 0.03;
      v.y = Math.sin(up * Math.PI * 0.86) * (1.75 + lip);
      v.z = 0.9 - up * 2.5 + Math.sin(up * Math.PI) * 0.35;
    });
    this.parts = [0, 1, 2].map(() => {
      const mesh = new Mesh(wave, this.skin);
      this.root.add(mesh);
      return mesh;
    });
  }

  /** spans is a list of [from, to] across x. */
  set(spans, z, height) {
    this.root.position.z = z;
    this.parts.forEach((part, i) => {
      const span = spans[i];
      part.visible = Boolean(span) && span[1] - span[0] > 0.2;
      if (!part.visible) return;
      part.position.set((span[0] + span[1]) / 2, -0.12, 0);
      part.scale.set(span[1] - span[0], smooth(height), 1);
    });
  }
}

/** The signal gun's last shot. */
export class ShotFigure {
  constructor(materials) {
    this.kind = 'shot';
    this.root = new Mesh(ball(0.3, 18, 14), materials.glow('#ffd08a', 9));
  }
}
