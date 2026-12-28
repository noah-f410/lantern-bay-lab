import {
  Box3,
  EquirectangularReflectionMapping,
  Group,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const ROOT = `${import.meta.env.BASE_URL}assets`;

const MODELS = [
  'Lantern_01',
  'boulder_01',
  'bronze_whale_statue',
  'cannon_01',
  'dutch_ship_medium',
  'fishermans_hat',
  'large_castle_door',
  'modular_fort_01',
  'modular_wooden_pier',
  'ocean_buoy',
  'pocket_watch',
  'rock_face_01',
  'rock_face_02',
  'rock_moss_set_01',
  'rock_moss_set_02',
  'stone_fire_pit',
  'street_lamp_01',
  'street_lamp_02',
  'wooden_barrels_01',
  'wooden_bucket_01',
  'wooden_crate_01',
  'wooden_lantern_01',
];

const FULL = ['color', 'normal', 'arm'];
const TEXTURES = {
  cobblestone_floor_08: FULL,
  medieval_blocks_05: FULL,
  white_plaster_02: FULL,
  roof_slates_03: FULL,
  dark_wooden_planks: FULL,
  weathered_brown_planks: FULL,
  seaside_rock: FULL,
  coral_stone_wall: FULL,
  caban: ['normal'],
  rough_linen: ['normal'],
  knitted_fleece: ['normal'],
  brown_leather: ['color', 'normal'],
};

/** Loads the Poly Haven models, materials and skies once and hands out copies. */
export class Assets {
  #models = new Map();
  #parts = new Map();
  #textures = new Map();
  #tiled = new Map();
  skies = {};

  async load(onProgress) {
    const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const images = new TextureLoader();
    const hdr = new HDRLoader();
    const jobs = [
      ...MODELS.map((name) => async () => {
        const { scene } = await gltf.loadAsync(`${ROOT}/models/${name}.glb`);
        this.#prepare(scene);
        this.#models.set(name, scene);
      }),
      ...Object.entries(TEXTURES).flatMap(([slug, maps]) =>
        maps.map((map) => async () => {
          const texture = await images.loadAsync(`${ROOT}/textures/${slug}/${map}.webp`);
          texture.wrapS = RepeatWrapping;
          texture.wrapT = RepeatWrapping;
          texture.anisotropy = 8;
          if (map === 'color') texture.colorSpace = SRGBColorSpace;
          this.#textures.set(`${slug}/${map}`, texture);
        }),
      ),
      ...['night', 'dawn'].map((name) => async () => {
        const sky = await hdr.loadAsync(`${ROOT}/sky/${name}.hdr`);
        sky.mapping = EquirectangularReflectionMapping;
        this.skies[name] = sky;
      }),
    ];
    let finished = 0;
    await Promise.all(
      jobs.map(async (job) => {
        await job();
        finished += 1;
        onProgress?.(finished / jobs.length);
      }),
    );
  }

  #prepare(scene) {
    scene.traverse((node) => {
      if (!node.isMesh) return;
      const { material } = node;
      const glass = material.transparent;
      node.castShadow = !glass;
      node.receiveShadow = !glass;
      if (glass) material.depthWrite = false;
      // The lantern's solid brass is marked as letting light through, and three.js draws the whole scene again for that.
      if (material.transmission) material.transmission = 0;
    });
  }

  texture(slug, map, repeat = 1) {
    const base = this.#textures.get(`${slug}/${map}`);
    if (!base || repeat === 1) return base ?? null;
    const key = `${slug}/${map}/${repeat}`;
    if (!this.#tiled.has(key)) {
      const copy = base.clone();
      copy.repeat.set(repeat, repeat);
      this.#tiled.set(key, copy);
    }
    return this.#tiled.get(key);
  }

  /** A whole model, or one piece of a modular set centred on its own footprint. */
  prop(name, part = null) {
    const model = this.#models.get(name);
    if (!model) return null;
    // Some models have bones, and a plain copy would stay tied to the original's.
    if (!part) return clone(model);
    const key = `${name}/${part}`;
    if (!this.#parts.has(key)) {
      const node = model.getObjectByName(`${name}_${part}`);
      if (!node) throw new Error(`${name} has no part called ${part}`);
      const piece = node.clone(true);
      const holder = new Group();
      holder.add(piece);
      holder.updateMatrixWorld(true);
      const centre = new Box3().setFromObject(holder).getCenter(new Vector3());
      piece.position.x -= centre.x;
      piece.position.z -= centre.z;
      this.#parts.set(key, holder);
    }
    return this.#parts.get(key).clone(true);
  }
}
