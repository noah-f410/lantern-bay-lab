import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import { TAU } from '../core/math.js';

/** A tapering arm bent each frame along a curve described by its climb angle. */
export class Tentacle {
  constructor({ length, radius, material, rings = 34, sides = 12 }) {
    this.length = length;
    this.radius = radius;
    this.rings = rings;
    this.sides = sides;
    this.spine = Array.from({ length: rings + 1 }, () => new Vector3());

    const count = (rings + 1) * (sides + 1);
    const uv = new Float32Array(count * 2);
    const index = [];
    for (let i = 0; i <= rings; i += 1) {
      for (let k = 0; k <= sides; k += 1) {
        const at = i * (sides + 1) + k;
        uv[at * 2] = k / sides;
        uv[at * 2 + 1] = (i / rings) * length;
        if (i === rings || k === sides) continue;
        const next = at + sides + 1;
        index.push(at, next, at + 1, at + 1, next, next + 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  /**
   * climb(s) is the angle above the horizon at s (0 root, 1 tip); the arm reaches along +z.
   * sway(s) turns it sideways. floor(z) is the lowest height allowed at that reach.
   */
  shape(climb, sway = null, floor = null) {
    const { position, normal } = this.mesh.geometry.attributes;
    const step = this.length / this.rings;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i <= this.rings; i += 1) {
      const s = i / this.rings;
      const angle = climb(s);
      const side = sway ? sway(s) : 0;
      const flat = Math.cos(angle);
      const dx = flat * Math.sin(side);
      const dy = Math.sin(angle);
      const dz = flat * Math.cos(side);
      if (i > 0) {
        x += dx * step;
        y += dy * step;
        z += dz * step;
      }
      const thick = this.radius * (0.1 + 0.9 * (1 - s) ** 0.72);
      if (floor) y = Math.max(y, floor(z) + thick * 0.8);
      this.spine[i].set(x, y, z);
      // Across the arm, then up out of its back.
      const ax = Math.cos(side);
      const az = -Math.sin(side);
      const ux = -Math.sin(angle) * Math.sin(side);
      const uy = Math.cos(angle);
      const uz = -Math.sin(angle) * Math.cos(side);
      for (let k = 0; k <= this.sides; k += 1) {
        const a = (k / this.sides) * TAU;
        const c = Math.cos(a);
        const n = Math.sin(a);
        const nx = ux * c + ax * n;
        const ny = uy * c;
        const nz = uz * c + az * n;
        const at = i * (this.sides + 1) + k;
        position.setXYZ(at, x + nx * thick, y + ny * thick, z + nz * thick);
        normal.setXYZ(at, nx, ny, nz);
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }
}
