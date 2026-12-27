import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, IcosahedronGeometry } from "three";
import type { Tree, TreeNode, Vec3 } from "../contract.ts";
import { isYoungWood, woodAge } from "../contract.ts";
import { GOOD_LIGHT } from "./engine-port.ts";
import { mapOf } from "./branches.ts";

/** Turns a tree into triangles. Colors are 0 to 1, already in screen color. */

type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const TWIG = rgb("#7C4636");
const OLD = rgb("#3B2833");
const DEAD = rgb("#A79A90");
export const NEW_SHOOT = rgb("#C9E04A");
export const LEAF = rgb("#4C8B3A");
const LEAF_BRIGHT = rgb("#6BA63F");
export const SHADED = rgb("#4B3B6B");

/** Dark to warm: how much sun a spot gets. */
const RAMP: [number, Rgb][] = [
  [0, rgb("#3A2B5C")], [0.15, rgb("#6E3B70")], [0.3, rgb("#D2603F")], [0.55, rgb("#F5A83B")], [1, rgb("#FFF0B0")],
];
export function sunColor(share: number): Rgb {
  for (let i = 1; i < RAMP.length; i++) {
    const [to, b] = RAMP[i]!;
    const [from, a] = RAMP[i - 1]!;
    if (share <= to) return mix(a, b, Math.max(0, (share - from) / (to - from)));
  }
  return RAMP.at(-1)![1];
}

/** Old and dead wood carries no leaves, so its light is not measured. Off the ramp on purpose: it must not read as "dark". */
const UNMEASURED = rgb("#8D9BB0");

export type Paint = "plain" | "answer" | "light";

function woodColor(tree: Tree, n: TreeNode, paint: Paint, light: Map<number, number>): Rgb {
  if (paint === "light") {
    const share = light.get(n.id);
    return share === undefined ? UNMEASURED : sunColor(share);
  }
  if (!n.alive) return DEAD;
  if (paint === "answer" && n.yearMade === tree.year) return NEW_SHOOT;
  return mix(TWIG, OLD, Math.min(1, (woodAge(tree, n) - 1) / 4));
}

/** Where a new shoot starts, so it can grow out of that spot. */
function growOrigins(tree: Tree): Map<number, Vec3> {
  const { byId } = mapOf(tree);
  const out = new Map<number, Vec3>();
  for (const n of tree.nodes) {
    if (n.yearMade !== tree.year || n.parent === null) continue;
    out.set(n.id, out.get(n.parent) ?? byId.get(n.parent)!.position);
  }
  return out;
}

export interface WoodMesh {
  geometry: BufferGeometry;
  /** Which piece each vertex belongs to. */
  owner: Int32Array;
}

/**
 * Every piece is a short tube. The two ends of neighboring pieces share a ring, so branches bend without gaps.
 * `before` = the same tree one season earlier, so trunks can thicken as they grow.
 */
export function woodMesh(tree: Tree, paint: Paint, light: Map<number, number>, before: Tree | null, only?: ReadonlySet<number>): WoodMesh {
  const { byId } = mapOf(tree);
  const old = before && mapOf(before).byId;
  const origins = before ? growOrigins(tree) : new Map<number, Vec3>();
  const pieces = tree.nodes.filter((n) => n.parent !== null && (!only || only.has(n.id)));
  const sidesOf = (n: TreeNode) => (n.radius > 0.012 ? 8 : 5);
  let verts = 0;
  let tris = 0;
  for (const n of pieces) {
    verts += (sidesOf(n) + 1) * 2;
    tris += sidesOf(n) * 2;
  }
  const center = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const radius = new Float32Array(verts * 2);
  const color = new Float32Array(verts * 3);
  const origin = new Float32Array(verts * 4);
  const mark = new Float32Array(verts);
  const owner = new Int32Array(verts);
  const index = new Uint32Array(tris * 3);

  // A direction across each piece, carried along the branch so the tube doesn't twist.
  const across = new Map<number, Vec3>();
  for (const n of tree.nodes) {
    const d = n.direction;
    const from = (n.parent !== null && across.get(n.parent)) || (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    let u = from as Vec3;
    let k = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
    if (Math.abs(k) > 0.95) {
      u = Math.abs(d[0]) < 0.5 ? [1, 0, 0] : [0, 0, 1];
      k = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
    }
    const v: Vec3 = [u[0] - d[0] * k, u[1] - d[1] * k, u[2] - d[2] * k];
    const l = Math.hypot(...v);
    across.set(n.id, [v[0] / l, v[1] / l, v[2] / l]);
  }

  let v = 0;
  let f = 0;
  for (const n of pieces) {
    const p = byId.get(n.parent!)!;
    const sides = sidesOf(n);
    const c = woodColor(tree, n, paint, light);
    const o = origins.get(n.id);
    const rOld = old?.get(n.id)?.radius ?? n.radius;
    const pOld = old?.get(p.id)?.radius ?? p.radius;
    const smooth = n.axis === "main" && p.parent !== null;
    const flare = p.parent === null ? 1.35 : 1.12;
    const base = v;
    for (let end = 0; end < 2; end++) {
      const ring = end === 0 && smooth ? p : n;
      const at = end === 0 ? p.position : n.position;
      const u = across.get(ring.id)!;
      const d = ring.direction;
      const w: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const tip = end === 1 && !mapOf(tree).kids.has(n.id) ? 0.6 : 1;
      const r = end === 0 ? (smooth ? Math.min(p.radius, n.radius * 1.6) : n.radius * flare) : n.radius * tip;
      const r0 = end === 0 ? (smooth ? Math.min(pOld, rOld * 1.6) : rOld * flare) : rOld * tip;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const co = Math.cos(a);
        const si = Math.sin(a);
        for (let k = 0; k < 3; k++) {
          center[v * 3 + k] = at[k]!;
          normal[v * 3 + k] = u[k]! * co + w[k]! * si;
          color[v * 3 + k] = c[k]!;
          origin[v * 4 + k] = o ? o[k]! : at[k]!;
        }
        origin[v * 4 + 3] = o ? 1 : 0;
        radius[v * 2] = r;
        radius[v * 2 + 1] = r0;
        owner[v] = n.id;
        v++;
      }
    }
    for (let s = 0; s < sides; s++) {
      const a = base + s;
      const b = base + sides + 1 + s;
      index.set([a, a + 1, b, b, a + 1, b + 1], f);
      f += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(center, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("aRadius", new BufferAttribute(radius, 2));
  geometry.setAttribute("aColor", new BufferAttribute(color, 3));
  geometry.setAttribute("aOrigin", new BufferAttribute(origin, 4));
  geometry.setAttribute("aMark", new BufferAttribute(mark, 1));
  geometry.setIndex(new BufferAttribute(index, 1));
  return { geometry, owner };
}

/** A small folded leaf: two halves along the middle line. */
function leafShape(): { position: number[]; normal: number[] } {
  const base = [0, 0, 0];
  const tip = [0, -0.06, 1];
  const left = [0.33, 0.1, 0.42];
  const right = [-0.33, 0.1, 0.42];
  const position = [base, tip, left, base, right, tip].flat();
  const face = (a: number[], b: number[], c: number[]) => {
    const p = b.map((x, i) => x - a[i]!);
    const q = c.map((x, i) => x - a[i]!);
    const n = [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
    const l = Math.hypot(...n) * Math.sign(n[1]!);
    return n.map((x) => x / l);
  };
  const a = face(base, tip, left);
  const b = face(base, right, tip);
  return { position, normal: [a, a, a, b, b, b].flat() };
}

/** Same number every time for the same piece and slot. Only for how leaves sit, never for growth. */
const scatter = (id: number, k: number) => {
  const x = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

export function leafMesh(tree: Tree, paint: Paint, light: Map<number, number>, growing: boolean): InstancedBufferGeometry {
  const { kids } = mapOf(tree);
  const origins = growing ? growOrigins(tree) : new Map<number, Vec3>();
  const top = Math.max(...tree.nodes.map((n) => n.position[1]), 0.1);
  const at: number[] = [];
  const dir: number[] = [];
  const color: number[] = [];
  const origin: number[] = [];
  const time: number[] = [];
  for (const n of tree.nodes) {
    if (!isYoungWood(tree, n)) continue;
    const isNew = n.yearMade === tree.year;
    const leaves = kids.has(n.id) ? (isNew ? 2 : 1) : 4;
    const share = light.get(n.id) ?? 0;
    for (let i = 0; i < leaves; i++) {
      const turn = n.id * 2.4 + i * 2.6 + scatter(n.id, i);
      const out: Vec3 = [Math.cos(turn), 0.05 + 0.5 * scatter(n.id, i + 7), Math.sin(turn)];
      const d = out.map((x, k) => x + n.direction[k]! * 0.55);
      const l = Math.hypot(...d);
      const size = 0.09 + 0.05 * scatter(n.id, i + 3);
      at.push(...n.position, size);
      dir.push(d[0]! / l, d[1]! / l, d[2]! / l);
      let c: Rgb;
      if (paint === "light") c = sunColor(share);
      else if (share < GOOD_LIGHT) c = mix(SHADED, LEAF, 0.12 * scatter(n.id, i + 11));
      else if (isNew) c = mix(NEW_SHOOT, LEAF_BRIGHT, 0.25 * scatter(n.id, i + 11));
      else c = mix(LEAF, LEAF_BRIGHT, Math.min(1, (share - GOOD_LIGHT) * 1.1) * 0.8 + 0.2 * scatter(n.id, i + 11));
      color.push(...c);
      const o = origins.get(n.id);
      origin.push(...(o ?? n.position), o ? 1 : 0);
      time.push(0.1 + 0.35 * (n.position[1] / top) + 0.15 * scatter(n.id, i + 5));
    }
  }
  const shape = leafShape();
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(shape.position), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(shape.normal), 3));
  g.setAttribute("iAt", new InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute("iDir", new InstancedBufferAttribute(new Float32Array(dir), 3));
  g.setAttribute("iColor", new InstancedBufferAttribute(new Float32Array(color), 3));
  g.setAttribute("iOrigin", new InstancedBufferAttribute(new Float32Array(origin), 4));
  g.setAttribute("iTime", new InstancedBufferAttribute(new Float32Array(time), 1));
  g.instanceCount = time.length;
  return g;
}

export interface Round { at: Vec3; radius: number; /** When it pops up during the summer, 0 to 1. */ time?: number }

export function roundMesh(rounds: readonly Round[]): InstancedBufferGeometry {
  const ball = new IcosahedronGeometry(1, 1);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", ball.getAttribute("position"));
  g.setAttribute("normal", ball.getAttribute("normal"));
  g.setAttribute("iAt", new InstancedBufferAttribute(new Float32Array(rounds.flatMap((r) => [...r.at, r.radius])), 4));
  g.setAttribute("iTime", new InstancedBufferAttribute(new Float32Array(rounds.map((r) => r.time ?? -1)), 1));
  g.instanceCount = rounds.length;
  return g;
}

export function fruitMesh(tree: Tree, fruit: readonly number[]): InstancedBufferGeometry {
  const { byId } = mapOf(tree);
  const trunk = tree.nodes[0]!.radius;
  return roundMesh(fruit.map((id) => {
    const p = byId.get(id)!.position;
    const radius = 0.036 + 0.01 * scatter(id, 1);
    // Next to the trunk it hangs a little further out, so it never sits half inside the wood.
    const from = Math.hypot(p[0], p[2]) || 1;
    const out = 1 + Math.max(0, trunk + radius - from) / from;
    return { at: [p[0] * out, p[1] - radius * 1.4, p[2] * out], radius, time: 0.7 + 0.15 * scatter(id, 2) };
  }));
}
