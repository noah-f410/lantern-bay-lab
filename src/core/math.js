export const TAU = Math.PI * 2;

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Eases a value towards a target at the same pace on any frame rate. */
export const damp = (value, target, rate, dt) => lerp(value, target, 1 - Math.exp(-rate * dt));

export const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Shortest signed turn from one angle to another. */
export function turn(from, to) {
  const delta = (to - from) % TAU;
  if (delta > Math.PI) return delta - TAU;
  if (delta < -Math.PI) return delta + TAU;
  return delta;
}

export const dampAngle = (value, target, rate, dt) =>
  value + turn(value, target) * (1 - Math.exp(-rate * dt));

/** Heading of a direction on the ground: 0 faces +z and PI/2 faces +x. */
export const heading = (x, z) => Math.atan2(x, z);

export const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Small seeded generator, so a night can be replayed exactly in tests. */
export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (low, high) => low + (high - low) * next(),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (odds) => next() < odds,
  };
}

/** Nearest ground point to p on the segment a-b. */
export function nearestOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq, 0, 1) : 0;
  return { x: a.x + dx * t, z: a.z + dz * t };
}

/** Shortest distance in space between the segments p1-q1 and p2-q2. */
export function segmentGap(p1, q1, p2, q2) {
  const d1 = { x: q1.x - p1.x, y: q1.y - p1.y, z: q1.z - p1.z };
  const d2 = { x: q2.x - p2.x, y: q2.y - p2.y, z: q2.z - p2.z };
  const r = { x: p1.x - p2.x, y: p1.y - p2.y, z: p1.z - p2.z };
  const dot = (u, v) => u.x * v.x + u.y * v.y + u.z * v.z;
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  const tiny = 1e-9;
  let s = 0;
  let t = 0;
  if (a <= tiny) {
    t = e <= tiny ? 0 : clamp(f / e, 0, 1);
  } else {
    const c = dot(d1, r);
    if (e <= tiny) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot(d1, d2);
      const scale = a * e - b * b;
      s = scale > tiny ? clamp((b * f - c * e) / scale, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  return Math.hypot(
    r.x + d1.x * s - d2.x * t,
    r.y + d1.y * s - d2.y * t,
    r.z + d1.z * s - d2.z * t,
  );
}
