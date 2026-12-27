import {
  CapsuleGeometry,
  CylinderGeometry,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { TAU } from '../core/math.js';

export const ball = (radius, across = 18, down = 14) => new SphereGeometry(radius, across, down);

export const pill = (radius, length, sides = 14) => new CapsuleGeometry(radius, length, 5, sides);

export const rod = (bottom, top, length, sides = 14) =>
  new CylinderGeometry(top, bottom, length, sides, 1);

/** A ring lying flat once turned a quarter about x. */
export const hoop = (radius, thickness, around = 28) =>
  new TorusGeometry(radius, thickness, 8, around);

/** A shape spun around the vertical axis from [radius, height] points, bottom to top. */
export const turned = (profile, around = 28, start = 0, sweep = TAU) =>
  new LatheGeometry(
    profile.map(([radius, height]) => new Vector2(radius, height)),
    around,
    start,
    sweep,
  );

/** A tapered, curling spike growing along +y: teeth, fins, tusks and feelers. */
export function horn({ length, radius, tip = 0.012, curl = 0, sides = 9, rings = 8 }) {
  const shape = new CylinderGeometry(tip, radius, length, sides, rings);
  shape.translate(0, length / 2, 0);
  const points = shape.attributes.position;
  for (let i = 0; i < points.count; i += 1) {
    const along = points.getY(i) / length;
    points.setZ(i, points.getZ(i) + curl * along * along);
  }
  shape.computeVertexNormals();
  return shape;
}
