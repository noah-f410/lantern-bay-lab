import { AREAS, OBSTACLES } from './layout.js';
import { TAU, clamp, heading, turn } from '../core/math.js';

/** Room left between a body and whatever it walks around. */
const CLEAR = 0.15;
/** How far ahead a body notices something in its way. */
const LOOK = 1.6;

/** Keeps everyone on the stone and planks, and out of the props. */
export class Ground {
  constructor(areas = AREAS, obstacles = OBSTACLES) {
    this.areas = areas;
    this.obstacles = obstacles;
    this.grouped = new Map();
  }

  contains(x, z, inset = 0) {
    return this.areas.some(
      (area) =>
        x >= area.minX + inset &&
        x <= area.maxX - inset &&
        z >= area.minZ + inset &&
        z <= area.maxZ - inset,
    );
  }

  /** Moves a position to the nearest place a body of this radius can stand. */
  resolve(pos, radius) {
    for (let pass = 0; pass < 2; pass += 1) {
      for (const obstacle of this.obstacles) {
        const dx = pos.x - obstacle.x;
        const dz = pos.z - obstacle.z;
        const reach = obstacle.radius + radius;
        const distance = Math.hypot(dx, dz);
        if (distance >= reach) continue;
        const nx = distance > 1e-4 ? dx / distance : 1;
        const nz = distance > 1e-4 ? dz / distance : 0;
        pos.x = obstacle.x + nx * reach;
        pos.z = obstacle.z + nz * reach;
      }
      this.#clamp(pos, radius);
    }
    this.#free(pos, radius);
    return pos;
  }

  #touching(x, z, radius) {
    return this.obstacles.find((obstacle) => Math.hypot(x - obstacle.x, z - obstacle.z) < obstacle.radius + radius - 0.1);
  }

  /** Slides a body out from behind a prop that stands against an edge, where pushing straight back fails. */
  #free(pos, radius) {
    if (!this.#touching(pos.x, pos.z, radius)) return;
    for (let reach = 0.4; reach <= 3; reach += 0.4) {
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * TAU;
        const x = pos.x + Math.sin(a) * reach;
        const z = pos.z + Math.cos(a) * reach;
        if (!this.contains(x, z, radius) || this.#touching(x, z, radius)) continue;
        Object.assign(pos, { x, z });
        return;
      }
    }
  }

  #clamp(pos, inset) {
    if (this.contains(pos.x, pos.z, inset)) return;
    let best = null;
    for (const area of this.areas) {
      const x = clamp(pos.x, area.minX + inset, area.maxX - inset);
      const z = clamp(pos.z, area.minZ + inset, area.maxZ - inset);
      const distance = Math.hypot(pos.x - x, pos.z - z);
      if (!best || distance < best.distance) best = { x, z, distance };
    }
    pos.x = best.x;
    pos.z = best.z;
  }

  /** Props too close together for this body to pass between, taken as one. */
  #groups(radius) {
    if (!this.grouped.has(radius)) {
      const left = [...this.obstacles];
      const groups = [];
      while (left.length) {
        const group = [left.pop()];
        for (const member of group) {
          for (let i = left.length - 1; i >= 0; i -= 1) {
            const gap = Math.hypot(left[i].x - member.x, left[i].z - member.z) - left[i].radius - member.radius;
            if (gap < 2 * (radius + CLEAR)) group.push(...left.splice(i, 1));
          }
        }
        groups.push(group);
      }
      this.grouped.set(radius, groups);
    }
    return this.grouped.get(radius);
  }

  /** The nearest group of props standing in the way of a direction. */
  #blocking(pos, direction, radius, room) {
    let nearest = null;
    for (const group of this.#groups(radius)) {
      for (const obstacle of group) {
        const ox = obstacle.x - pos.x;
        const oz = obstacle.z - pos.z;
        const ahead = ox * direction.x + oz * direction.z;
        const reach = obstacle.radius + radius + CLEAR;
        if (ahead <= 0 || ahead > Math.min(reach + LOOK, room)) continue;
        if (Math.abs(oz * direction.x - ox * direction.z) >= reach) continue;
        if (!nearest || ahead < nearest.ahead) nearest = { ahead, group };
      }
    }
    return nearest?.group ?? null;
  }

  /**
   * Bends a wanted direction around whatever stands in the way, on a side with ground to walk on.
   * Room is how far there is to go, so nothing beyond the goal counts as in the way.
   */
  steer(pos, direction, radius, room = Infinity) {
    const group = this.#blocking(pos, direction, radius, room);
    if (!group) return direction;
    const wanted = heading(direction.x, direction.z);
    let left = null;
    let right = null;
    for (const obstacle of group) {
      const ox = obstacle.x - pos.x;
      const oz = obstacle.z - pos.z;
      if (ox * direction.x + oz * direction.z <= 0) continue;
      const reach = obstacle.radius + radius + CLEAR;
      const distance = Math.hypot(ox, oz);
      const middle = turn(wanted, heading(ox, oz));
      const half = distance > reach ? Math.asin(reach / distance) : Math.PI / 2;
      if (!left || middle + half > left.turn) left = { turn: middle + half, obstacle, reach, across: 1 };
      if (!right || middle - half < right.turn) right = { turn: middle - half, obstacle, reach, across: -1 };
    }
    const sides = [left, right].sort((a, b) => Math.abs(a.turn) - Math.abs(b.turn));
    // There has to be room to stand beside the widest point, not just to set off towards it.
    const open = sides.find(({ obstacle, reach, across }) =>
      this.contains(obstacle.x + direction.z * reach * across, obstacle.z - direction.x * reach * across, radius),
    );
    const way = wanted + (open ?? sides[0]).turn;
    return { x: Math.sin(way), z: Math.cos(way) };
  }

  /**
   * Direction to walk to reach a spot. The pier is only joined to the quay at one end, so
   * crossing between them goes through that join.
   */
  route(from, to, radius = 0.42) {
    const [quay, pier] = this.areas;
    const onPier = from.z < quay.minZ;
    const wantsPier = to.z < quay.minZ;
    let aim = to;
    if (pier && onPier !== wantsPier) {
      const lane = (pier.minX + pier.maxX) / 2;
      const lined = Math.abs(from.x - lane) < pier.maxX - lane - radius - 0.2;
      if (!lined || onPier) aim = { x: lane, z: onPier ? quay.minZ + 1.6 : quay.minZ + 1.2 };
      if (!onPier && !lined && Math.abs(from.z - aim.z) < 0.6) aim = { x: lane, z: from.z };
    }
    const dx = aim.x - from.x;
    const dz = aim.z - from.z;
    const length = Math.hypot(dx, dz);
    return length > 1e-4 ? { x: dx / length, z: dz / length } : { x: 0, z: 0 };
  }
}
