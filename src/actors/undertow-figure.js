import { BoxGeometry, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import { TAU, damp, lerp, smooth } from '../core/math.js';
import { RigBuilder, mould, roughen } from './rig.js';
import { ball, horn, rod } from './shapes.js';
import { Tentacle } from './tentacle.js';

const ASLEEP = -6.4;
const AWAKE = 1.1;

/** Something old that wears a drowned ship the way a hermit crab wears a shell. */
export class UndertowFigure {
  constructor(materials) {
    this.kind = 'undertow';
    this.clock = 0;
    this.root = new Group();
    this.heave = new Group();
    this.mound = new Group();
    this.eye = new Group();
    this.upperLid = new Group();
    this.lowerLid = new Group();
    this.gaze = new Vector3(0, 0, 20);
    const palette = {
      hide: materials.tar(),
      lid: materials.tar(),
      bone: materials.bone(),
      barnacle: materials.barnacle(),
    };
    this.skins = [palette.hide, palette.lid];
    this.iris = materials.eye();

    const rig = new RigBuilder();
    const bulk = mould(new SphereGeometry(8, 84, 52), (v) => {
      v.x *= 1.22;
      v.y *= 0.74;
      // A brow and cheeks around the socket.
      const front = Math.max(0, v.z / 8);
      const socket = Math.hypot(v.x / 1.1, v.y - 2.7);
      v.z += front * 1.5 * Math.exp(-((socket - 3) ** 2) / 1.6);
      v.z -= front * 2.2 * Math.exp(-(socket ** 2) / 2.6);
    });
    roughen(bulk, 0.75, 0.32, 5.1);
    roughen(bulk, 0.2, 1.4, 2.3);
    rig.add('mound', 'hide', bulk);
    for (let i = 0; i < 11; i += 1) {
      const across = (i - 5) / 5;
      const length = 2.7 - Math.abs(across) * 1.1 + (i % 2) * 0.5;
      rig.add('mound', 'bone', horn({ length, radius: 0.32, tip: 0.03, curl: -0.7, sides: 10, rings: 10 }), { at: [across * 5.4, -1.5 + across * across * 1.2, 7.3 - across * across * 2.6], turn: [1.15, across * 0.55, -across * 0.35] });
    }
    const points = bulk.attributes.position;
    const normals = bulk.attributes.normal;
    for (let i = 0; i < 130; i += 1) {
      const at = (i * 1237 + 401) % points.count;
      const y = points.getY(at);
      const nearEye = Math.hypot(points.getX(at), y - 2.7) < 3 && points.getZ(at) > 0;
      if (y < -2.4 || nearEye) continue;
      const nx = normals.getX(at);
      const turn = [Math.atan2(normals.getZ(at), normals.getY(at)), 0, -Math.asin(Math.max(-1, Math.min(1, nx)))];
      const girth = 0.16 + ((i * 29) % 23) / 60;
      const spot = [points.getX(at), y, points.getZ(at)];
      rig.add('mound', 'barnacle', rod(girth * 1.3, girth * 0.66, girth * 1.5, 9), { at: spot, turn });
      rig.add('mound', 'hide', rod(girth * 0.42, girth * 0.42, girth * 1.6, 8), { at: spot, turn });
    }
    // Only the front half of each lid is ever seen, so half a sphere apiece is enough.
    rig.add('upperLid', 'lid', roughen(new SphereGeometry(2.16, 44, 20, 0, TAU, 0, Math.PI / 2), 0.05, 1.6, 9));
    rig.add('lowerLid', 'lid', roughen(new SphereGeometry(2.14, 44, 20, 0, TAU, Math.PI / 2, Math.PI / 2), 0.05, 1.6, 3));
    for (let i = 0; i < 9; i += 1) {
      const a = (i - 4) * 0.26;
      rig.add('upperLid', 'bone', horn({ length: 0.55, radius: 0.1, tip: 0.01, curl: -0.14, sides: 7, rings: 5 }), { at: [Math.sin(a) * 2.12, 0.1, Math.cos(a) * 2.12], turn: [1.2, a, 0] });
    }
    rig.build({ mound: this.mound, upperLid: this.upperLid, lowerLid: this.lowerLid }, palette);

    this.eyeball = new Mesh(new SphereGeometry(1.95, 48, 36), this.iris);
    this.eye.position.set(0, 2.75, 6.75);
    this.eye.add(this.eyeball, this.upperLid, this.lowerLid);
    this.mound.add(this.eye);

    this.ship = new Group();
    const wreck = materials.prop('dutch_ship_medium');
    if (wreck) {
      wreck.rotation.y = -Math.PI / 2;
      this.ship.add(wreck);
    } else {
      this.ship.add(new Mesh(new BoxGeometry(5, 5, 20), palette.barnacle));
    }
    this.ship.position.set(0, 4.7, -1.4);

    this.feelers = [
      { x: 7.2, z: 1.5, yaw: 0.9, length: 15 },
      { x: -7.2, z: 1.5, yaw: -0.9, length: 15 },
      { x: 8.4, z: -3.5, yaw: 1.7, length: 18 },
      { x: -8.4, z: -3.5, yaw: -1.7, length: 18 },
    ].map(({ x, z, yaw, length }, i) => {
      const material = materials.arm();
      const feeler = new Tentacle({ length, radius: 1.05, material, rings: 26, sides: 11 });
      feeler.mesh.position.set(x, -3.4, z);
      feeler.mesh.rotation.y = yaw;
      this.mound.add(feeler.mesh);
      this.skins.push(material);
      return { feeler, beat: i * 1.7 };
    });

    this.heave.add(this.mound, this.ship);
    this.root.add(this.heave);
    this.root.traverse((node) => {
      if (node.isMesh) node.castShadow = false;
    });
  }

  update(dt, boss) {
    this.clock += dt;
    const t = this.clock;
    const { rise, sink, lid } = boss;
    const awake = smooth(rise);
    const shudder = boss.shudder * 0.35;
    this.root.position.set(boss.home.x, 0, boss.home.z);
    this.heave.position.set(
      Math.sin(t * 37) * shudder,
      lerp(ASLEEP, AWAKE, awake) + Math.sin(t * 0.7) * lerp(0.12, 0.4, awake) - sink * 17,
      Math.cos(t * 31) * shudder,
    );
    this.heave.rotation.set(
      lerp(0, 0.05, awake) + Math.sin(t * 0.55) * 0.025 - sink * 0.35,
      Math.sin(t * 0.31) * 0.05,
      Math.sin(t * 0.47) * 0.03 + sink * 0.3,
    );
    this.mound.position.y = lerp(-5, 0, awake);
    this.ship.rotation.set(-0.16 * awake, 0.14 * awake, 0.21 * awake + Math.sin(t * 0.9) * 0.02);

    const k = 1 - Math.exp(-5 * dt);
    this.gaze.lerp(boss.gaze, k);
    this.eyeball.lookAt(this.gaze);
    this.upperLid.rotation.x = damp(this.upperLid.rotation.x, lerp(0.1, -0.86, lid), 14, dt);
    this.lowerLid.rotation.x = damp(this.lowerLid.rotation.x, lerp(-0.1, 0.72, lid), 14, dt);
    this.iris.uniforms.uTime.value = t;
    this.iris.uniforms.uPain.value = damp(this.iris.uniforms.uPain.value, boss.pain, 6, dt);
    this.iris.uniforms.uFlash.value = boss.flash;
    for (const skin of this.skins) skin.userData.uniforms.uFlash.value = boss.flash * 0.35;

    for (const { feeler, beat } of this.feelers) {
      const curl = 0.75 + 0.35 * Math.sin(t * 0.5 + beat);
      feeler.mesh.visible = rise > 0.02;
      feeler.shape(
        (s) => 1.75 - 1.5 * s * s * curl + Math.sin(t * 0.9 + beat + s * 4) * 0.35 * s,
        (s) => Math.sin(t * 0.6 + beat * 2 + s * 3) * 0.6 * s,
      );
    }
  }
}

/** One of the arms that reaches onto the quay. */
export class ArmFigure {
  constructor(materials) {
    this.kind = 'arm';
    this.clock = Math.random() * 10;
    this.root = new Group();
    this.skin = materials.arm();
    this.tentacle = new Tentacle({ length: 17, radius: 0.95, material: this.skin });
    this.tip = new Mesh(ball(0.16, 12, 10), materials.glow('#74f2e2', 3));
    this.root.add(this.tentacle.mesh, this.tip);
  }

  update(dt, arm) {
    this.clock += dt;
    const t = this.clock;
    const { anchor, fall, charge, emerge } = arm;
    this.root.visible = emerge > 0.001;
    if (!this.root.visible) return;
    const depth = -2.7;
    this.root.position.set(anchor.x, depth - (1 - smooth(emerge)) * 16, anchor.z);
    this.root.rotation.y = arm.yaw;
    const raised = (s) =>
      Math.PI / 2 +
      Math.sin(t * 1.5 + s * 3.4) * 0.3 * s +
      (0.35 + charge * 0.5) * s -
      charge * 0.9 * s ** 4;
    const lying = (s) => {
      if (s < 0.16) return 1.15;
      if (s < 0.3) return lerp(1.15, -0.3, smooth((s - 0.16) / 0.14));
      if (s < 0.42) return lerp(-0.3, 0, (s - 0.3) / 0.12);
      if (anchor.pier && s > 0.62) return -0.55 * smooth((s - 0.62) / 0.15);
      return Math.sin(t * 5 + s * 9) * 0.05;
    };
    const deck = (z) => (z > 2.2 && !(anchor.pier && z > 7.6) ? -depth : -20);
    this.tentacle.shape(
      (s) => lerp(raised(s), lying(s), fall),
      (s) => Math.sin(t * 1.1 + s * 4) * lerp(0.35, 0.1, fall) * s,
      fall > 0.75 ? deck : null,
    );
    this.tip.position.copy(this.tentacle.spine[this.tentacle.rings]);
    this.skin.userData.uniforms.uCharge.value = Math.max(charge, arm.state === 'rest' ? 0.12 : 0);
    this.skin.userData.uniforms.uFlash.value = arm.flash;
  }
}
