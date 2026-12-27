import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  NormalBlending,
  Points,
  ShaderMaterial,
} from 'three';

/** A fixed pool of soft dots, moved on the processor and drawn in one call. */
export class Particles {
  constructor(capacity, { glowing = true } = {}) {
    this.capacity = capacity;
    this.count = 0;
    this.motes = Array.from({ length: capacity }, () => ({}));
    this.position = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.tint = new BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.size = new BufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aTint', this.tint);
    geometry.setAttribute('aSize', this.size);
    geometry.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 900 } };
    this.points = new Points(
      geometry,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `
          attribute vec4 aTint;
          attribute float aSize;
          uniform float uScale;
          varying vec4 vTint;
          void main() {
            vTint = aTint;
            vec4 seen = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = min(aSize * uScale / max(0.2, -seen.z), 420.0);
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: `
          varying vec4 vTint;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float soft = 1.0 - smoothstep(${glowing ? '0.0' : '0.25'}, 1.0, r);
            if (soft <= 0.0) discard;
            gl_FragColor = vec4(vTint.rgb, vTint.a * soft);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: glowing ? AdditiveBlending : NormalBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = glowing ? 6 : 5;
  }

  /** mote: x y z, vx vy vz, life, size, grow, color [r g b], alpha, weight (fall), drag. */
  add(mote) {
    if (this.count >= this.capacity) return;
    const slot = this.motes[this.count];
    this.count += 1;
    Object.assign(slot, { vx: 0, vy: 0, vz: 0, grow: 0, alpha: 1, weight: 0, drag: 0, floor: false }, mote, { age: 0 });
  }

  update(dt) {
    for (let i = 0; i < this.count; ) {
      const mote = this.motes[i];
      mote.age += dt;
      if (mote.age >= mote.life) {
        this.count -= 1;
        this.motes[i] = this.motes[this.count];
        this.motes[this.count] = mote;
        continue;
      }
      const slow = Math.exp(-mote.drag * dt);
      mote.vx *= slow;
      mote.vz *= slow;
      mote.vy = mote.vy * slow - mote.weight * dt;
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      mote.z += mote.vz * dt;
      if (mote.floor && mote.y < 0.03) {
        mote.y = 0.03;
        mote.vy *= -0.3;
      }
      const t = mote.age / mote.life;
      this.position.setXYZ(i, mote.x, mote.y, mote.z);
      const [r, g, b] = mote.color;
      this.tint.setXYZW(i, r, g, b, mote.alpha * (t < 0.12 ? t / 0.12 : 1 - ((t - 0.12) / 0.88) ** 1.6));
      this.size.setX(i, Math.max(0, mote.size + mote.grow * t));
      i += 1;
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.position.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.size.needsUpdate = true;
  }

  clear() {
    this.count = 0;
  }
}
