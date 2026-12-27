import { BoxGeometry, Group } from 'three';
import { TAU, damp, lerp, smooth } from '../core/math.js';
import { RigBuilder } from './rig.js';
import { ball, hoop, horn, pill, rod, turned } from './shapes.js';

const FLAT = [Math.PI / 2, 0, 0];
const HIP = 0.86;
const PIVOT = 0.8;

const REST = {
  body: [0, 0, 0],
  hips: [0, 0, 0],
  spine: [0, 0, 0],
  head: [0, 0, 0],
  shoulderL: [0, 0, 0.14],
  elbowL: [-0.3, 0, 0],
  shoulderR: [0, 0, -0.14],
  elbowR: [-0.3, 0, 0],
  grip: [0, 0, 0],
  hipL: [0, 0, 0.04],
  kneeL: [0.06, 0, 0],
  hipR: [0, 0, -0.04],
  kneeR: [0.06, 0, 0],
  skirt: [0, 0, 0],
};
const JOINTS = Object.keys(REST);

/** How each keeper carries their tool when nothing else is going on. */
const STANCE = {
  oda: { shoulderR: [-0.55, 0, -0.16], elbowR: [-1.35, 0, 0], grip: [-0.2, 0, -0.1] },
  pell: { shoulderR: [-0.5, 0, -0.2], elbowR: [-1.15, 0, 0], grip: [0.02, 0, 0] },
  suri: { shoulderR: [0.08, 0, -0.24], elbowR: [-0.6, 0, 0], grip: [0.45, 0, 0] },
};

/** Attack and ability poses, placed along the length of the move from 0 to 1. */
const CLIPS = {
  oda: {
    attack: [
      [
        { at: 0, pose: STANCE.oda },
        { at: 0.28, pose: { spine: [0.05, -0.95, 0], hips: [0, -0.3, 0], shoulderR: [-1.3, 0, -0.8], elbowR: [-0.55, 0, 0], grip: [1.15, 0, 0], shoulderL: [-1.2, 0, -0.35], elbowL: [-0.75, 0, 0], hipR: [0.25, 0, -0.05] } },
        { at: 0.5, pose: { spine: [0.2, 1.05, 0], hips: [0, 0.35, 0], shoulderR: [-1.4, 0, 0.35], elbowR: [-0.12, 0, 0], grip: [1.35, 0, 0], shoulderL: [-1.2, 0, 0.35], elbowL: [-0.5, 0, 0], hipL: [-0.45, 0, 0.05], kneeL: [0.4, 0, 0], hipR: [0.35, 0, -0.05] } },
        { at: 0.72, pose: { spine: [0.2, 1.2, 0], hips: [0, 0.4, 0], shoulderR: [-1.35, 0, 0.45], elbowR: [-0.15, 0, 0], grip: [1.3, 0, 0], shoulderL: [-1.1, 0, 0.4], elbowL: [-0.5, 0, 0], hipL: [-0.4, 0, 0.05], kneeL: [0.35, 0, 0], hipR: [0.3, 0, -0.05] } },
        { at: 1, pose: STANCE.oda },
      ],
      [
        { at: 0, pose: STANCE.oda },
        { at: 0.28, pose: { spine: [0.05, 1, 0], hips: [0, 0.3, 0], shoulderR: [-1.3, 0, 0.5], elbowR: [-0.45, 0, 0], grip: [1.15, 0, 0], shoulderL: [-1.1, 0, 0.5], elbowL: [-0.6, 0, 0], hipL: [0.25, 0, 0.05] } },
        { at: 0.5, pose: { spine: [0.2, -1.05, 0], hips: [0, -0.35, 0], shoulderR: [-1.4, 0, -0.45], elbowR: [-0.12, 0, 0], grip: [1.35, 0, 0], shoulderL: [-1.3, 0, -0.45], elbowL: [-0.5, 0, 0], hipR: [-0.45, 0, -0.05], kneeR: [0.4, 0, 0], hipL: [0.35, 0, 0.05] } },
        { at: 0.72, pose: { spine: [0.2, -1.2, 0], hips: [0, -0.4, 0], shoulderR: [-1.35, 0, -0.55], elbowR: [-0.15, 0, 0], grip: [1.3, 0, 0], shoulderL: [-1.2, 0, -0.5], elbowL: [-0.5, 0, 0], hipR: [-0.4, 0, -0.05], kneeR: [0.35, 0, 0], hipL: [0.3, 0, 0.05] } },
        { at: 1, pose: STANCE.oda },
      ],
      [
        { at: 0, pose: STANCE.oda },
        { at: 0.36, pose: { spine: [-0.35, 0, 0], shoulderR: [-2.95, 0, -0.12], elbowR: [-0.5, 0, 0], grip: [0.35, 0, 0], shoulderL: [-2.75, 0, -0.22], elbowL: [-0.6, 0, 0], head: [-0.2, 0, 0], hipR: [0.2, 0, -0.05] } },
        { at: 0.55, pose: { spine: [0.75, 0, 0], shoulderR: [-1.05, 0, 0.12], elbowR: [-0.08, 0, 0], grip: [1.3, 0, 0], shoulderL: [-1.05, 0, -0.2], elbowL: [-0.3, 0, 0], hipL: [-0.85, 0, 0.05], kneeL: [0.8, 0, 0], hipR: [0.4, 0, -0.05], kneeR: [0.55, 0, 0] } },
        { at: 0.78, pose: { spine: [0.7, 0, 0], shoulderR: [-1, 0, 0.12], elbowR: [-0.1, 0, 0], grip: [1.3, 0, 0], shoulderL: [-1, 0, -0.2], elbowL: [-0.3, 0, 0], hipL: [-0.8, 0, 0.05], kneeL: [0.75, 0, 0], hipR: [0.4, 0, -0.05], kneeR: [0.5, 0, 0] } },
        { at: 1, pose: STANCE.oda },
      ],
    ],
    ability: [
      { at: 0, pose: STANCE.oda },
      { at: 0.32, pose: { spine: [-0.3, 0, 0], shoulderR: [-2.7, 0, -0.1], elbowR: [-0.5, 0, 0], grip: [0.9, 0, 0], shoulderL: [-2.6, 0, 0.15], elbowL: [-0.6, 0, 0], head: [-0.3, 0, 0] } },
      { at: 0.48, pose: { spine: [0.42, 0, 0], shoulderR: [-0.95, 0, 0.05], elbowR: [-0.85, 0, 0], grip: [0.2, 0, 0], shoulderL: [-1.1, 0, -0.3], elbowL: [-0.7, 0, 0], hipL: [-0.95, 0, 0.1], kneeL: [1, 0, 0], hipR: [0.25, 0, -0.1], kneeR: [0.95, 0, 0] } },
      { at: 0.8, pose: { spine: [0.36, 0, 0], shoulderR: [-0.95, 0, 0.05], elbowR: [-0.85, 0, 0], grip: [0.2, 0, 0], shoulderL: [-1.1, 0, -0.3], elbowL: [-0.7, 0, 0], hipL: [-0.9, 0, 0.1], kneeL: [0.95, 0, 0], hipR: [0.25, 0, -0.1], kneeR: [0.9, 0, 0] } },
      { at: 1, pose: STANCE.oda },
    ],
  },
  pell: {
    attack: [
      [
        { at: 0, pose: { spine: [0.05, 0.25, 0], shoulderR: [-1.4, 0, -0.06], elbowR: [-0.25, 0, 0], grip: [1.2, 0, 0], shoulderL: [-0.9, 0, -0.35], elbowL: [-1, 0, 0] } },
        { at: 0.32, pose: { spine: [-0.1, 0.12, 0], shoulderR: [-1.55, 0, -0.06], elbowR: [-0.5, 0, 0], grip: [1.1, 0, 0], shoulderL: [-0.9, 0, -0.35], elbowL: [-1.1, 0, 0], head: [-0.05, 0, 0] } },
        { at: 1, pose: { spine: [0.05, 0.25, 0], shoulderR: [-1.4, 0, -0.06], elbowR: [-0.25, 0, 0], grip: [1.2, 0, 0], shoulderL: [-0.9, 0, -0.35], elbowL: [-1, 0, 0] } },
      ],
    ],
    ability: [
      { at: 0, pose: STANCE.pell },
      { at: 0.4, pose: { ...STANCE.pell, spine: [-0.25, 0.7, 0], shoulderL: [-2.9, 0, 0.35], elbowL: [-0.9, 0, 0], head: [-0.15, -0.4, 0] } },
      { at: 0.56, pose: { ...STANCE.pell, spine: [0.3, -0.5, 0], shoulderL: [-1.2, 0, -0.1], elbowL: [-0.1, 0, 0], hipL: [-0.4, 0, 0.05], kneeL: [0.35, 0, 0] } },
      { at: 1, pose: STANCE.pell },
    ],
  },
  suri: {
    attack: [
      [
        { at: 0, pose: STANCE.suri },
        { at: 0.26, pose: { spine: [0.15, -0.75, 0], shoulderR: [-1.2, 0, -1], elbowR: [-0.7, 0, 0], grip: [1.1, 0, 0], shoulderL: [-0.4, 0, 0.7], elbowL: [-0.6, 0, 0] } },
        { at: 0.5, pose: { spine: [0.3, 0.9, 0], hips: [0, 0.3, 0], shoulderR: [-1.4, 0, 0.6], elbowR: [-0.1, 0, 0], grip: [1.4, 0, 0], shoulderL: [0.4, 0, 0.8], elbowL: [-0.5, 0, 0], hipR: [-0.7, 0, -0.05], kneeR: [0.6, 0, 0], hipL: [0.5, 0, 0.05] } },
        { at: 1, pose: STANCE.suri },
      ],
      [
        { at: 0, pose: STANCE.suri },
        { at: 0.26, pose: { spine: [0.15, 0.85, 0], shoulderR: [-1.3, 0, 0.7], elbowR: [-0.7, 0, 0], grip: [1.1, 0, 0], shoulderL: [0.3, 0, 0.7], elbowL: [-0.6, 0, 0] } },
        { at: 0.5, pose: { spine: [0.3, -0.85, 0], hips: [0, -0.3, 0], shoulderR: [-1.4, 0, -0.8], elbowR: [-0.1, 0, 0], grip: [1.4, 0, 0], shoulderL: [-0.6, 0, 0.8], elbowL: [-0.5, 0, 0], hipL: [-0.7, 0, 0.05], kneeL: [0.6, 0, 0], hipR: [0.5, 0, -0.05] } },
        { at: 1, pose: STANCE.suri },
      ],
      [
        { at: 0, pose: STANCE.suri },
        { at: 0.3, pose: { spine: [0.25, -0.5, 0], shoulderR: [-1.4, 0, -1.2], elbowR: [-0.1, 0, 0], grip: [1.4, 0, 0], shoulderL: [-0.5, 0, 1.3], elbowL: [-0.2, 0, 0], hipL: [-0.6, 0, 0.1], kneeL: [0.8, 0, 0] } },
        { at: 0.75, pose: { spine: [0.25, 0.3, 0], shoulderR: [-1.4, 0, -1.2], elbowR: [-0.1, 0, 0], grip: [1.4, 0, 0], shoulderL: [-0.5, 0, 1.3], elbowL: [-0.2, 0, 0], hipR: [-0.6, 0, -0.1], kneeR: [0.7, 0, 0] } },
        { at: 1, pose: STANCE.suri },
      ],
    ],
    ability: [
      { at: 0, pose: STANCE.suri },
      { at: 0.32, pose: { spine: [-0.1, -1.05, 0], hips: [0, -0.3, 0], shoulderL: [-1.3, 0, -0.9], elbowL: [-0.8, 0, 0], shoulderR: [0.3, 0, -0.5], elbowR: [-0.6, 0, 0], grip: [0.4, 0, 0] } },
      { at: 0.55, pose: { spine: [0.35, 0.75, 0], hips: [0, 0.3, 0], shoulderL: [-1.5, 0, 0.7], elbowL: [-0.05, 0, 0], shoulderR: [0.5, 0, -0.6], elbowR: [-0.6, 0, 0], grip: [0.4, 0, 0], hipL: [-0.7, 0, 0.05], kneeL: [0.6, 0, 0], hipR: [0.4, 0, -0.05] } },
      { at: 1, pose: STANCE.suri },
    ],
  },
};

const POSES = {
  tuck: { spine: [1, 0, 0], head: [0.6, 0, 0], hipL: [-1.9, 0, 0.1], kneeL: [2.1, 0, 0], hipR: [-1.7, 0, -0.1], kneeR: [2, 0, 0], shoulderL: [-1.1, 0, 0.2], elbowL: [-1.7, 0, 0], shoulderR: [-0.9, 0, -0.2], elbowR: [-1.5, 0, 0], grip: [-0.6, 0, 0] },
  flinch: { spine: [-0.35, 0.3, 0], head: [-0.3, 0, 0], shoulderL: [-0.5, 0, 0.8], elbowL: [-0.9, 0, 0], hipL: [-0.4, 0, 0.05], hipR: [0.3, 0, -0.05] },
  kneel: { spine: [0.75, 0, 0.12], head: [0.55, 0, 0], hipL: [-1.55, 0, 0.12], kneeL: [1.6, 0, 0], hipR: [-0.05, 0, -0.1], kneeR: [1.65, 0, 0], shoulderL: [-0.9, 0, 0.1], elbowL: [-0.4, 0, 0], shoulderR: [-0.7, 0, -0.1], elbowR: [-0.9, 0, 0], grip: [0.1, 0, 0] },
  tend: { spine: [0.42, 0, 0], head: [0.1, 0, 0], shoulderR: [-1.25, 0, -0.05], elbowR: [-0.2, 0, 0], grip: [1.15, 0, 0], shoulderL: [-1, 0, -0.1], elbowL: [-0.6, 0, 0], hipL: [-0.55, 0, 0.05], kneeL: [0.6, 0, 0], hipR: [0.2, 0, -0.05], kneeR: [0.35, 0, 0] },
  cheer: { spine: [-0.12, 0, 0], head: [-0.25, 0, 0], shoulderR: [-2.8, 0, -0.2], elbowR: [-0.25, 0, 0], grip: [0.9, 0, 0], shoulderL: [-2.4, 0, 0.5], elbowL: [-0.4, 0, 0] },
};

const EASE = { attack: 34, ability: 26, dodge: 30, hit: 26, down: 7, interact: 10, free: 15, cheer: 6 };

function face(rig, { brow = 'hair', wide = 1 } = {}) {
  rig.add('head', 'skin', ball(0.128, 26, 20), { at: [0, 0.14, 0], size: [0.93 * wide, 1.06, 0.98] });
  rig.add('head', 'skin', ball(0.09), { at: [0, 0.07, 0.022], size: [0.98 * wide, 0.72, 0.98] });
  rig.add('head', 'skin', rod(0.062, 0.056, 0.12), { at: [0, 0.01, -0.008] });
  rig.add('head', 'skin', ball(0.026), { at: [0, 0.128, 0.13], size: [0.85, 1.05, 1.15] });
  for (const side of [-1, 1]) {
    rig.add('head', 'skin', ball(0.028), { at: [side * 0.12 * wide, 0.135, 0], size: [0.5, 1.1, 0.8] });
    rig.add('head', 'eye', ball(0.0165), { at: [side * 0.046, 0.155, 0.112] });
    rig.add('head', brow, pill(0.0085, 0.034, 8), { at: [side * 0.047, 0.187, 0.116], turn: [0, 0, Math.PI / 2 + side * 0.14] });
  }
  rig.add('head', 'trim', pill(0.005, 0.034, 6), { at: [0, 0.075, 0.112], turn: [0, 0, Math.PI / 2] });
}

function limbs(rig, { girth = 1, sleeve = 'coat', leg = 'trousers', loose = 1 } = {}) {
  for (const side of ['L', 'R']) {
    const x = side === 'L' ? 1 : -1;
    rig.add(`shoulder${side}`, sleeve, ball(0.082 * girth), { at: [0, -0.01, 0], size: [1, 1.05, 1] });
    rig.add(`shoulder${side}`, sleeve, pill(0.066 * girth, 0.18), { at: [0, -0.13, 0] });
    rig.add(`elbow${side}`, sleeve, rod(0.07 * girth, 0.064 * girth, 0.19), { at: [0, -0.09, 0] });
    rig.add(`elbow${side}`, 'trim', turned([[0.066, -0.225], [0.082, -0.22], [0.084, -0.165], [0.07, -0.16]], 18), { size: [girth, 1, girth] });
    rig.add(`elbow${side}`, 'leather', ball(0.054), { at: [0, -0.275, 0.005], size: [0.8, 1.15, 0.95] });
    rig.add(`elbow${side}`, 'leather', pill(0.017, 0.03, 8), { at: [x * -0.035, -0.26, 0.035], turn: [0.5, 0, x * 0.5] });

    rig.add(`hip${side}`, leg, pill(0.086 * loose, 0.27), { at: [0, -0.2, 0] });
    rig.add(`knee${side}`, leg, rod(0.066 * loose, 0.08 * loose, 0.2), { at: [0, -0.08, 0] });
    rig.add(`knee${side}`, 'leather', turned([[0.062, -0.4], [0.07, -0.36], [0.072, -0.26], [0.088, -0.17], [0.096, -0.165], [0.092, -0.13], [0.074, -0.125]], 20));
    rig.add(`knee${side}`, 'leather', ball(0.074), { at: [0, -0.375, 0.045], size: [0.92, 0.66, 1.7] });
    rig.add(`knee${side}`, 'eye', ball(0.072), { at: [0, -0.408, 0.045], size: [0.96, 0.24, 1.76] });
  }
}

const TORSO = [[0.02, -0.07], [0.165, -0.06], [0.178, 0.02], [0.186, 0.1], [0.212, 0.24], [0.216, 0.33], [0.188, 0.42], [0.12, 0.475], [0.07, 0.5]];

function buttons(rig, from, to, count, depth) {
  for (let i = 0; i < count; i += 1) {
    rig.add('spine', 'brass', ball(0.0125, 10, 8), { at: [0.035, lerp(from, to, i / (count - 1)), depth(i / (count - 1))], size: [1, 1, 0.6] });
  }
}

const DRESS = {
  oda(rig, joints, props) {
    face(rig, { wide: 1.06 });
    limbs(rig, { girth: 1.18, loose: 1.05 });
    rig.add('spine', 'coat', turned(TORSO), { size: [1.16, 1, 0.94] });
    rig.add('spine', 'coat', turned([[0.302, 0.215], [0.292, 0.27], [0.25, 0.37], [0.165, 0.455], [0.1, 0.5]]), { size: [1.03, 1, 0.86] });
    rig.add('spine', 'trim', hoop(0.302, 0.011), { at: [0, 0.216, 0], turn: FLAT, size: [1.03, 0.86, 1] });
    rig.add('spine', 'trim', turned([[0.1, 0.475], [0.128, 0.5], [0.142, 0.555], [0.12, 0.55], [0.09, 0.5]]), { size: [1, 1, 0.95] });
    rig.add('skirt', 'coat', turned([[0.315, -0.44], [0.305, -0.4], [0.262, -0.22], [0.215, -0.04], [0.196, 0.05]]), { size: [1.06, 1, 0.92] });
    rig.add('skirt', 'trim', hoop(0.314, 0.012), { at: [0, -0.435, 0], turn: FLAT, size: [1.06, 0.92, 1] });
    rig.add('skirt', 'leather', hoop(0.205, 0.024), { at: [0, 0.03, 0], turn: FLAT, size: [1.08, 0.92, 1] });
    rig.add('skirt', 'brass', new BoxGeometry(0.07, 0.055, 0.02), { at: [0, 0.03, 0.212] });
    buttons(rig, 0, 0.18, 4, (k) => 0.18 + k * 0.012);
    for (let i = 0; i < 8; i += 1) {
      rig.add('head', 'hair', ball(0.034 - i * 0.0022, 10, 8), { at: [0.012 * Math.sin(i * 2), 0.09 - i * 0.045, -0.115 - Math.sin(i * 0.4) * 0.05], size: [1.1, 0.95, 0.9] });
    }
    rig.add('head', 'accent', hoop(0.018, 0.009, 12), { at: [0, -0.26, -0.135], turn: FLAT });
    rig.add('head', 'hair', ball(0.133, 24, 16), { at: [0, 0.158, -0.018], size: [1, 1, 0.98] });
    const hat = props('fishermans_hat');
    if (hat) {
      hat.scale.setScalar(1.18);
      hat.position.set(0, 0.235, -0.012);
      hat.rotation.set(-0.14, 0, 0);
      joints.head.add(hat);
    } else {
      rig.add('head', 'accent', turned([[0.24, 0.215], [0.15, 0.245], [0.14, 0.33], [0.02, 0.35]]));
    }

    // A ship's bell on an oak staff.
    rig.add('grip', 'wood', rod(0.024, 0.022, 1.5, 12), { at: [0, 0, 0.23], turn: FLAT });
    for (const z of [-0.12, 0.02, 0.62]) rig.add('grip', 'leather', rod(0.029, 0.029, 0.06, 12), { at: [0, 0, z], turn: FLAT });
    rig.add('grip', 'brass', turned([[0.205, 0], [0.198, 0.014], [0.168, 0.05], [0.138, 0.12], [0.122, 0.2], [0.112, 0.245], [0.08, 0.285], [0.035, 0.3]], 36), { at: [0, 0, 1.24], turn: [-Math.PI / 2, 0, 0] });
    rig.add('grip', 'brass', hoop(0.15, 0.009, 32), { at: [0, 0, 1.155] });
    rig.add('grip', 'brass', hoop(0.119, 0.008, 32), { at: [0, 0, 1.03] });
    rig.add('grip', 'iron', ball(0.045), { at: [0, 0, 1.225] });
    rig.add('grip', 'iron', rod(0.032, 0.04, 0.09, 12), { at: [0, 0, 0.93], turn: FLAT });
    joints.muzzle.position.set(0, 0, 1.24);
  },

  pell(rig, joints, props) {
    face(rig, { wide: 0.95 });
    limbs(rig, { girth: 0.92, loose: 0.9 });
    rig.add('spine', 'coat', turned(TORSO), { size: [0.96, 1.02, 0.8] });
    rig.add('spine', 'under', turned(TORSO, 14, -0.42, 0.84), { size: [0.985, 1.02, 0.835] });
    rig.add('skirt', 'coat', turned([[0.262, -0.5], [0.24, -0.34], [0.2, -0.1], [0.172, 0.06]], 24, 0.75, TAU - 1.5), { size: [1, 1, 0.92] });
    rig.add('skirt', 'leather', hoop(0.172, 0.017), { at: [0, 0.03, 0], turn: FLAT, size: [1, 0.88, 1] });
    rig.add('skirt', 'brass', new BoxGeometry(0.05, 0.045, 0.018), { at: [0, 0.03, 0.163] });
    buttons(rig, 0.02, 0.24, 4, (k) => 0.158 + k * 0.022);
    rig.add('spine', 'accent', hoop(0.092, 0.036, 26), { at: [0, 0.488, 0.002], turn: FLAT, size: [1.05, 1, 1] });
    rig.add('spine', 'accent', hoop(0.085, 0.03, 26), { at: [0, 0.525, 0.006], turn: [Math.PI / 2 + 0.1, 0, 0] });
    rig.add('spine', 'accent', new BoxGeometry(0.085, 0.36, 0.024, 2, 6, 1), { at: [0.07, 0.29, -0.178], turn: [0.12, 0, 0.1] });
    rig.add('spine', 'accent', new BoxGeometry(0.08, 0.26, 0.022, 2, 5, 1), { at: [-0.03, 0.34, -0.178], turn: [0.1, 0, -0.12] });
    rig.add('spine', 'leather', hoop(0.24, 0.0125, 36), { at: [0, 0.2, 0], turn: [0.1, 0, 0.62], size: [0.86, 1.18, 1.1] });
    rig.add('skirt', 'leather', new BoxGeometry(0.075, 0.16, 0.2), { at: [0.21, -0.1, -0.01], turn: [0, 0, 0.08] });
    rig.add('skirt', 'trim', new BoxGeometry(0.085, 0.075, 0.206), { at: [0.212, -0.055, -0.01], turn: [0, 0, 0.08] });
    rig.add('head', 'hair', ball(0.136, 24, 16), { at: [0, 0.155, -0.02], size: [0.96, 0.98, 1] });
    for (const [x, y, z] of [[0.09, 0.2, 0.075], [-0.09, 0.2, 0.075], [0.115, 0.13, -0.05], [-0.115, 0.13, -0.05], [0.04, 0.06, -0.125], [-0.04, 0.06, -0.125]]) {
      rig.add('head', 'hair', ball(0.036, 10, 8), { at: [x, y, z] });
    }
    rig.add('head', 'trim', turned([[0.2, 0.232], [0.196, 0.243], [0.13, 0.25], [0.126, 0.26], [0.132, 0.42], [0.12, 0.435], [0.01, 0.44]], 30), { turn: [-0.08, 0, 0.05], size: [0.98, 1, 1.02] });
    rig.add('head', 'accent', turned([[0.13, 0.262], [0.1335, 0.262], [0.1345, 0.305], [0.13, 0.305]], 30), { turn: [-0.08, 0, 0.05], size: [1, 1, 1.04] });
    for (const side of [-1, 1]) {
      rig.add('head', 'brass', hoop(0.036, 0.009, 18), { at: [side * 0.042, 0.325, 0.128], turn: [-0.12, side * 0.28, 0] });
      rig.add('head', 'iron', ball(0.03, 14, 10), { at: [side * 0.042, 0.325, 0.122], size: [1, 1, 0.4] });
    }

    // The lamplighter's pole, with its lantern at the end.
    rig.add('grip', 'wood', rod(0.017, 0.015, 1.7, 10), { at: [0, 0, 0.27], turn: FLAT });
    rig.add('grip', 'brass', rod(0.024, 0.024, 0.07, 12), { at: [0, 0, 1.1], turn: FLAT });
    rig.add('grip', 'brass', horn({ length: 0.2, radius: 0.014, tip: 0.006, curl: 0.1 }), { at: [0, 0.01, 1.02], turn: [0.7, 0, 0] });
    const lantern = props('Lantern_01');
    if (lantern) {
      lantern.scale.setScalar(1.35);
      lantern.rotation.set(Math.PI / 2, 0, 0);
      lantern.position.set(0, 0, 1.12);
      joints.grip.add(lantern);
    } else {
      rig.add('grip', 'brass', rod(0.07, 0.06, 0.26), { at: [0, 0, 1.25], turn: FLAT });
    }
    rig.add('grip', 'flame', ball(0.036, 12, 10), { at: [0, 0, 1.255], size: [1, 1, 1.5] });
    joints.muzzle.position.set(0, 0, 1.3);
  },

  suri(rig, joints) {
    face(rig, { wide: 0.96 });
    limbs(rig, { girth: 0.98, loose: 1.14 });
    rig.add('spine', 'coat', turned(TORSO), { size: [0.97, 0.98, 0.84] });
    rig.add('spine', 'trim', hoop(0.088, 0.028, 26), { at: [0, 0.482, 0], turn: FLAT });
    rig.add('spine', 'trim', hoop(0.172, 0.02, 28), { at: [0, -0.045, 0], turn: FLAT, size: [1, 0.86, 1] });
    for (const x of [-0.07, 0, 0.07]) rig.add('spine', 'trim', pill(0.011, 0.34, 8), { at: [x, 0.17, 0.158 + (x === 0 ? 0.012 : 0)], turn: [-0.12, 0, x * -0.3] });
    rig.add('skirt', 'trousers', turned([[0.02, -0.12], [0.15, -0.1], [0.178, -0.02], [0.17, 0.06]], 24), { size: [1, 1, 0.86] });
    rig.add('skirt', 'accent', hoop(0.176, 0.03, 28), { at: [0, 0.035, 0], turn: FLAT, size: [1, 0.87, 1] });
    rig.add('skirt', 'accent', new BoxGeometry(0.07, 0.3, 0.02, 1, 4, 1), { at: [-0.13, -0.12, 0.115], turn: [0.08, -0.6, -0.12] });
    rig.add('skirt', 'accent', new BoxGeometry(0.06, 0.24, 0.02, 1, 4, 1), { at: [-0.165, -0.1, 0.08], turn: [0.06, -0.8, 0.1] });
    // Coiled net with cork floats.
    for (let i = 0; i < 4; i += 1) {
      rig.add('skirt', 'under', hoop(0.115 - i * 0.008, 0.017, 20), { at: [0.2 + i * 0.012, -0.1 + i * 0.012, -0.02], turn: [0, Math.PI / 2 - 0.18 + i * 0.09, 0], size: [1, 1.25, 1] });
      rig.add('skirt', 'wood', ball(0.028, 10, 8), { at: [0.225, -0.21 + i * 0.075, -0.09 + ((i * 0.07) % 0.16)], size: [0.9, 1.2, 0.9] });
    }
    rig.add('spine', 'under', hoop(0.24, 0.018, 36), { at: [0, 0.2, 0], turn: [0.1, 0, -0.62], size: [0.86, 1.18, 1.12] });
    rig.add('head', 'hair', ball(0.134, 24, 16), { at: [0, 0.152, -0.02], size: [0.97, 1, 1] });
    rig.add('head', 'accent', turned([[0.134, 0.17], [0.139, 0.2], [0.126, 0.26], [0.08, 0.295], [0.01, 0.305]], 26), { turn: [-0.2, 0, 0], at: [0, -0.012, 0.012], size: [0.98, 1, 1.02] });
    rig.add('head', 'accent', ball(0.036, 12, 10), { at: [0, 0.13, -0.15] });
    for (const side of [-1, 1]) {
      rig.add('head', 'accent', new BoxGeometry(0.05, 0.2, 0.016, 1, 3, 1), { at: [side * 0.035, 0.03, -0.165], turn: [0.2, 0, side * 0.2] });
      rig.add('head', 'brass', hoop(0.024, 0.005, 16), { at: [side * 0.122, 0.08, 0], turn: [0, Math.PI / 2, 0] });
    }
    for (const x of [-0.07, 0.075]) rig.add('head', 'hair', horn({ length: 0.13, radius: 0.026, tip: 0.008, curl: 0.03 }), { at: [x, 0.2, 0.09], turn: [Math.PI - 0.3, 0, x * 2] });

    // Gaff: a steel hook on a short ash pole.
    rig.add('grip', 'wood', rod(0.021, 0.018, 0.95, 12), { at: [0, 0, 0.2], turn: FLAT });
    rig.add('grip', 'leather', rod(0.026, 0.026, 0.2, 12), { at: [0, 0, 0], turn: FLAT });
    rig.add('grip', 'iron', rod(0.024, 0.018, 0.1, 12), { at: [0, 0, 0.68], turn: FLAT });
    rig.add('grip', 'iron', horn({ length: 0.2, radius: 0.015, tip: 0.004 }), { at: [0, 0, 0.72], turn: FLAT });
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 8) * 3.5;
      rig.add('grip', 'iron', ball(0.0165 - i * 0.0012, 8, 6), { at: [0, -0.095 + Math.cos(a) * 0.095, 0.73 + Math.sin(a) * 0.095], size: [1, 1.5, 1.5] });
    }
    joints.muzzle.position.set(0, 0, 0.9);
  },
};

function blend(goal, from, to, k) {
  for (const joint of JOINTS) {
    const a = from[joint] ?? REST[joint];
    const b = to[joint] ?? REST[joint];
    for (let n = 0; n < 3; n += 1) goal[joint][n] = lerp(a[n], b[n], k);
  }
}

function play(goal, clip, t) {
  let i = 0;
  while (i < clip.length - 2 && t > clip[i + 1].at) i += 1;
  blend(goal, clip[i].pose, clip[i + 1].pose, smooth((t - clip[i].at) / (clip[i + 1].at - clip[i].at)));
}

/** A jointed keeper, posed in code from whatever state its owner is in. */
export class KeeperFigure {
  constructor(def, materials, { ghost = false } = {}) {
    this.def = def;
    this.kind = ghost ? `echo/${def.id}` : `keeper/${def.id}`;
    this.root = new Group();
    this.sway = 0;
    this.lift = 0;
    this.#joints();
    this.ghost = ghost ? materials.ghost(def.color) : null;
    this.palette = ghost ? null : materials.keeper(def.id);

    const rig = new RigBuilder();
    const props = (name) => this.#prop(materials, name);
    DRESS[def.id](rig, this.joints, props);
    rig.build(this.joints, this.palette ?? new Proxy({}, { get: () => this.ghost }));
    if (ghost) {
      this.root.traverse((node) => {
        node.castShadow = false;
        node.receiveShadow = false;
        if (node.isMesh) node.renderOrder = 4;
      });
    }
    this.pose = structuredClone(REST);
    this.goal = structuredClone(REST);
  }

  #joints() {
    const joints = { muzzle: new Group() };
    for (const name of JOINTS) joints[name] = new Group();
    joints.body.position.y = PIVOT;
    joints.hips.position.y = HIP - PIVOT;
    joints.spine.position.y = 0.06;
    joints.head.position.set(0, 0.5, 0.006);
    joints.skirt.position.y = 0.02;
    for (const [side, x] of [['L', 1], ['R', -1]]) {
      joints[`shoulder${side}`].position.set(x * 0.232, 0.375, 0);
      joints[`elbow${side}`].position.set(0, -0.26, 0);
      joints[`hip${side}`].position.set(x * 0.098, -0.02, 0);
      joints[`knee${side}`].position.set(0, -0.42, 0);
      joints[`shoulder${side}`].add(joints[`elbow${side}`]);
      joints[`hip${side}`].add(joints[`knee${side}`]);
      joints.spine.add(joints[`shoulder${side}`]);
      joints.hips.add(joints[`hip${side}`]);
    }
    joints.grip.position.set(0, -0.285, 0.01);
    joints.elbowR.add(joints.grip);
    joints.grip.add(joints.muzzle);
    joints.spine.add(joints.head);
    joints.hips.add(joints.spine, joints.skirt);
    joints.body.add(joints.hips);
    this.root.add(joints.body);
    this.joints = joints;
  }

  #prop(materials, name) {
    const prop = materials.prop(name);
    if (prop && this.ghost) {
      prop.traverse((node) => {
        if (node.isMesh) node.material = this.ghost;
      });
    }
    return prop;
  }

  setOpacity(value) {
    this.ghost.uniforms.uOpacity.value = value;
  }

  /** anim needs pos, yaw, state, time, step, speed and phase. */
  update(dt, anim, snap = false) {
    const { goal, joints, def } = this;
    this.sway += dt;
    blend(goal, STANCE[def.id], STANCE[def.id], 0);
    let spin = 0;
    let pitch = 0;
    let lift = 0;

    if (anim.state === 'attack') {
      const step = def.attack.steps[anim.step] ?? def.attack.steps[0];
      const t = Math.min(1, anim.time / step.duration);
      play(goal, CLIPS[def.id].attack[anim.step] ?? CLIPS[def.id].attack[0], t);
      if (def.id === 'suri' && anim.step === 2) spin = TAU * smooth((t - 0.15) / 0.65);
      this.#stride(goal, anim, 0.7, def.id !== 'pell');
    } else if (anim.state === 'ability') {
      play(goal, CLIPS[def.id].ability, Math.min(1, anim.time / def.ability.duration));
      if (def.id === 'oda' && anim.time > def.ability.hitAt) lift = -0.24 * smooth((def.ability.duration - anim.time) / 0.25);
    } else if (anim.state === 'dodge') {
      const t = Math.min(1, anim.time / 0.46);
      blend(goal, STANCE[def.id], POSES.tuck, Math.sin(Math.PI * Math.min(1, t * 1.05)));
      pitch = TAU * smooth(t);
      lift = -0.24 * Math.sin(Math.PI * t);
    } else if (anim.state === 'hit') {
      blend(goal, STANCE[def.id], POSES.flinch, 1);
    } else if (anim.state === 'down') {
      blend(goal, STANCE[def.id], POSES.kneel, 1);
      lift = -0.4;
    } else if (anim.state === 'interact') {
      blend(goal, STANCE[def.id], POSES.tend, 1);
      lift = -0.07;
    } else if (anim.state === 'cheer') {
      blend(goal, STANCE[def.id], POSES.cheer, 1);
    } else {
      this.#stride(goal, anim, 1, false);
    }

    const breath = Math.sin(this.sway * 1.9) * 0.018;
    goal.spine[0] += breath;
    goal.head[0] -= breath * 1.2;

    const ease = snap ? Infinity : (EASE[anim.state] ?? 15);
    for (const joint of JOINTS) {
      const now = this.pose[joint];
      for (let n = 0; n < 3; n += 1) now[n] = snap ? goal[joint][n] : damp(now[n], goal[joint][n], ease, dt);
      joints[joint].rotation.set(now[0], now[1], now[2]);
    }
    joints.body.rotation.x += pitch;
    joints.body.rotation.y += spin;
    this.lift = snap ? lift : damp(this.lift, lift, anim.state === 'dodge' ? 40 : 12, dt);
    const pace = Math.min(1, anim.speed / def.speed);
    joints.body.position.y = PIVOT + this.lift + Math.cos(anim.phase * 2) * 0.032 * pace;
    joints.skirt.scale.set(1 + 0.05 * pace, 1, 1 + 0.32 * pace);
    this.root.position.copy(anim.pos);
    this.root.rotation.y = anim.yaw;
    if (this.palette) {
      for (const part of ['coat', 'under', 'trousers', 'trim', 'accent', 'skin', 'hair', 'leather']) {
        this.palette[part].userData.uniforms.uFlash.value = anim.flash ?? 0;
      }
    }
    if (this.ghost) this.ghost.uniforms.uTime.value = this.sway;
  }

  /** Lays a run over the current pose. Legs only when the arms are busy. */
  #stride(goal, anim, amount, legsHeld) {
    const pace = Math.min(1, anim.speed / this.def.speed) * amount;
    if (pace < 0.04 || legsHeld) return;
    const s = Math.sin(anim.phase);
    const c = Math.cos(anim.phase);
    goal.hipL[0] = -s * 0.74 * pace - 0.08 * pace;
    goal.hipR[0] = s * 0.74 * pace - 0.08 * pace;
    goal.kneeL[0] = 0.12 + Math.max(0, c) * 1.15 * pace;
    goal.kneeR[0] = 0.12 + Math.max(0, -c) * 1.15 * pace;
    goal.hips[1] += s * 0.12 * pace;
    goal.skirt[0] = 0.12 * pace;
    goal.skirt[2] = s * 0.05 * pace;
    if (anim.state !== 'free') return;
    goal.spine[0] += 0.2 * pace;
    goal.spine[1] -= s * 0.2 * pace;
    goal.head[0] -= 0.12 * pace;
    goal.shoulderL[0] += s * 0.8 * pace;
    goal.elbowL[0] -= 0.75 * pace;
    goal.shoulderR[0] -= s * 0.16 * pace;
  }
}
