import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, createRandom, damp, dampAngle, heading } from '../core/math.js';
import { ball, hoop, rod, turned } from '../actors/shapes.js';
import { BRAZIERS, CLUTTER, GATE_POSTS, LAMP_POSTS, PIER, QUAY, SIGNAL_GUN, STATUE } from '../world/layout.js';
import { Flame } from './flame.js';

export const LIGHTHOUSE = new Vector3(39, 0, -4);
const LANTERN_ROOM = 22.6;

/** Gives a box or plane texture coordinates in metres, so stone keeps its size. */
function tile(geometry, metres, sizes) {
  const { uv, normal } = geometry.attributes;
  const [w, h, d] = sizes;
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const across = nx > 0.5 ? d : w;
    const along = ny > 0.5 ? d : h;
    uv.setXY(i, (uv.getX(i) * across) / metres, (uv.getY(i) * along) / metres);
  }
  return geometry;
}

const block = (w, h, d, metres = 2) => tile(new BoxGeometry(w, h, d), metres, [w, h, d]);

/** Standing water and grime across a surface, placed by position so it never repeats. */
function weather(material, puddles) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace;
        float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cloud(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y);
        }
        float blotch(vec2 p) { return cloud(p) * 0.55 + cloud(p * 2.3 + 9.0) * 0.3 + cloud(p * 5.1 + 3.0) * 0.15; }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float pool = smoothstep(0.54, 0.68, blotch(vPlace.xz * 0.24)) * ${puddles.toFixed(2)};
        float grime = blotch(vPlace.xz * 0.55 + 20.0);
        diffuseColor.rgb *= mix(0.62 + 0.55 * grime, 0.34, pool);
        roughnessFactor = mix(roughnessFactor * (0.62 + 0.3 * grime), 0.13, pool);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, pool * 0.94));`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Moonlight on standing water would otherwise burn out to white.
        reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.85));`,
      );
  };
  material.customProgramCacheKey = () => `weather/${puddles}`;
  return material;
}

export class Harbor {
  constructor(assets) {
    this.assets = assets;
    this.root = new Group();
    this.time = 0;
    this.random = createRandom(41);
    const surface = (slug, options = {}) =>
      new MeshStandardMaterial({
        map: assets.texture(slug, 'color'),
        normalMap: assets.texture(slug, 'normal'),
        roughnessMap: assets.texture(slug, 'arm'),
        aoMap: assets.texture(slug, 'arm'),
        ...options,
      });
    this.stuff = {
      cobbles: weather(surface('cobblestone_floor_08', { color: '#b9bfc6' }), 1),
      masonry: surface('medieval_blocks_05', { color: '#8f949a' }),
      plaster: surface('white_plaster_02', { color: '#c9c4b6' }),
      slates: surface('roof_slates_03', { color: '#8790a0' }),
      timber: surface('dark_wooden_planks', { color: '#a99c8c' }),
      deck: weather(surface('weathered_brown_planks', { color: '#9b938a' }), 0.55),
      rock: surface('seaside_rock', { color: '#8d8f8c' }),
      iron: new MeshStandardMaterial({ color: '#23272c', metalness: 0.85, roughness: 0.5 }),
      coal: new MeshStandardMaterial({ color: '#15110f', roughness: 0.95 }),
    };
    this.#ground();
    this.#pier();
    this.#fort();
    this.#town();
    this.#shore();
    this.#lighthouse();
    this.#props();
    this.#braziers();
    this.#lampPosts();
  }

  #put(object, x, y, z, { yaw = 0, scale = 1 } = {}) {
    object.position.set(x, y, z);
    object.rotation.y = yaw;
    if (Array.isArray(scale)) object.scale.set(...scale);
    else object.scale.setScalar(scale);
    this.root.add(object);
    return object;
  }

  #solid(geometry, material, x, y, z, options) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return this.#put(mesh, x, y, z, options);
  }

  #ground() {
    const { stuff } = this;
    const width = QUAY.maxX - QUAY.minX;
    const depth = QUAY.maxZ - QUAY.minZ;
    const middle = (QUAY.minZ + QUAY.maxZ) / 2;
    const top = tile(new PlaneGeometry(width, depth + 3).rotateX(-Math.PI / 2), 2.3, [width, 1, depth + 3]);
    this.#solid(top, stuff.cobbles, 0, 0, middle + 1.5).castShadow = false;
    this.#solid(block(width, 6, depth, 2.4), stuff.masonry, 0, -3.02, middle);

    // Coping stones along the water, each a little different.
    const stones = [];
    const line = (from, to, place) => {
      for (let at = from; at < to; ) {
        const long = Math.min(to - at, this.random.range(1.1, 1.7));
        stones.push({ ...place(at + long / 2), long: long - 0.03, lift: this.random.range(-0.02, 0.03) });
        at += long;
      }
    };
    line(QUAY.minX - 0.3, PIER.minX - 0.1, (x) => ({ x, z: QUAY.minZ - 0.08, yaw: 0 }));
    line(PIER.maxX + 0.1, QUAY.maxX + 0.3, (x) => ({ x, z: QUAY.minZ - 0.08, yaw: 0 }));
    line(QUAY.minZ + 0.3, QUAY.maxZ, (z) => ({ x: QUAY.minX - 0.08, z, yaw: Math.PI / 2 }));
    line(QUAY.minZ + 0.3, QUAY.maxZ, (z) => ({ x: QUAY.maxX + 0.08, z, yaw: Math.PI / 2 }));
    const coping = new InstancedMesh(block(1, 0.42, 0.62, 1.1), stuff.masonry, stones.length);
    const spot = new Object3D();
    stones.forEach(({ x, z, yaw, long, lift }, i) => {
      spot.position.set(x, 0.02 + lift, z);
      spot.rotation.set(0, yaw + lift * 0.6, 0);
      spot.scale.set(long, 1, 1);
      spot.updateMatrix();
      coping.setMatrixAt(i, spot.matrix);
    });
    coping.castShadow = true;
    coping.receiveShadow = true;
    this.root.add(coping);

    const bollard = turned([[0.2, 0], [0.19, 0.06], [0.13, 0.12], [0.12, 0.36], [0.2, 0.44], [0.21, 0.52], [0.13, 0.58], [0.01, 0.6]], 20);
    for (const x of [-20.5, -11.4, 11.2, 19]) this.#solid(bollard, stuff.iron, x, 0.02, QUAY.minZ + 0.02);
    for (const z of [-9, 1, 8]) {
      this.#solid(bollard, stuff.iron, QUAY.minX, 0.2, z);
      this.#solid(bollard, stuff.iron, QUAY.maxX, 0.2, z);
    }
  }

  #pier() {
    const { stuff, assets } = this;
    const width = PIER.maxX - PIER.minX;
    const from = PIER.minZ;
    const to = QUAY.minZ;
    const boards = [];
    for (let z = from; z < to; ) {
      const deep = Math.min(to - z, this.random.range(0.24, 0.31));
      const over = this.random.range(-0.02, 0.09);
      const board = block(width + over, 0.09, deep - 0.015, 1.9);
      const { uv } = board.attributes;
      const shift = this.random.next();
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) + shift, uv.getY(i) + shift * 7);
      board.rotateX(this.random.range(-0.012, 0.012)).translate(this.random.range(-0.03, 0.03), -0.05 + this.random.range(-0.008, 0.008), z + deep / 2);
      boards.push(board);
      z += deep;
    }
    this.#solid(mergeGeometries(boards), stuff.deck, 0, 0, 0);
    const sections = ['section_01', 'section_03', 'section_02', 'section_01', 'section_03'];
    sections.forEach((name, i) => {
      this.#put(assets.prop('modular_wooden_pier', name), 0, -2.86, -17.9 - i * 3.35, { yaw: i % 2 ? Math.PI : 0, scale: [1.92, 1, 1] });
    });
    const gate = this.#put(assets.prop('modular_wooden_pier', 'section_05'), 0, -2.9, -16.4, { scale: [1.66, 1.02, 1] });
    const lantern = this.#put(assets.prop('wooden_lantern_01'), 0.35, 2.86, -16.4, { yaw: 0.5, scale: 1.1 });
    // The gate gets its own materials, so it can fade without taking the rest of the pier with it.
    this.gate = { solid: 1, materials: [] };
    for (const part of [gate, lantern]) {
      part.traverse((node) => {
        if (!node.isMesh) return;
        node.material = node.material.clone();
        node.material.transparent = true;
        this.gate.materials.push(node.material);
      });
    }
  }

  /** Fades the gate while one of its posts stands between the camera and the keeper in play. */
  clearView(dt, eye, focus) {
    const dx = focus.x - eye.x;
    const dz = focus.z - eye.z;
    const length = dx * dx + dz * dz || 1;
    const blocked = GATE_POSTS.some(({ x, z }) => {
      const k = Math.min(1, Math.max(0, ((x - eye.x) * dx + (z - eye.z) * dz) / length));
      return Math.hypot(eye.x + dx * k - x, eye.z + dz * k - z) < 0.62;
    });
    const { gate } = this;
    gate.solid = damp(gate.solid, blocked ? 0.12 : 1, blocked ? 14 : 5, dt);
    for (const material of gate.materials) {
      material.opacity = gate.solid;
      material.depthWrite = gate.solid > 0.6;
    }
  }

  #fort() {
    const { assets, stuff } = this;
    const face = QUAY.maxZ + 1.45;
    const wall = (part, x, options = {}) => this.#put(assets.prop('modular_fort_01', part), x, 0, face, { yaw: -Math.PI / 2, ...options });
    wall('wall_thin_gate_01', 0);
    wall('wall_thin_straight_02', 11.1);
    wall('wall_thin_straight_01', -11.1);
    wall('wall_thin_straight_04', 22.2);
    wall('wall_thin_straight_04', -22.2);
    wall('wall_thin_straight_01', 33.2);
    this.#put(assets.prop('modular_fort_01', 'tower_round'), -34, -1.5, 15.5);
    this.#put(assets.prop('modular_fort_01', 'tower_round'), 45.5, -2, 19, { yaw: 1.2, scale: 0.9 });
    this.#put(assets.prop('large_castle_door'), 0, 0, face + 0.35, { yaw: Math.PI, scale: [1.75, 1.45, 1.4] });
    this.#solid(block(60, 0.5, 24, 3), stuff.masonry, 0, -0.27, QUAY.maxZ + 12);
    this.wallLamps = [-4.9, 4.9].map((x) => {
      this.#put(assets.prop('street_lamp_02'), x, 3.1, QUAY.maxZ + 0.35, { yaw: Math.PI });
      return this.#bulb(x, 3.98, QUAY.maxZ - 0.22, 0.09);
    });
  }

  #bulb(x, y, z, radius) {
    const material = new MeshBasicMaterial({ color: 0 });
    const bulb = new Mesh(ball(radius, 12, 10), material);
    this.#put(bulb, x, y, z);
    return { material, full: new Color('#ffb765').multiplyScalar(4.5), glow: 0 };
  }

  /** Houses stepping up the hill behind the wall, most of them with someone awake inside. */
  #town() {
    const { random, stuff } = this;
    const walls = [];
    const roofs = [];
    const beams = [];
    const panes = [];
    const place = (geometry, list, x, y, z, yaw) => list.push(geometry.rotateY(yaw).translate(x, y, z));
    for (let i = 0; i < 26; i += 1) {
      const row = Math.floor(i / 9);
      const x = -40 + (i % 9) * 10 + random.range(-2, 2) + row * 3;
      const z = 25 + row * 11 + random.range(-1.5, 1.5);
      const wide = random.range(6, 8.6);
      const deep = random.range(6, 8);
      const tall = random.range(8.5, 12) + row * 4.2;
      const yaw = random.range(-0.12, 0.12);
      place(block(wide, tall, deep, 3), walls, x, tall / 2, z, yaw);
      const roof = new CylinderGeometry(0.001, wide * 0.79, random.range(3.4, 4.8), 4, 1).rotateY(Math.PI / 4).scale(1, 1, deep / wide);
      roof.computeVertexNormals();
      place(tile(roof, 2.6, [wide * 2, 4.5, deep]), roofs, x, tall + 1.9, z, yaw);
      place(block(1, 3, 1, 2), walls, x + wide * 0.28, tall + 2.4, z + 0.5, yaw);
      for (const edge of [-1, 1]) place(block(0.24, tall, 0.24, 2), beams, x + edge * wide * 0.5, tall / 2, z - deep / 2, 0);
      place(block(wide + 0.3, 0.24, 0.2, 2), beams, x, tall - 2.8, z - deep / 2 - 0.02, yaw);
      for (let w = 0; w < 6; w += 1) {
        if (random.chance(0.42)) continue;
        const px = x + ((w % 3) - 1) * wide * 0.28;
        const py = tall - 1.5 - Math.floor(w / 3) * 2.7;
        place(new PlaneGeometry(0.85, 1.25).rotateY(Math.PI), panes, px, py, z - deep / 2 - 0.08, yaw);
      }
    }
    const plain = (list) => mergeGeometries(list.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry)));
    for (const [list, material] of [[walls, stuff.plaster], [roofs, stuff.slates], [beams, stuff.timber]]) {
      const mesh = new Mesh(plain(list), material);
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    this.panes = new MeshBasicMaterial({ color: new Color('#ffb55e').multiplyScalar(1.15) });
    this.root.add(new Mesh(plain(panes), this.panes));
  }

  #shore() {
    const { assets } = this;
    const rocks = [
      // East, under the lighthouse.
      ['rock_face_01', 33, -4.2, -13, -2.3, 2.6],
      ['rock_face_01', 45, -4.5, -15, 2.7, 2.9],
      ['rock_face_02', 30.5, -3.6, -6, -1.7, 3.2],
      ['rock_face_01', 31, -4, 5, -1.2, 2.3],
      ['rock_face_02', 38, -3.4, -14.5, 3.1, 3.6],
      ['boulder_01', 30, -2.8, -13.5, 0.6, 2.6],
      ['boulder_01', 48, -2.8, -8, 2.2, 3.6],
      ['rock_face_02', 32.2, -3.2, 0.5, -1.4, 2.5],
      ['rock_face_01', 32.4, -3.4, -2.5, -1.7, 1.5],
      ['boulder_01', 30.6, -2.4, -2.5, 1.1, 2.4],
      ['rock_moss_set_01', 33, -2.1, -18, 0.4, 1.5],
      ['rock_moss_set_02', 29.6, -2.1, 1, 1.8, 1.2],
      // West, below the round tower.
      ['rock_moss_set_01', -33, -2, -1, 1.2, 1.5],
      ['rock_moss_set_02', -30, -2, 6, 0.2, 1.4],
      ['boulder_01', -31, -2.4, 4.5, 1.4, 2.2],
      ['rock_face_01', -40, -4, 4, 0.9, 2.6],
      // Headlands closing the bay.
      ['rock_face_01', -62, -7, -22, 0.7, 7],
      ['rock_face_01', -72, -7, -44, 1, 9],
      ['rock_face_02', -56, -6, -8, 0.8, 8],
      ['rock_face_01', 70, -8, -42, -1, 9],
      ['rock_face_02', 62, -7, -28, -0.7, 9],
      ['rock_face_01', 82, -8, -62, -1.2, 10],
      ['rock_face_01', -84, -8, -70, 1.2, 10],
    ];
    for (const [name, x, y, z, yaw, scale] of rocks) this.#put(assets.prop(name), x, y, z, { yaw, scale });
    const { rock } = this.stuff;
    const { x, z } = LIGHTHOUSE;
    this.#solid(tile(new CylinderGeometry(8.5, 12, 7, 24, 1), 5, [40, 7, 40]), rock, x, -1.3, z);
    this.#solid(tile(new CylinderGeometry(5.6, 8.4, 1.6, 20, 1), 5, [30, 2, 30]), rock, x, 2.7, z);

    this.buoys = [
      { x: -15, z: -31, lean: 0 },
      { x: 17, z: -36, lean: 2 },
      { x: -27, z: -47, lean: 4 },
    ].map((buoy) => ({ ...buoy, model: this.#put(assets.prop('ocean_buoy'), buoy.x, -1.7, buoy.z, { yaw: buoy.lean }) }));
  }

  #lighthouse() {
    const { stuff, assets } = this;
    const { x, z } = LIGHTHOUSE;
    const base = 3.4;
    this.#solid(tile(turned([[3.5, 0], [3.5, 0.9], [3.05, 1.1], [2.55, 8], [2.2, 15.4], [2.15, 17.4]], 40), 3, [20, 17, 20]), stuff.plaster, x, base, z);
    for (const [y, radius] of [[1, 3.1], [6.2, 2.72], [11.4, 2.42]]) this.#solid(hoop(radius, 0.09, 40).rotateX(Math.PI / 2), stuff.iron, x, base + y, z);
    this.#solid(turned([[2.15, 0], [3.1, 0.55], [3.15, 0.75], [0.02, 0.76]], 40), stuff.iron, x, base + 17.2, z);
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * TAU;
      this.#solid(rod(0.035, 0.035, 1, 6), stuff.iron, x + Math.sin(a) * 3, base + 18.4, z + Math.cos(a) * 3);
    }
    for (const y of [18.4, 18.9]) this.#solid(hoop(3, 0.04, 40).rotateX(Math.PI / 2), stuff.iron, x, base + y, z);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU;
      this.#solid(rod(0.06, 0.06, 2.5, 6), stuff.iron, x + Math.sin(a) * 1.55, base + 19.2, z + Math.cos(a) * 1.55);
    }
    this.#solid(new ConeGeometry(2.1, 1.7, 32), stuff.iron, x, base + 21.3, z);
    this.#solid(ball(0.24), stuff.iron, x, base + 22.3, z);
    this.#put(assets.prop('large_castle_door'), x - 3.42, base - 0.05, z, { yaw: -Math.PI / 2, scale: [0.95, 0.9, 1] });

    this.lens = new MeshBasicMaterial({ color: 0 });
    this.#put(new Mesh(new SphereGeometry(0.85, 24, 18), this.lens), x, LANTERN_ROOM, z);
    this.beamMaterial = new ShaderMaterial({
      uniforms: { uGlow: { value: 0 } },
      vertexShader: `
        varying float vReach;
        varying vec3 vFacing;
        varying vec3 vSight;
        void main() {
          vReach = uv.y;
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          vFacing = normalize(normalMatrix * normal);
          vSight = -seen.xyz;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: `
        uniform float uGlow;
        varying float vReach;
        varying vec3 vFacing;
        varying vec3 vSight;
        void main() {
          float soft = pow(abs(dot(normalize(vFacing), normalize(vSight))), 1.6);
          float near = pow(vReach, 1.6);
          gl_FragColor = vec4(vec3(1.0, 0.84, 0.56), soft * near * uGlow * 0.34);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    // The cone's tip sits in the lantern room and its mouth reaches along +z.
    const cone = new CylinderGeometry(0.5, 7.5, 95, 40, 1, true).translate(0, -47.5, 0).rotateX(-Math.PI / 2);
    this.beam = new Group();
    this.beam.rotation.order = 'YXZ';
    const ahead = new Mesh(cone, this.beamMaterial);
    ahead.renderOrder = 7;
    this.beam.add(ahead);
    this.#put(this.beam, x, LANTERN_ROOM, z);
    this.beamHeading = 0;
    this.spot = new SpotLight('#ffdca6', 0, 0, 0.13, 0.5, 0);
    this.spot.position.set(x, LANTERN_ROOM, z);
    this.root.add(this.spot, this.spot.target);
  }

  #props() {
    const { assets, stuff } = this;
    for (const { model, part, x, y = 0, z, yaw = 0, scale = 1 } of CLUTTER) {
      this.#put(assets.prop(model, part), x, y, z, { yaw, scale });
    }
    this.#put(assets.prop('cannon_01'), SIGNAL_GUN.x, 0.02, SIGNAL_GUN.z, { yaw: SIGNAL_GUN.yaw });
    this.#solid(block(2.4, 0.28, 2.4, 1.6), stuff.masonry, STATUE.x, 0.14, STATUE.z);
    this.#solid(block(1.7, 1.25, 1.7, 1.6), stuff.masonry, STATUE.x, 0.9, STATUE.z);
    this.#solid(block(1.95, 0.16, 1.95, 1.6), stuff.masonry, STATUE.x, 1.6, STATUE.z);
    this.#put(assets.prop('bronze_whale_statue'), STATUE.x, 1.67, STATUE.z, { yaw: Math.PI - 0.5, scale: 2 });
  }

  #braziers() {
    const { assets, stuff } = this;
    const bars = [];
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * TAU;
      bars.push(rod(0.024, 0.024, 0.78, 6).rotateZ(-0.2).translate(0.56, 0.72, 0).rotateY(a));
    }
    for (const [y, radius] of [[0.36, 0.5], [0.72, 0.57], [1.1, 0.645]]) bars.push(hoop(radius, 0.026, 30).rotateX(Math.PI / 2).translate(0, y, 0));
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * TAU + 0.4;
      bars.push(rod(0.034, 0.034, 0.6, 6).rotateZ(0.25).translate(0.5, 0.2, 0).rotateY(a));
    }
    const basket = mergeGeometries(bars);
    const coals = [];
    for (let i = 0; i < 16; i += 1) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 16) * 0.44;
      coals.push(new BoxGeometry(0.2, 0.15, 0.17).rotateX(i).rotateY(i * 1.7).translate(Math.sin(a) * r, 0.62 + (i % 3) * 0.05, Math.cos(a) * r));
    }
    for (let i = 0; i < 5; i += 1) coals.push(rod(0.06, 0.05, 0.95, 7).rotateZ(1.05).rotateY(i * 1.26).translate(0, 0.86, 0));
    const fuel = mergeGeometries(coals);
    this.fires = BRAZIERS.map(({ x, z }, i) => {
      this.#put(assets.prop('stone_fire_pit'), x, 0.16, z, { yaw: i * 1.3, scale: 1.18 });
      this.#solid(basket, stuff.iron, x, 0, z);
      const material = stuff.coal.clone();
      material.emissive = new Color('#ff4a12');
      material.emissiveIntensity = 0;
      this.#solid(fuel, material, x, 0, z);
      const flames = [new Flame(1.25, 2.1, i), new Flame(0.8, 1.45, i + 5), new Flame(0.7, 1.2, i + 9)];
      flames.forEach((flame, k) => {
        flame.mesh.position.set(x + [0, 0.2, -0.22][k], 0.62, z + [0, 0.12, 0.1][k]);
        this.root.add(flame.mesh);
      });
      const light = new PointLight('#ff9448', 0, 30, 1.7);
      light.position.set(x, 1.9, z);
      this.root.add(light);
      return { x, z, material, flames, light, glow: 0, power: 0 };
    });
  }

  #lampPosts() {
    this.posts = LAMP_POSTS.map(({ x, z, brazier }, i) => {
      this.#put(this.assets.prop('street_lamp_01'), x, 0, z, { yaw: i * 0.7 });
      return { ...this.#bulb(x, 3.43, z, 0.075), brazier, late: 0.4 + ((i * 0.37) % 1) };
    });
  }

  /** Points the great lamp. The beam sweeps the bay until it finds something to hold. */
  #aimBeam(dt, lamp, held) {
    const { x, z } = LIGHTHOUSE;
    if (held) {
      this.beam.rotation.y = dampAngle(this.beam.rotation.y, heading(held.x - x, held.z - z), 2.4, dt);
      const flat = Math.hypot(held.x - x, held.z - z);
      this.beam.rotation.x = damp(this.beam.rotation.x, Math.atan2(LANTERN_ROOM - held.y, flat), 2.4, dt);
    } else {
      this.beam.rotation.y -= dt * 0.55;
      this.beam.rotation.x = damp(this.beam.rotation.x, 0.1, 1, dt);
    }
    this.beam.visible = lamp > 0.01;
    this.beamMaterial.uniforms.uGlow.value = lamp;
    this.lens.color.set('#ffd9a0').multiplyScalar(lamp * 9);
    const pitch = this.beam.rotation.x;
    this.spot.target.position.set(
      x + Math.sin(this.beam.rotation.y) * Math.cos(pitch) * 50,
      LANTERN_ROOM - Math.sin(pitch) * 50,
      z + Math.cos(this.beam.rotation.y) * Math.cos(pitch) * 50,
    );
    this.spot.intensity = lamp * 5;
  }

  /** state: braziers [{ glow, progress }], lamp glow, and where the beam should hold, if anywhere. */
  update(dt, { braziers, lamp, held }, water) {
    this.time += dt;
    const t = this.time;
    this.fires.forEach((fire, i) => {
      const { glow, progress } = braziers[i];
      const kindling = Math.max(glow, progress * 0.45);
      const flicker = 0.86 + 0.1 * Math.sin(t * 13 + i * 5) + 0.07 * Math.sin(t * 29 + i) + 0.05 * Math.sin(t * 7.3);
      fire.glow = kindling;
      fire.power = kindling * flicker;
      fire.light.intensity = fire.power * 62;
      fire.light.position.y = 1.85 + Math.sin(t * 9 + i) * 0.07;
      fire.material.emissiveIntensity = kindling * (2.4 + flicker);
      fire.flames.forEach((flame, k) => flame.update(dt * (1 + k * 0.13), Math.min(1, kindling * (k ? 0.75 : 1))));
    });
    for (const post of this.posts) {
      post.glow = damp(post.glow, braziers[post.brazier].glow > 0.55 ? 1 : 0, 3 * post.late, dt);
      const unsteady = post.glow < 0.9 ? 0.55 + 0.45 * Math.sin(t * 31 * post.late) : 1;
      post.material.color.copy(post.full).multiplyScalar(post.glow * unsteady);
    }
    for (const bulb of this.wallLamps) bulb.material.color.copy(bulb.full).multiplyScalar(0.75 + 0.06 * Math.sin(t * 11));
    this.#aimBeam(dt, lamp, held);
    for (const { model, x, z, lean } of this.buoys) {
      const y = water.heightAt(x, z);
      const slope = water.heightAt(x + 1.2, z) - water.heightAt(x - 1.2, z);
      model.position.y = y - 0.05;
      model.rotation.z = -slope * 0.5 + Math.sin(t * 0.8 + lean) * 0.06;
      model.rotation.x = Math.sin(t * 0.63 + lean * 2) * 0.07;
    }
  }
}
