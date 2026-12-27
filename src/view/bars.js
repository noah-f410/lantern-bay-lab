import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const MOST = 24;

/** Small health bars over hurt creatures, all drawn together. */
export class Bars {
  constructor() {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    this.spot = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage);
    this.state = new InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(DynamicDrawUsage);
    geometry.setAttribute('aSpot', this.spot);
    geometry.setAttribute('aState', this.state);
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        vertexShader: `
          attribute vec3 aSpot;
          attribute vec2 aState;
          varying vec2 vSpot;
          varying vec2 vState;
          void main() {
            vSpot = uv;
            vState = aState;
            vec4 seen = viewMatrix * vec4(aSpot, 1.0);
            seen.xy += position.xy * vec2(0.92, 0.085) * clamp(-seen.z * 0.12, 0.3, 2.4);
            gl_Position = projectionMatrix * seen;
          }`,
        fragmentShader: `
          varying vec2 vSpot;
          varying vec2 vState;
          void main() {
            vec2 inset = min(vSpot, 1.0 - vSpot) * vec2(11.0, 1.0);
            float inside = step(0.2, min(inset.x, inset.y));
            float full = step((vSpot.x - 0.02) / 0.96, vState.x);
            vec3 color = mix(vec3(0.012, 0.02, 0.026), mix(vec3(0.05, 0.03, 0.03), vec3(0.95, 0.22, 0.13), full), inside);
            gl_FragColor = vec4(color, vState.y * mix(0.7, 0.95, inside * full));
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  update(creatures) {
    let count = 0;
    for (const creature of creatures) {
      if (count === MOST || !creature.alive || creature.hp >= creature.maxHp) continue;
      this.spot.setXYZ(count, creature.pos.x, creature.pos.y + creature.height + 0.42, creature.pos.z);
      this.state.setXY(count, Math.max(0, creature.hp / creature.maxHp), 1);
      count += 1;
    }
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    this.spot.needsUpdate = true;
    this.state.needsUpdate = true;
  }
}
