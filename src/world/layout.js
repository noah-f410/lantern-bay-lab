/**
 * The harbor as plain data. North (-z) is the sea, south (+z) is the town wall.
 * Collision, spawning and the visible world all read from here.
 */
export const WATER_LEVEL = -1.7;

export const QUAY = { minX: -26, maxX: 26, minZ: -16, maxZ: 11 };
export const PIER = { minX: -2.4, maxX: 2.4, minZ: -33, maxZ: -14 };
export const AREAS = [QUAY, PIER];

export const START = [
  { x: 0, z: -3 },
  { x: -2.2, z: -1.6 },
  { x: 2.2, z: -1.6 },
];

export const BRAZIERS = [
  { id: 'west', x: -18, z: -7 },
  { id: 'east', x: 18, z: -7 },
  { id: 'pier', x: 0, z: -30.2 },
];

export const SIGNAL_GUN = { x: 9.5, z: -12.3, yaw: Math.PI };
export const STATUE = { x: 0, z: 6.4 };
/** The two posts of the gate where the pier begins. */
export const GATE_POSTS = [{ x: -2.4, z: -16.4 }, { x: 2.4, z: -16.4 }];

/** Street lamps catch light from the brazier they belong to. */
export const LAMP_POSTS = [
  { x: -23, z: -15.35, brazier: 0 },
  { x: -13, z: -15.35, brazier: 0 },
  { x: -4.6, z: -15.35, brazier: 2 },
  { x: 4.6, z: -15.35, brazier: 2 },
  { x: 14, z: -15.35, brazier: 1 },
  { x: 23, z: -15.35, brazier: 1 },
  { x: -15, z: 10.4, brazier: 0 },
  { x: -7, z: 10.4, brazier: 0 },
  { x: 7, z: 10.4, brazier: 1 },
  { x: 15, z: 10.4, brazier: 1 },
];

/**
 * Loose props. Those with a radius block movement. Near an edge they stand right against it, so
 * nothing can get caught in the gap behind them.
 */
export const CLUTTER = [
  { model: 'wooden_barrels_01', part: 'barrel01', x: -9.6, z: -15.25, yaw: 0.4, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: -8.65, z: -15.3, yaw: 1.9, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel01', x: -10.5, z: -15.2, yaw: 2.7, radius: 0.42 },
  { model: 'wooden_crate_01', x: -7.3, z: -15.2, yaw: 0.2, scale: 1.5, radius: 0.55 },
  { model: 'wooden_lantern_01', x: -7.3, y: 0.51, z: -15.2, yaw: 0.6 },
  { model: 'wooden_crate_01', x: 25.2, z: 1.6, yaw: 1.5, scale: 1.6, radius: 0.6 },
  { model: 'wooden_crate_01', x: 25.15, z: 3, yaw: 1.7, scale: 1.6, radius: 0.6 },
  { model: 'wooden_crate_01', x: 25.2, y: 0.54, z: 2.3, yaw: 1.4, scale: 1.5 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: 25.3, z: 4.3, yaw: 0.3, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel01', x: -22.6, z: 10.25, yaw: 1.1, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: -21.6, z: 10.35, yaw: 2.4, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: -23.5, z: 10.35, yaw: 0.1, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'piece01', x: -20.6, z: 9.7, yaw: 0.9 },
  { model: 'wooden_barrels_01', part: 'piece03', x: -19.7, z: 10.2, yaw: 2.2 },
  { model: 'wooden_crate_01', x: 11.6, z: 10.3, yaw: 0.15, scale: 1.6, radius: 0.6 },
  { model: 'wooden_crate_01', x: 13, z: 10.35, yaw: -0.2, scale: 1.6, radius: 0.6 },
  { model: 'wooden_bucket_01', x: 12.3, y: 0.55, z: 10.3, yaw: 0.4 },
  { model: 'wooden_bucket_01', x: 10.4, z: 9.9, yaw: 1.7 },
  { model: 'wooden_barrels_01', part: 'barrel01', x: 12.3, z: -15.25, yaw: 0.8, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: 13.2, z: -15.2, yaw: 2.9, radius: 0.42 },
  { model: 'wooden_barrels_01', part: 'barrel02', x: -1.85, z: -21.6, yaw: 1.3, radius: 0.42 },
  { model: 'wooden_bucket_01', x: 1.95, z: -25.8, yaw: 0.5 },
  { model: 'wooden_lantern_01', x: 1.9, z: -19.2, yaw: 0.2 },
];

export const OBSTACLES = [
  ...BRAZIERS.map(({ x, z }) => ({ x, z, radius: 0.95 })),
  ...LAMP_POSTS.map(({ x, z }) => ({ x, z, radius: 0.26 })),
  ...CLUTTER.filter((item) => item.radius).map(({ x, z, radius }) => ({ x, z, radius })),
  { x: STATUE.x, z: STATUE.z, radius: 1.45 },
  ...GATE_POSTS.map(({ x, z }) => ({ x, z, radius: 0.2 })),
  // The gun is long, so two circles stand in for its carriage.
  { x: SIGNAL_GUN.x, z: SIGNAL_GUN.z - 0.55, radius: 0.72 },
  { x: SIGNAL_GUN.x, z: SIGNAL_GUN.z + 0.55, radius: 0.72 },
];

/** Where creatures climb out. dx and dz point inland. */
export const LANDINGS = [
  ...[-20.5, -16, -12, 6.6, 16.5, 20.5].map((x) => ({ x, z: QUAY.minZ, dx: 0, dz: 1 })),
  ...[-11, -3, 5].flatMap((z) => [
    { x: QUAY.minX, z, dx: 1, dz: 0 },
    { x: QUAY.maxX, z, dx: -1, dz: 0 },
  ]),
  ...[-20, -26].flatMap((z) => [
    { x: PIER.minX, z, dx: 1, dz: 0 },
    { x: PIER.maxX, z, dx: -1, dz: 0 },
  ]),
];

/** Where the Undertow's arms leave the water, and which way each one falls. */
export const ARM_ANCHORS = [
  { x: -21, z: -18.4, yaw: 0 },
  { x: -12, z: -18.4, yaw: 0 },
  { x: 12, z: -18.4, yaw: 0 },
  { x: 21, z: -18.4, yaw: 0 },
  { x: -28.4, z: -6, yaw: Math.PI / 2 },
  { x: -28.4, z: 4, yaw: Math.PI / 2 },
  { x: 28.4, z: -6, yaw: -Math.PI / 2 },
  { x: 28.4, z: 4, yaw: -Math.PI / 2 },
  { x: -5, z: -23, yaw: Math.PI / 2, pier: true },
  { x: 5, z: -27, yaw: -Math.PI / 2, pier: true },
];
