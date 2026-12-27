import { Euler, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const KEPT = ['position', 'normal', 'uv'];
const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const scale = new Vector3();
const noise = new ImprovedNoise();

/** Collects simple shapes per joint, then draws each joint as one mesh per material. */
export class RigBuilder {
  #parts = new Map();

  add(joint, material, geometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
    const shape = geometry.index ? geometry.clone() : mergeVertices(geometry);
    for (const name of Object.keys(shape.attributes)) {
      if (!KEPT.includes(name)) shape.deleteAttribute(name);
    }
    const stretch = Array.isArray(size) ? size : [size, size, size];
    matrix.compose(
      position.set(...at),
      rotation.setFromEuler(euler.set(...turn)),
      scale.set(...stretch),
    );
    shape.applyMatrix4(matrix);
    const key = `${joint}/${material}`;
    if (!this.#parts.has(key)) this.#parts.set(key, { joint, material, shapes: [] });
    this.#parts.get(key).shapes.push(shape);
    return this;
  }

  build(joints, palette) {
    for (const { joint, material, shapes } of this.#parts.values()) {
      const mesh = new Mesh(mergeGeometries(shapes), palette[material]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      joints[joint].add(mesh);
    }
  }
}

/** Averages normals where a wrapped surface meets itself, so no seam shows. */
export function sealSeams(geometry) {
  const { position: points, normal } = geometry.attributes;
  const groups = new Map();
  for (let i = 0; i < points.count; i += 1) {
    const key = [points.getX(i), points.getY(i), points.getZ(i)].map((n) => Math.round(n * 1e4)).join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const sum = new Vector3();
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    sum.set(0, 0, 0);
    for (const i of indices) sum.x += normal.getX(i), (sum.y += normal.getY(i)), (sum.z += normal.getZ(i));
    sum.normalize();
    for (const i of indices) normal.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return geometry;
}

/** Moves every vertex with a callback, then repairs the lighting. */
export function mould(geometry, reshape) {
  const points = geometry.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < points.count; i += 1) {
    v.fromBufferAttribute(points, i);
    reshape(v, i);
    points.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return sealSeams(geometry);
}

/** Pushes a surface in and out with layered noise so it stops looking machine-made. */
export function roughen(geometry, amount, frequency, seed = 0) {
  sealSeams(geometry);
  const normal = geometry.attributes.normal;
  return mould(geometry, (v, i) => {
    const x = v.x * frequency + seed;
    const y = v.y * frequency + seed * 0.7;
    const z = v.z * frequency - seed;
    const lift = noise.noise(x, y, z) + 0.45 * noise.noise(x * 2.3, y * 2.3, z * 2.3);
    v.x += normal.getX(i) * lift * amount;
    v.y += normal.getY(i) * lift * amount;
    v.z += normal.getZ(i) * lift * amount;
  });
}
