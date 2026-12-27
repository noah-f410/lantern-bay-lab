import {
  BoxGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  SphereGeometry,
  Vector3,
  WireframeGeometry,
} from 'three';
import { TAU, damp, smooth } from '../core/math.js';
import { RigBuilder, mould, roughen } from './rig.js';
import { ball, hoop, horn, pill, rod } from './shapes.js';

const netLines = new WireframeGeometry(new IcosahedronGeometry(1, 2));
const netRope = new LineBasicMaterial({ color: '#d9c79c' });

/** What every creature shares: standing where its owner stands, flashing when hit, dissolving. */
class CreatureFigure {
  constructor(kind, girth) {
    this.kind = `creature/${kind}`;
    this.root = new Group();
    this.body = new Group();
    this.net = new LineSegments(netLines, netRope);
    this.net.scale.setScalar(girth);
    this.net.position.y = girth * 0.75;
    this.net.visible = false;
    this.root.add(this.body, this.net);
    this.clock = Math.random() * 20;
    this.skins = [];
    this.lights = [];
  }

  settle(dt, creature) {
    this.clock += dt;
    this.root.position.copy(creature.pos);
    this.root.rotation.y = creature.yaw;
    this.net.visible = creature.rooted > 0 && creature.state !== 'dying';
    const melt = creature.state === 'dying' ? smooth(creature.time / 0.7) : 0;
    this.root.scale.set(1 + melt * 0.7, Math.max(0.01, 1 - melt), 1 + melt * 0.7);
    for (const skin of this.skins) skin.userData.uniforms.uFlash.value = creature.flash;
    const dim = creature.stunned > 0 ? 0.25 : 1;
    const alarm = creature.state === 'windup' ? 1.9 : 1;
    for (const light of this.lights) {
      light.color.copy(light.userData.full).multiplyScalar(dim * alarm * (1 - melt));
    }
  }
}

/** Small, quick and all teeth. */
export class MurklingFigure extends CreatureFigure {
  constructor(materials) {
    super('murkling', 0.72);
    const palette = {
      skin: materials.tar(),
      bone: materials.bone(),
      eyes: materials.lamp('#74f2e2', 3.6),
    };
    this.skins = [palette.skin];
    this.lights = [palette.eyes];
    this.legs = Array.from({ length: 6 }, (_, i) => {
      const leg = new Group();
      const angle = (i / 6) * TAU + TAU / 12;
      leg.position.set(Math.sin(angle) * 0.26, 0.34, Math.cos(angle) * 0.26);
      leg.rotation.y = angle;
      leg.rotation.order = 'YXZ';
      this.body.add(leg);
      return leg;
    });

    const rig = new RigBuilder();
    const hide = mould(new SphereGeometry(0.47, 34, 26), (v) => {
      const up = v.y + 0.47;
      v.x *= 1.06 - 0.26 * up;
      v.z += up * up * 0.16 - 0.06;
      v.y *= 1.05;
    });
    rig.add('body', 'skin', roughen(hide, 0.07, 3.4, 1.7), { at: [0, 0.6, 0] });
    for (const side of [-1, 1]) {
      rig.add('body', 'eyes', ball(0.072, 14, 10), { at: [side * 0.165, 0.82, 0.43], turn: [0, 0, side * 0.5], size: [1.25, 0.72, 0.6] });
      rig.add('body', 'eyes', ball(0.026, 8, 6), { at: [side * 0.27, 0.9, 0.33] });
      rig.add('body', 'skin', horn({ length: 0.4, radius: 0.07, curl: -0.12 }), { at: [side * 0.24, 0.95, 0.05], turn: [-0.7, 0, side * -0.5] });
    }
    for (let i = 0; i < 9; i += 1) {
      const across = (i - 4) / 4;
      const x = across * 0.24;
      const z = 0.44 * Math.sqrt(1 - across * across * 0.4) + 0.03;
      rig.add('body', 'bone', horn({ length: 0.12 - Math.abs(across) * 0.04, radius: 0.022, tip: 0.002, sides: 6, rings: 3 }), { at: [x, 0.67 - across * across * 0.05, z], turn: [Math.PI - 0.1, 0, across * 0.3] });
      if (i < 8) rig.add('body', 'bone', horn({ length: 0.1, radius: 0.02, tip: 0.002, sides: 6, rings: 3 }), { at: [x + 0.03, 0.5 + across * across * 0.03, z - 0.02], turn: [0.25, 0, -across * 0.3] });
    }
    for (let i = 0; i < 5; i += 1) {
      rig.add('body', 'skin', horn({ length: 0.3 - i * 0.03, radius: 0.055, curl: -0.1, sides: 6 }), { at: [0, 0.98 - i * 0.14, -0.12 - Math.sin(i * 0.5) * 0.3], turn: [-0.8 - i * 0.25, 0, 0], size: [0.45, 1, 1] });
    }
    const joints = { body: this.body };
    this.legs.forEach((leg, i) => {
      joints[`leg${i}`] = leg;
      rig.add(`leg${i}`, 'skin', horn({ length: 0.46, radius: 0.1, tip: 0.02, curl: -0.1 }), { turn: [Math.PI - 0.62, 0, 0] });
    });
    rig.build(joints, palette);
  }

  update(dt, creature) {
    this.settle(dt, creature);
    const { state, time, speed, phase } = creature;
    const pace = Math.min(1, speed / 4);
    let tall = 1 + Math.sin(this.clock * 3.1) * 0.02;
    let reach = 1;
    let tip = 0.1 * pace;
    let hop = Math.abs(Math.sin(phase)) * 0.16 * pace;
    if (state === 'windup') {
      tall = 0.72;
      reach = 1.12;
      tip = -0.28;
    } else if (state === 'lunge') {
      tall = 0.92;
      reach = 1.35;
      tip = 0.35;
      hop = 0.32 * Math.sin(Math.PI * Math.min(1, time / 0.26));
    } else if (creature.stunned > 0) {
      tip = Math.sin(this.clock * 14) * 0.16;
      tall = 0.86;
    }
    this.body.scale.y = damp(this.body.scale.y, tall, 20, dt);
    this.body.scale.z = damp(this.body.scale.z, reach, 20, dt);
    this.body.rotation.x = damp(this.body.rotation.x, tip, 18, dt);
    this.body.position.y = hop;
    this.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(phase * 1.0 + i * Math.PI) * 0.45 * pace + Math.sin(this.clock * 2 + i) * 0.05;
    });
  }
}

/** Drifts out of reach and lobs brine. */
export class BrinespitFigure extends CreatureFigure {
  constructor(materials) {
    super('brinespit', 0.85);
    this.net.position.y = 1.2;
    const palette = {
      skin: materials.tar(),
      sac: materials.lamp('#5fe8d8', 2.4),
      eyes: materials.lamp('#c9fff6', 3),
    };
    palette.skin.side = 2;
    this.skins = [palette.skin];
    this.lights = [palette.eyes];
    this.sac = palette.sac;
    this.throat = new Group();
    this.body.add(this.throat);
    this.feelers = Array.from({ length: 9 }, (_, i) => {
      const feeler = new Group();
      const angle = (i / 9) * TAU;
      feeler.position.set(Math.sin(angle) * 0.34, -0.12, Math.cos(angle) * 0.34);
      feeler.rotation.order = 'YXZ';
      feeler.rotation.y = angle;
      this.body.add(feeler);
      return feeler;
    });

    const rig = new RigBuilder();
    const cap = mould(new SphereGeometry(0.58, 44, 22, 0, TAU, 0, Math.PI * 0.6), (v) => {
      const low = Math.max(0, 0.35 - v.y);
      const around = Math.atan2(v.x, v.z);
      const frill = 1 + Math.sin(around * 9) * 0.16 * low + low * 0.25;
      v.x *= frill;
      v.z *= frill;
      v.y *= 0.92;
    });
    rig.add('body', 'skin', roughen(cap, 0.05, 3, 4.2));
    rig.add('body', 'skin', hoop(0.42, 0.07, 30), { at: [0, -0.02, 0], turn: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 7; i += 1) {
      const angle = (i - 3) * 0.33;
      rig.add('body', 'eyes', ball(i === 3 ? 0.075 : 0.042, 12, 9), { at: [Math.sin(angle) * 0.55, 0.16 + Math.abs(i - 3) * 0.035, Math.cos(angle) * 0.55], size: [1, 1, 0.6] });
    }
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * TAU;
      rig.add('body', 'skin', horn({ length: 0.24, radius: 0.04, curl: -0.07, sides: 6, rings: 5 }), { at: [Math.sin(angle) * 0.25, 0.45, Math.cos(angle) * 0.25], turn: [Math.cos(angle) * 0.6, 0, -Math.sin(angle) * 0.6] });
    }
    rig.add('throat', 'sac', roughen(new SphereGeometry(0.27, 24, 18), 0.03, 5, 2), { size: [1, 1.15, 1] });
    const joints = { body: this.body, throat: this.throat };
    this.feelers.forEach((feeler, i) => {
      joints[`feeler${i}`] = feeler;
      rig.add(`feeler${i}`, 'skin', horn({ length: 0.75 + (i % 3) * 0.22, radius: 0.052, curl: 0.22, rings: 10, sides: 7 }), { turn: [Math.PI - 0.1, 0, 0] });
    });
    rig.build(joints, palette);
  }

  update(dt, creature) {
    this.settle(dt, creature);
    const { state, time, speed } = creature;
    const pulse = Math.sin(this.clock * 2.6);
    const swell = state === 'windup' ? smooth(time / 0.6) : 0;
    this.body.position.y = 1.2 + Math.sin(this.clock * 1.7) * 0.1 - (creature.stunned > 0 ? 0.45 : 0);
    this.body.scale.set(1 + pulse * 0.03 + swell * 0.08, 1 - pulse * 0.05 + swell * 0.12, 1 + pulse * 0.03 + swell * 0.08);
    this.body.rotation.x = damp(this.body.rotation.x, state === 'windup' ? -0.5 : speed * 0.05, 10, dt);
    this.throat.scale.setScalar(1 + swell * 0.7);
    this.sac.color.copy(this.sac.userData.full).multiplyScalar(0.45 + swell * 1.6 + pulse * 0.08);
    this.feelers.forEach((feeler, i) => {
      feeler.rotation.x = 0.12 + Math.sin(this.clock * 2.6 + i * 1.3) * 0.2 - speed * 0.05;
      feeler.rotation.z = Math.cos(this.clock * 1.9 + i) * 0.16;
    });
  }
}

/** A crab the size of a cart, wearing half a boatyard. */
export class WrackbackFigure extends CreatureFigure {
  constructor(materials) {
    super('wrackback', 1.35);
    const palette = {
      skin: materials.tar(),
      shell: materials.shell(),
      bone: materials.bone(),
      barnacle: materials.barnacle(),
      wood: materials.driftwood(),
      eyes: materials.lamp('#74f2e2', 3.6),
    };
    this.skins = [palette.skin, palette.shell];
    this.lights = [palette.eyes];
    this.shell = palette.shell;
    this.shellRim = palette.shell.userData.uniforms.uRim.value.clone();
    this.claws = [1, -1].map((side) => {
      const claw = new Group();
      claw.position.set(side * 0.82, 0.62, 0.66);
      claw.rotation.set(0.1, side * -0.12, 0);
      this.body.add(claw);
      return claw;
    });
    this.legs = Array.from({ length: 6 }, (_, i) => {
      const leg = new Group();
      const side = i < 3 ? 1 : -1;
      leg.position.set(side * 0.78, 0.5, 0.32 - (i % 3) * 0.44);
      leg.rotation.order = 'YZX';
      leg.userData.turn = (side === 1 ? 0 : Math.PI) + side * ((i % 3) - 1) * 0.42;
      this.body.add(leg);
      return leg;
    });

    const rig = new RigBuilder();
    const dome = mould(new SphereGeometry(1, 48, 26, 0, TAU, 0, Math.PI * 0.56), (v) => {
      v.x *= 1.2;
      v.y = v.y * 0.92 + 0.05;
      v.z *= 1.04;
      v.y -= Math.max(0, v.z - 0.5) * 0.3;
    });
    const shell = roughen(dome, 0.1, 2.1, 7.4);
    rig.add('body', 'shell', shell, { at: [0, 0.6, 0] });
    rig.add('body', 'skin', roughen(new SphereGeometry(0.92, 30, 20), 0.05, 3, 1), { at: [0, 0.6, 0.02], size: [1.14, 0.42, 1.04] });
    const points = shell.attributes.position;
    const normals = shell.attributes.normal;
    const up = new Vector3(0, 1, 0);
    for (let i = 0; i < 34; i += 1) {
      const at = (i * 397 + 113) % points.count;
      if (points.getY(at) < 0.16) continue;
      const n = new Vector3().fromBufferAttribute(normals, at);
      const tilt = [Math.atan2(n.z, n.y), 0, -Math.asin(Math.max(-1, Math.min(1, n.x)))];
      const girth = 0.045 + ((i * 31) % 17) / 260;
      const spot = [points.getX(at), points.getY(at) + 0.6, points.getZ(at)];
      if (n.dot(up) < -0.1) continue;
      rig.add('body', 'barnacle', rod(girth * 1.35, girth * 0.7, girth * 1.7, 8), { at: spot, turn: tilt });
      rig.add('body', 'skin', rod(girth * 0.45, girth * 0.45, girth * 1.85, 7), { at: spot, turn: tilt });
    }
    rig.add('body', 'wood', new BoxGeometry(1.25, 0.07, 0.24), { at: [0.12, 1.43, -0.28], turn: [0.2, 0.5, 0.3] });
    rig.add('body', 'wood', new BoxGeometry(0.95, 0.06, 0.2), { at: [-0.42, 1.38, 0.02], turn: [-0.3, -0.7, -0.35] });
    rig.add('body', 'wood', rod(0.085, 0.06, 1.05, 10), { at: [-0.12, 1.78, -0.36], turn: [-0.42, 0, 0.34] });
    rig.add('body', 'wood', rod(0.03, 0.03, 0.62, 8), { at: [-0.22, 2.02, -0.45], turn: [0.3, 0.4, 1.3] });
    for (const side of [-1, 1]) {
      rig.add('body', 'skin', rod(0.045, 0.03, 0.34, 9), { at: [side * 0.24, 0.98, 0.94], turn: [0.35, 0, side * -0.25] });
      rig.add('body', 'eyes', ball(0.085, 14, 10), { at: [side * 0.29, 1.15, 1] });
      for (let i = 0; i < 3; i += 1) rig.add('body', 'bone', horn({ length: 0.24 - i * 0.04, radius: 0.04, tip: 0.006, curl: 0.05, sides: 6, rings: 4 }), { at: [side * (0.08 + i * 0.12), 0.52, 0.94], turn: [Math.PI - 0.5, 0, side * 0.35] });
    }
    const joints = { body: this.body };
    this.claws.forEach((claw, i) => {
      const name = `claw${i}`;
      const heft = i === 0 ? 1.2 : 0.95;
      joints[name] = claw;
      rig.add(name, 'skin', pill(0.15, 0.3), { at: [0, 0, 0.12], turn: [Math.PI / 2, 0, 0] });
      rig.add(name, 'shell', roughen(new SphereGeometry(0.3, 26, 18), 0.03, 5, 3 + i), { at: [0, 0, 0.52], size: [0.84 * heft, 0.86 * heft, 1.2 * heft] });
      rig.add(name, 'shell', horn({ length: 0.68 * heft, radius: 0.17 * heft, tip: 0.02, curl: 0.2 }), { at: [0, 0.13 * heft, 0.7], turn: [Math.PI / 2 - 0.26, 0, 0] });
      rig.add(name, 'shell', horn({ length: 0.56 * heft, radius: 0.13 * heft, tip: 0.02, curl: -0.18 }), { at: [0, -0.13 * heft, 0.7], turn: [Math.PI / 2 + 0.24, 0, 0] });
      for (let t = 0; t < 4; t += 1) rig.add(name, 'bone', horn({ length: 0.07, radius: 0.022, tip: 0.003, sides: 5, rings: 2 }), { at: [0, 0.1 * heft + t * 0.012, 0.84 + t * 0.09], turn: [Math.PI, 0, 0] });
    });
    this.legs.forEach((leg, i) => {
      const name = `leg${i}`;
      joints[name] = leg;
      rig.add(name, 'skin', pill(0.085, 0.42), { at: [0.26, 0.13, 0], turn: [0, 0, -1.12] });
      rig.add(name, 'shell', ball(0.1, 12, 9), { at: [0.52, 0.25, 0] });
      rig.add(name, 'skin', horn({ length: 0.86, radius: 0.085, tip: 0.012 }), { at: [0.52, 0.25, 0], turn: [0, 0, -2.52] });
    });
    rig.build(joints, palette);
  }

  update(dt, creature) {
    this.settle(dt, creature);
    const { state, time, speed, phase, attack } = creature;
    const pace = Math.min(1, speed / 2.4);
    let raise = 0.1 + Math.sin(this.clock * 1.4) * 0.05;
    let nod = 0;
    let low = 0;
    if (state === 'windup' && attack === 'slam') {
      raise = -1.25 * smooth(time / 0.6);
      nod = -0.3 * smooth(time / 0.6);
    } else if (state === 'windup') {
      nod = 0.16;
      low = -0.12 + Math.sin(this.clock * 46) * 0.02;
      raise = 0.25;
    } else if (state === 'slam') {
      raise = 0.55;
      nod = 0.26;
    } else if (state === 'charge') {
      raise = 0.2;
      nod = 0.2;
    } else if (creature.stunned > 0) {
      low = -0.22;
      raise = 0.7;
    }
    this.body.position.y = damp(this.body.position.y, low + Math.abs(Math.sin(phase * 2)) * 0.05 * pace, 16, dt);
    this.body.rotation.x = damp(this.body.rotation.x, nod, 14, dt);
    this.body.rotation.z = Math.sin(phase) * 0.05 * pace;
    this.claws.forEach((claw, i) => {
      claw.rotation.x = damp(claw.rotation.x, raise + i * 0.06, state === 'slam' ? 40 : 14, dt);
    });
    this.legs.forEach((leg, i) => {
      const beat = phase * 2 + (i % 2) * Math.PI + (i > 2 ? Math.PI : 0);
      leg.rotation.y = leg.userData.turn + Math.sin(beat) * 0.3 * pace;
      leg.rotation.z = Math.max(0, Math.cos(beat)) * 0.28 * pace;
    });
    // A cracked shell leaks the cold light inside it.
    this.shell.userData.uniforms.uRim.value
      .copy(this.shellRim)
      .multiplyScalar(creature.cracked > 0 ? 4.5 + Math.sin(this.clock * 9) : 1);
  }
}
