/** All drawing code for the graphics chip. Colors are plain screen colors: nothing converts them later. */

const COMMON = /* glsl */ `
uniform vec3 uGroundNear;
uniform vec3 uGroundFar;
uniform float uShade;
vec3 groundColor(vec2 p) {
  float d = length(p);
  vec3 c = mix(uGroundNear, uGroundFar, smoothstep(1.0, 16.0, d));
  // Bare soil in a ring under the tree, and faint mown rows.
  c = mix(c * vec3(0.86, 0.78, 0.76), c, smoothstep(0.62, 0.66, d + 0.025 * sin(atan(p.y, p.x) * 11.0) + 0.02 * sin(atan(p.y, p.x) * 23.0)));
  float row = smoothstep(-0.2, 0.2, sin(p.x * 2.6 + p.y * 0.4)) - 0.5;
  return c * (1.0 + 0.035 * row * smoothstep(14.0, 3.0, d));
}
vec3 lit(vec3 base, vec3 n, float glow) {
  float key = max(0.0, dot(n, normalize(vec3(-0.55, 0.62, 0.56))));
  float rim = max(0.0, dot(n, normalize(vec3(0.75, 0.35, -0.56))));
  float sky = 0.5 + 0.5 * n.y;
  vec3 c = base * (0.52 + 0.26 * sky + 0.42 * key) + vec3(1.0, 0.66, 0.36) * rim * 0.20;
  return mix(c, base * (0.82 + 0.18 * sky), glow);
}`;

/** The tree stands on a turntable: the sky, the sun and the ground stay put. */
const TURN = /* glsl */ `
uniform float uTurn;
uniform float uGrow;
vec3 turned(vec3 p) {
  float c = cos(uTurn), s = sin(uTurn);
  return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}
float ease(float t) { t = clamp(t, 0.0, 1.0); return 1.0 - pow(1.0 - t, 3.0); }
// Where the sun drops a shadow on the ground.
vec3 onGround(vec3 p) { return vec3(p.x + p.y * 0.62, 0.0, p.z + p.y * 0.42); }`;

export const skyVertex = /* glsl */ `
uniform mat4 uInverse;
varying vec3 vRay;
void main() {
  vec4 far = uInverse * vec4(position.xy, 1.0, 1.0);
  vec4 near = uInverse * vec4(position.xy, -1.0, 1.0);
  vRay = far.xyz / far.w - near.xyz / near.w;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const skyFragment = /* glsl */ `
precision highp float;
${COMMON}
uniform vec3 uEye;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform vec3 uSun;
uniform vec3 uHillFar;
uniform vec3 uHillNear;
varying vec3 vRay;
void main() {
  vec3 r = normalize(vRay);
  float side = r.x / -r.z;
  float up = r.y / -r.z;
  vec3 c = mix(uSkyLow, uSkyTop, smoothstep(0.0, 0.62, up));
  float sun = length(vec2(side - 0.30, up - 0.085));
  c = mix(c, uSun, 0.55 * exp(-sun * 5.0));
  c = mix(c, uSun, smoothstep(0.062, 0.058, sun));
  float far = 0.050 + 0.018 * sin(side * 5.0 + 1.0) + 0.009 * sin(side * 13.0);
  float near = 0.020 + 0.012 * sin(side * 7.0 + 4.0) + 0.005 * sin(side * 21.0 + 2.0);
  c = mix(c, uHillFar, smoothstep(far + 0.0015, far - 0.0015, up));
  c = mix(c, uHillNear, smoothstep(near + 0.0015, near - 0.0015, up));
  if (up < 0.0) {
    vec3 p = uEye + r * (uEye.y / -r.y);
    c = mix(groundColor(p.xz), uGroundFar, smoothstep(6.0, 30.0, -p.z));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const WOOD_AT = /* glsl */ `
attribute vec2 aRadius;
attribute vec4 aOrigin;
uniform float uPixel;
uniform float uLeast;
uniform vec3 uFall;     // x: how far around it has tipped, y: how far down it has moved, z: 1 while it is a cut piece
uniform vec3 uFallAt;
uniform vec3 uFallAxis;
vec3 spin(vec3 p, vec3 k, float a) { return p * cos(a) + cross(k, p) * sin(a) + k * dot(k, p) * (1.0 - cos(a)); }
vec3 fallen(vec3 p) {
  if (uFall.z < 0.5) return p;
  p = uFallAt + spin(p - uFallAt, uFallAxis, uFall.x);
  p.y -= uFall.y;
  // Twigs that would poke into the ground are pressed flat on it.
  return vec3(p.x, p.y < 0.02 ? 0.02 + 0.06 * (p.y - 0.02) : p.y, p.z);
}
uniform float uMarked;
vec3 woodAt(float least) {
  float g = ease(uGrow / 0.75);
  vec3 c = mix(position, mix(aOrigin.xyz, position, g), aOrigin.w);
  float r = mix(aRadius.y, aRadius.x, g) * mix(1.0, 0.35 + 0.65 * g, aOrigin.w);
  vec3 middle = turned(fallen(c));
  // Never thinner than about a pixel, so small twigs don't flicker.
  float w = (projectionMatrix * modelViewMatrix * vec4(middle, 1.0)).w;
  r = max(r, least * w / uPixel);
  return turned(fallen(c + normal * r));
}`;

export const woodVertex = /* glsl */ `
${TURN}
${WOOD_AT}
attribute vec3 aColor;
attribute float aMark;
varying vec3 vColor;
varying vec3 vNormal;
varying float vMark;
void main() {
  vec3 n = uFall.z < 0.5 ? normal : spin(normal, uFallAxis, uFall.x);
  vNormal = turned(n);
  vColor = aColor;
  vMark = aMark;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(woodAt(aMark > 0.5 ? uMarked : uLeast), 1.0);
}`;

export const woodFragment = /* glsl */ `
precision highp float;
${COMMON}
uniform float uGlow;
uniform float uDim;
uniform vec3 uSkyLow;
varying vec3 vColor;
varying vec3 vNormal;
varying float vMark;
void main() {
  vec3 c = lit(vColor, normalize(vNormal), uGlow);
  c = mix(c, mix(c, uSkyLow, 0.42), uDim);
  vec3 red = lit(vec3(0.83, 0.15, 0.23), normalize(vNormal), 0.6);
  vec3 soft = lit(vec3(0.95, 0.45, 0.42), normalize(vNormal), 0.6);
  if (vMark > 1.5) c = red; else if (vMark > 0.5) c = soft;
  gl_FragColor = vec4(c, 1.0);
}`;

export const woodShadowVertex = /* glsl */ `
${TURN}
${WOOD_AT}
varying vec2 vGround;
void main() {
  vec3 p = onGround(woodAt(0.5));
  vGround = p.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const shadowFragment = /* glsl */ `
precision highp float;
${COMMON}
varying vec2 vGround;
void main() {
  gl_FragColor = vec4(groundColor(vGround) * mix(vec3(1.0), vec3(0.70, 0.62, 0.74), uShade), 1.0);
}`;

const LEAF_AT = /* glsl */ `
attribute vec4 iAt;
attribute vec3 iDir;
attribute vec4 iOrigin;
attribute float iTime;
mat3 facing(vec3 z) {
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.001), z));
  return mat3(x, cross(z, x), z);
}
vec3 leafAt(mat3 m) {
  float g = ease(uGrow / 0.75);
  float open = ease((uGrow - iTime) / 0.3);
  vec3 at = mix(iAt.xyz, mix(iOrigin.xyz, iAt.xyz, g), iOrigin.w);
  return turned(at + m * position * iAt.w * open);
}`;

export const leafVertex = /* glsl */ `
${TURN}
${LEAF_AT}
attribute vec3 iColor;
varying vec3 vColor;
varying vec3 vNormal;
void main() {
  mat3 m = facing(iDir);
  vNormal = turned(m * normal);
  vColor = iColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(leafAt(m), 1.0);
}`;

export const leafFragment = /* glsl */ `
precision highp float;
${COMMON}
uniform float uGlow;
varying vec3 vColor;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  gl_FragColor = vec4(lit(vColor, n.y < 0.0 ? -n : n, max(uGlow, 0.35)), 1.0);
}`;

export const leafShadowVertex = /* glsl */ `
${TURN}
${LEAF_AT}
varying vec2 vGround;
void main() {
  vec3 p = onGround(leafAt(facing(iDir)));
  vGround = p.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

/** Small balls: fruit, and the pale ends where something was cut. */
export const roundVertex = /* glsl */ `
${TURN}
uniform float uPixel;
attribute vec4 iAt;
attribute float iTime;
varying vec3 vNormal;
void main() {
  float open = ease((uGrow - iTime) / 0.14);
  vNormal = normal;
  vec3 at = turned(iAt.xyz);
  float w = (projectionMatrix * modelViewMatrix * vec4(at, 1.0)).w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at + position * max(iAt.w, 2.8 * w / uPixel) * open, 1.0);
}`;

const ROUND = (color: string, shine: string) => /* glsl */ `
precision highp float;
${COMMON}
uniform float uGlow;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec3 c = lit(vec3(${color}), n, max(uGlow, 0.3));
  c += vec3(${shine}) * pow(max(0.0, dot(n, normalize(vec3(-0.45, 0.7, 0.6)))), 24.0);
  gl_FragColor = vec4(c, 1.0);
}`;
export const fruitFragment = ROUND("1.0, 0.76, 0.16", "0.5");
export const woundFragment = ROUND("0.98, 0.90, 0.76", "0.1");
