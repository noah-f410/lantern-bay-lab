import { AdditiveBlending, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const sheet = new PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);

/** A licking flame that always turns to face the camera but stays upright. */
export class Flame {
  constructor(width, height, seed = 0) {
    this.uniforms = { uTime: { value: seed * 13 }, uGlow: { value: 0 } };
    this.mesh = new Mesh(
      sheet,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `
          varying vec2 vSpot;
          void main() {
            vSpot = uv;
            vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
            vec4 root = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float wide = length(modelMatrix[0].xyz);
            float tall = length(modelMatrix[1].xyz);
            root.xyz += right * position.x * wide + vec3(0.0, position.y * tall, 0.0);
            gl_Position = projectionMatrix * viewMatrix * root;
          }`,
        fragmentShader: `
          uniform float uTime;
          uniform float uGlow;
          varying vec2 vSpot;
          float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float cloud(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y);
          }
          void main() {
            float y = vSpot.y;
            float x = (vSpot.x - 0.5) * 2.0;
            float broad = cloud(vec2(x * 1.7, y * 2.1 - uTime * 2.0));
            float fine = cloud(vec2(x * 4.1 + 5.0, y * 4.3 - uTime * 3.4));
            float bend = (broad - 0.5) * 1.1 * y + (fine - 0.5) * 0.35 * y;
            float width = mix(0.66, 0.05, pow(y, 0.75));
            float body = 1.0 - smoothstep(width * 0.2, width, abs(x + bend));
            body *= smoothstep(0.0, 0.1, y) * (1.0 - smoothstep(0.35, 0.95, y + (fine - 0.5) * 0.6));
            vec3 color = mix(vec3(1.0, 0.2, 0.03), vec3(1.0, 0.74, 0.3), smoothstep(0.15, 0.85, body));
            gl_FragColor = vec4(color * (1.2 + body * 3.4), body * uGlow);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    );
    this.mesh.scale.set(width, height, 1);
    this.mesh.renderOrder = 5;
  }

  update(dt, glow) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uGlow.value = glow;
    this.mesh.visible = glow > 0.02;
  }
}
