import { BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector3 } from 'three';

/** Rain in a box that travels with the camera, so a few hundred drops are enough. */
export class Rain {
  constructor(count = 1100) {
    const seeds = new Float32Array(count * 6);
    const ends = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const seed = [Math.random(), Math.random(), Math.random()];
      seeds.set([...seed, ...seed], i * 6);
      ends[i * 2 + 1] = 1;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(seeds, 3));
    geometry.setAttribute('aEnd', new BufferAttribute(ends, 1));
    this.uniforms = { uTime: { value: 0 }, uStrength: { value: 0 }, uEye: { value: new Vector3() } };
    this.lines = new LineSegments(
      geometry,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `
          attribute float aEnd;
          uniform float uTime;
          uniform vec3 uEye;
          varying float vFade;
          void main() {
            vec3 box = vec3(34.0, 17.0, 34.0);
            vec3 p = position * box + uTime * vec3(1.6, -19.0 - position.x * 6.0, 4.4);
            p = mod(p - uEye, box) - box * 0.5 + uEye;
            p += aEnd * vec3(-0.035, 0.44, -0.1);
            vec4 seen = viewMatrix * vec4(p, 1.0);
            vFade = smoothstep(0.6, 3.0, -seen.z) * smoothstep(17.0, 8.0, -seen.z) * (0.35 + 0.65 * aEnd);
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: `
          uniform float uStrength;
          varying float vFade;
          void main() {
            gl_FragColor = vec4(vec3(0.5, 0.62, 0.7), vFade * uStrength * 0.2);
          }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 8;
  }

  update(dt, eye, strength) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uEye.value.copy(eye);
    this.uniforms.uStrength.value = strength;
    this.lines.visible = strength > 0.01;
  }
}
