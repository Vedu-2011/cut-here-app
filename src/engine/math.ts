import type { Vec3 } from "../contract.ts";

/**
 * Our own sine, cosine and power. Browsers may round Math.sin, Math.pow and Math.hypot differently, and then the same
 * seed would grow a different tree on another phone. These use only + - * / and Math.sqrt, which every browser must
 * round the same way.
 */

export const PI = 3.141592653589793;
const LN2 = 0.6931471805599453;

export function sin(x: number): number {
  x -= Math.round(x / (2 * PI)) * 2 * PI;
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  let term = x;
  let sum = x;
  for (let k = 2; k < 20; k += 2) {
    term *= (-x * x) / (k * (k + 1));
    sum += term;
  }
  return sum;
}

export const cos = (x: number): number => sin(x + PI / 2);

export function exp(x: number): number {
  const twos = Math.round(x / LN2);
  const r = x - twos * LN2;
  let term = 1;
  let sum = 1;
  for (let k = 1; k < 16; k++) {
    term *= r / k;
    sum += term;
  }
  for (let k = 0; k < twos; k++) sum *= 2;
  for (let k = 0; k > twos; k--) sum /= 2;
  return sum;
}

function log(x: number): number {
  let twos = 0;
  while (x > 1.5) { x /= 2; twos++; }
  while (x < 0.75) { x *= 2; twos--; }
  const z = (x - 1) / (x + 1);
  let power = z;
  let sum = z;
  for (let k = 3; k < 32; k += 2) {
    power *= z * z;
    sum += power / k;
  }
  return 2 * sum + twos * LN2;
}

/** x to the power p, for x of 0 or more. */
export const pow = (x: number, p: number): number => (x === 0 ? 0 : exp(p * log(x)));

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const size = (v: Vec3): number => Math.sqrt(dot(v, v));
export const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const along = (from: Vec3, way: Vec3, far: number): Vec3 =>
  [from[0] + way[0] * far, from[1] + way[1] * far, from[2] + way[2] * far];
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function unit(v: Vec3): Vec3 {
  const s = size(v);
  return [v[0] / s, v[1] / s, v[2] / s];
}

/** `way` tipped over by `angle`, toward the side given by `turn` (both in radians). */
export function tipped(way: Vec3, angle: number, turn: number): Vec3 {
  const a = unit(cross(way, way[1] < 0.99 && way[1] > -0.99 ? [0, 1, 0] : [1, 0, 0]));
  const b = cross(way, a);
  const c = cos(turn) * sin(angle);
  const s = sin(turn) * sin(angle);
  const k = cos(angle);
  return unit([way[0] * k + a[0] * c + b[0] * s, way[1] * k + a[1] * c + b[1] * s, way[2] * k + a[2] * c + b[2] * s]);
}

/** Random numbers from 0 up to 1 (mulberry32) for one node in one year. What happens on other branches doesn't change it. */
export function randomFor(seed: number, year: number, node: number): () => number {
  let a = (Math.imul(seed ^ Math.imul(year, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(node + 1, 0xc2b2ae35)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shortest distance between two straight pieces, a to b and c to d. */
export function gap(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const u = minus(b, a), v = minus(d, c), w = minus(a, c);
  const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), uw = dot(u, w), vw = dot(v, w);
  const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const flat = uu * vv - uv * uv;
  let s = flat > 1e-12 ? clamp((uv * vw - vv * uw) / flat) : 0;
  const t = clamp((uv * s + vw) / vv);
  s = clamp((uv * t - uw) / uu);
  return size(minus(along(a, u, s), along(c, v, t)));
}
