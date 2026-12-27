import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';

const LENGTH = 18;
const LASTS = 0.17;

/** The streak a swung tool leaves behind it. */
export class Trail {
  constructor(color) {
    this.samples = [];
    this.position = new BufferAttribute(new Float32Array(LENGTH * 6), 3).setUsage(DynamicDrawUsage);
    this.fade = new BufferAttribute(new Float32Array(LENGTH * 4), 2).setUsage(DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < LENGTH - 1; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aFade', this.fade);
    geometry.setIndex(index);
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        uniforms: { uColor: { value: new Color(color) } },
        vertexShader: `
          attribute vec2 aFade;
          varying vec2 vFade;
          void main() {
            vFade = aFade;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec2 vFade;
          void main() {
            float light = vFade.x * vFade.x * (0.12 + 0.88 * vFade.y * vFade.y);
            gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.94, 0.82), 0.45 * vFade.y) * 1.7, light * 0.8);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  update(dt, joints, hot) {
    for (const sample of this.samples) sample.age += dt;
    this.samples = this.samples.filter((sample) => sample.age < LASTS);
    if (hot) {
      const tip = joints.muzzle.getWorldPosition(new Vector3());
      const root = joints.grip.getWorldPosition(new Vector3()).lerp(tip, 0.42);
      this.samples.unshift({ tip, root, age: 0 });
      this.samples.length = Math.min(this.samples.length, LENGTH);
    }
    this.mesh.visible = this.samples.length > 1;
    if (!this.mesh.visible) return;
    this.samples.forEach(({ tip, root, age }, i) => {
      const left = 1 - age / LASTS;
      this.position.setXYZ(i * 2, root.x, root.y, root.z);
      this.position.setXYZ(i * 2 + 1, tip.x, tip.y, tip.z);
      this.fade.setXY(i * 2, left, 0);
      this.fade.setXY(i * 2 + 1, left, 1);
    });
    this.mesh.geometry.setDrawRange(0, (this.samples.length - 1) * 6);
    this.position.needsUpdate = true;
    this.fade.needsUpdate = true;
  }

  clear() {
    this.samples = [];
    this.mesh.visible = false;
  }
}
