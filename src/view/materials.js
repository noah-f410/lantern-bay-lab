import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  Vector2,
} from 'three';

const WARDROBE = {
  oda: {
    coat: ['#c58526', 'caban'],
    under: ['#38424d', 'knitted_fleece'],
    trousers: ['#33363d', 'rough_linen'],
    trim: ['#6d4417', 'caban'],
    accent: ['#e6d3a4', 'rough_linen'],
    skin: '#b37b5b',
    hair: '#cfcbc0',
  },
  pell: {
    coat: ['#4a2b3e', 'caban'],
    under: ['#d9ceb9', 'rough_linen'],
    trousers: ['#2a2d38', 'rough_linen'],
    trim: ['#23151f', 'caban'],
    accent: ['#d5463a', 'knitted_fleece'],
    skin: '#e2b391',
    hair: '#8c4224',
  },
  suri: {
    coat: ['#e5dac2', 'knitted_fleece'],
    under: ['#8b7a5c', 'rough_linen'],
    trousers: ['#2b3f70', 'rough_linen'],
    trim: ['#bfae8b', 'knitted_fleece'],
    accent: ['#3f69c9', 'rough_linen'],
    skin: '#7d4f36',
    hair: '#1c1716',
  },
};

/** Adds a silhouette glow and a hit flash to one of three's built-in materials. */
function dress(material, { rim, strength, power = 3, key = 'dressed', extra = null }) {
  const uniforms = {
    uRim: { value: new Color(rim).multiplyScalar(strength) },
    uRimPower: { value: power },
    uFlash: { value: 0 },
    ...extra?.uniforms,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRim;
        uniform float uRimPower;
        uniform float uFlash;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float rimEdge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += uRim * pow(rimEdge, uRimPower);
        outgoingLight = mix(outgoingLight, vec3(1.15, 1.0, 0.82), uFlash * 0.5);
        #include <opaque_fragment>`,
      );
    extra?.patch(shader);
  };
  material.customProgramCacheKey = () => key;
  material.userData.uniforms = uniforms;
  return material;
}

const TUBE_PATCH = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vTube;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTube = uv;');
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform vec3 uRim;', 'uniform vec3 uRim;\nuniform float uCharge;\nvarying vec2 vTube;')
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 cell = vec2((vTube.x - 0.5) * 9.0, vTube.y * 2.1);
      float disc = length(vec2(abs(abs(cell.x) - 0.62), fract(cell.y) - 0.5));
      float cup = smoothstep(0.46, 0.4, disc);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.42, 0.4), cup * 0.8);
      diffuseColor.rgb *= 1.0 - 0.75 * smoothstep(0.26, 0.18, disc);`,
    )
    .replace(
      'outgoingLight += uRim * pow(rimEdge, uRimPower);',
      `outgoingLight += uRim * pow(rimEdge, uRimPower) * (1.0 + uCharge * 3.0);
      float vein = smoothstep(0.82, 1.0, sin(vTube.y * 5.0 - vTube.x * 12.0));
      outgoingLight += vec3(0.1, 0.95, 0.85) * vein * uCharge * 1.4;`,
    );
};

/** Every surface in the game. Textures are optional so the rules can run without a browser. */
export class Materials {
  #shared = new Map();

  constructor(assets = null) {
    this.assets = assets;
  }

  map(slug, kind, repeat = 1) {
    return this.assets?.texture(slug, kind, repeat) ?? null;
  }

  prop(name, part) {
    return this.assets?.prop(name, part) ?? null;
  }

  #once(key, make) {
    if (!this.#shared.has(key)) this.#shared.set(key, make());
    return this.#shared.get(key);
  }

  #worn(color, { weave = null, repeat = 3, rim = '#9dbfee', strength = 0.34, ...options } = {}) {
    return dress(
      new MeshStandardMaterial({
        color,
        roughness: 0.88,
        normalMap: weave ? this.map(weave, 'normal', repeat) : null,
        normalScale: new Vector2(0.7, 0.7),
        ...options,
      }),
      { rim, strength },
    );
  }

  keeper(id) {
    return this.#once(`keeper/${id}`, () => {
      const look = WARDROBE[id];
      const palette = {};
      for (const part of ['coat', 'under', 'trousers', 'trim', 'accent']) {
        const [color, weave] = look[part];
        palette[part] = this.#worn(color, { weave, side: DoubleSide });
      }
      palette.skin = this.#worn(look.skin, { roughness: 0.62 });
      palette.hair = this.#worn(look.hair, { roughness: 0.7 });
      palette.leather = this.#worn('#7d5a41', { weave: 'brown_leather', repeat: 2, roughness: 0.55 });
      palette.wood = this.#worn('#7a5636', { roughness: 0.7 });
      palette.brass = this.#worn('#d8a044', { metalness: 1, roughness: 0.28 });
      palette.iron = this.#worn('#5b636b', { metalness: 0.9, roughness: 0.42 });
      palette.eye = this.#worn('#120d0b', { roughness: 0.15, strength: 0 });
      palette.flame = this.glow('#ffb35a', 5);
      return palette;
    });
  }

  /** Wet black hide shared by everything that came in with the missing tide. */
  tar() {
    return dress(
      new MeshPhysicalMaterial({
        color: '#14252b',
        roughness: 0.36,
        clearcoat: 0.9,
        clearcoatRoughness: 0.2,
        normalMap: this.map('seaside_rock', 'normal', 2),
        normalScale: new Vector2(0.8, 0.8),
      }),
      { rim: '#38d9c9', strength: 0.5, power: 2.6 },
    );
  }

  arm() {
    return dress(
      new MeshPhysicalMaterial({
        color: '#1a2b31',
        roughness: 0.4,
        clearcoat: 0.9,
        clearcoatRoughness: 0.25,
        normalMap: this.map('seaside_rock', 'normal', 3),
        normalScale: new Vector2(0.9, 0.9),
      }),
      {
        rim: '#38d9c9',
        strength: 0.5,
        power: 2.4,
        key: 'arm',
        extra: { uniforms: { uCharge: { value: 0 } }, patch: TUBE_PATCH },
      },
    );
  }

  shell() {
    return dress(
      new MeshStandardMaterial({
        color: '#7f8984',
        map: this.map('coral_stone_wall', 'color', 2),
        normalMap: this.map('coral_stone_wall', 'normal', 2),
        roughness: 0.75,
        normalScale: new Vector2(1.2, 1.2),
      }),
      { rim: '#38d9c9', strength: 0.34 },
    );
  }

  brine() {
    return dress(
      new MeshPhysicalMaterial({
        color: '#0f4148',
        roughness: 0.14,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.93,
        side: DoubleSide,
        normalMap: this.map('seaside_rock', 'normal', 4),
      }),
      { rim: '#a8fff4', strength: 0.9, power: 1.8 },
    );
  }

  bone() {
    return this.#once('bone', () => this.#worn('#cfc9ae', { roughness: 0.5, rim: '#8ff0e4', strength: 0.25 }));
  }

  barnacle() {
    return this.#once('barnacle', () => this.#worn('#a9aa97', { roughness: 0.9, strength: 0.2 }));
  }

  driftwood() {
    return this.#once('driftwood', () =>
      this.#worn('#8d7d6a', { map: this.map('dark_wooden_planks', 'color'), roughness: 0.95 }),
    );
  }

  /** Light that blooms. Power above 1 pushes it past white. */
  glow(color, power = 3) {
    return this.#once(`glow/${color}/${power}`, () => this.lamp(color, power));
  }

  /** Like glow, but separate, so one owner can dim it alone. */
  lamp(color, power = 3) {
    const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) });
    material.userData.full = material.color.clone();
    return material;
  }

  eye() {
    return new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPain: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: `
        varying vec3 vPoint;
        varying vec3 vFacing;
        varying vec3 vSight;
        void main() {
          vPoint = normalize(position);
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          vFacing = normalize(normalMatrix * normal);
          vSight = -seen.xyz;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform float uPain;
        uniform float uFlash;
        varying vec3 vPoint;
        varying vec3 vFacing;
        varying vec3 vSight;
        void main() {
          float around = atan(vPoint.y, vPoint.x);
          float out_ = acos(clamp(vPoint.z, -1.0, 1.0));
          float slit = length(vec2(vPoint.x * 3.4, vPoint.y * 0.95));
          float fibre = 0.5 + 0.5 * sin(around * 38.0 + sin(out_ * 22.0 + uTime) * 1.6);
          float iris = smoothstep(0.86, 0.74, out_);
          vec3 cold = mix(vec3(0.02, 0.5, 0.47), vec3(0.55, 1.0, 0.9), fibre * 0.6);
          vec3 sore = mix(vec3(0.75, 0.16, 0.05), vec3(1.0, 0.72, 0.35), fibre * 0.6);
          vec3 lit = mix(cold, sore, uPain) * (1.15 + 0.35 * sin(uTime * 2.1)) * 1.9;
          vec3 white = vec3(0.09, 0.14, 0.14) * (0.6 + 0.4 * fibre);
          vec3 color = mix(white, lit, iris);
          color *= smoothstep(0.3, 0.42, slit);
          color *= 1.0 - 0.6 * smoothstep(0.62, 0.8, out_) * iris;
          vec3 glance = reflect(-normalize(vSight), normalize(vFacing));
          color += vec3(1.1) * pow(max(dot(glance, normalize(vec3(-0.35, 0.65, 0.65))), 0.0), 60.0);
          color = mix(color, vec3(2.2, 1.9, 1.6), uFlash * 0.6);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** A see-through figure made of lamplight: a keeper's own past. */
  ghost(color) {
    return new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color(color) },
        uOpacity: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vFacing;
        varying vec3 vSight;
        varying float vHeight;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec4 seen = viewMatrix * world;
          vHeight = world.y;
          vFacing = normalize(normalMatrix * normal);
          vSight = -seen.xyz;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec3 vFacing;
        varying vec3 vSight;
        varying float vHeight;
        void main() {
          float edge = 1.0 - abs(dot(normalize(vFacing), normalize(vSight)));
          float bands = 0.72 + 0.28 * sin(vHeight * 46.0 - uTime * 7.0);
          float light = (0.16 + 1.5 * pow(edge, 1.7)) * bands;
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.9, 0.7), 0.35) * light * 1.5, light * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
  }

  /** Ground marking that fills up until a heavy attack lands. */
  warning() {
    return new ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uFade: { value: 1 },
        uStrip: { value: 0 },
        uAspect: { value: 1 },
        uSafe: { value: 0 },
      },
      vertexShader: `
        varying vec2 vSpot;
        void main() {
          vSpot = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uProgress;
        uniform float uFade;
        uniform float uStrip;
        uniform float uAspect;
        uniform float uSafe;
        varying vec2 vSpot;
        void main() {
          vec2 p = vSpot * 2.0 - 1.0;
          float edge;
          float fill;
          if (uStrip > 0.5) {
            float ends = min(vSpot.y, 1.0 - vSpot.y) * uAspect;
            float sides = 1.0 - abs(p.x);
            edge = 1.0 - smoothstep(0.05, 0.11, min(sides, ends * 2.0));
            fill = step(abs(p.x), uProgress);
          } else {
            float r = length(p);
            if (r > 1.0) discard;
            edge = smoothstep(0.9, 0.95, r);
            fill = step(r, uProgress);
          }
          float late = smoothstep(0.6, 1.0, uProgress);
          vec3 color = mix(vec3(0.95, 0.42, 0.22), vec3(1.0, 0.16, 0.1), late);
          color = mix(color, vec3(1.0, 0.8, 0.42), uSafe);
          float alpha = (0.1 + edge * 0.75 + fill * (0.2 + 0.18 * late)) * uFade;
          gl_FragColor = vec4(color * (0.8 + edge * 1.3 + late * 0.5), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: DoubleSide,
    });
  }
}
