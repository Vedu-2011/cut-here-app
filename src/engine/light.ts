import { isYoungWood } from "../contract.ts";
import type { Tree, Vec3 } from "../contract.ts";
import { along, cos, cross, dot, exp, minus, PI, sin, size, unit } from "./math.ts";
import { hitsWall } from "./shade.ts";

/**
 * How much sun each spot gets next summer, next to a spot in the open (= 1).
 *
 * Straight rays go out from the middle of every young piece to an evenly bright sky. Wood and walls stop a ray. Leaves
 * dim it: the longer it runs through them, the less is left.
 *
 * The harness has its own light judge in bench/score.py. The two share these rules and no code. This one is made to be
 * quick: for each direction in the sky it lays the whole tree flat, as if you looked at it from there. A ray is then
 * just a dot, and only the wood and leaves drawn over that dot can be in its way.
 */

/** Square meters of leaf on a meter of young wood, and how far leaves reach out from it. Same as bench/leafsize.json (a test checks). */
export const LEAF = { leafAreaPerMeter: 0.1, leafReach: 0.08 };
export type Leaf = typeof LEAF;

/** Rays per spot. The judge uses 256. */
export const RAYS = 64;
/** One ball of leaves for each 10 cm of twig, or less. */
const PUFF_EVERY = 0.1;
/** Leaves that face every way block half their area. */
const LEAF_FACING = 0.5;
/** Edge of a square on the flat picture. It changes the speed, never the answer. */
const SQUARE = 0.08;
const BARK = 1e-6;

/** Directions all worth the same to a level spot: packed toward straight up, since low sky comes in at a slant. */
function skyWays(rays: number): Vec3[] {
  return Array.from({ length: rays }, (_, i) => {
    const flat = Math.sqrt((i + 0.5) / rays);
    const turn = i * PI * (3 - Math.sqrt(5));
    return [flat * cos(turn), Math.sqrt(1 - flat * flat), flat * sin(turn)];
  });
}

/** What lies over square s of the flat picture: `items[start[s]]` up to `items[start[s + 1]]`. */
class Picture {
  start = new Int32Array(1);
  items = new Int32Array(1);
  private box = new Int32Array(0);
  private readonly wide: number;
  private readonly high: number;
  constructor(wide: number, high: number) {
    this.wide = wide;
    this.high = high;
  }

  /** `edges` holds the left, right, bottom and top of each thing, in squares. */
  fill(edges: Float64Array): void {
    const { wide, high } = this;
    const many = edges.length / 4;
    if (this.start.length !== wide * high + 1) this.start = new Int32Array(wide * high + 1);
    if (this.box.length !== edges.length) this.box = new Int32Array(edges.length);
    const { start, box } = this;
    start.fill(0);
    for (let j = 0; j < edges.length; j++) {
      const last = (j & 2 ? high : wide) - 1;
      box[j] = Math.min(last, Math.max(0, Math.floor(edges[j]!)));
    }
    for (let j = 0; j < many; j++) {
      for (let y = box[j * 4 + 2]!; y <= box[j * 4 + 3]!; y++) {
        for (let x = box[j * 4]!; x <= box[j * 4 + 1]!; x++) start[y * wide + x]!++;
      }
    }
    for (let s = 1; s < start.length; s++) start[s]! += start[s - 1]!;
    const total = start[start.length - 1]!;
    if (this.items.length < total) this.items = new Int32Array(total * 2);
    for (let j = many - 1; j >= 0; j--) {
      for (let y = box[j * 4 + 2]!; y <= box[j * 4 + 3]!; y++) {
        for (let x = box[j * 4]!; x <= box[j * 4 + 1]!; x++) this.items[--start[y * wide + x]!] = j;
      }
    }
  }

  square(x: number, y: number): number {
    return Math.min(this.high - 1, Math.max(0, Math.floor(y))) * this.wide + Math.min(this.wide - 1, Math.max(0, Math.floor(x)));
  }
}

/** Share of full sun at the middle of every live piece aged 1 to 3, by node id. */
export function light(tree: Tree, leaf: Leaf = LEAF, rays = RAYS): Map<number, number> {
  const at = new Map(tree.nodes.map((n) => [n.id, n.position]));
  const wood = tree.nodes.filter((n) => n.parent !== null);
  const bars = wood.length;
  const foot: Vec3[] = wood.map((n) => at.get(n.parent!)!);
  const run: Vec3[] = wood.map((n, i) => minus(n.position, foot[i]!));
  const radius = Float64Array.from(wood, (n) => n.radius);

  // Balls of leaves, and whose they are.
  const balls: Vec3[] = [];
  const owner: number[] = [];
  const thick: number[] = []; // how fast a ray fades inside the ball, per meter
  const room = (4 / 3) * PI * leaf.leafReach * leaf.leafReach * leaf.leafReach;
  const spots: number[] = [];
  wood.forEach((n, i) => {
    if (!isYoungWood(tree, n)) return;
    spots.push(i);
    const long = size(run[i]!);
    const parts = Math.max(1, Math.ceil(long / PUFF_EVERY - 1e-9));
    for (let k = 0; k < parts; k++) {
      balls.push(along(foot[i]!, run[i]!, (k + 0.5) / parts));
      owner.push(i);
      thick.push((LEAF_FACING * leaf.leafAreaPerMeter * long) / parts / room);
    }
  });
  const spotAt = spots.map((i) => {
    let p = along(foot[i]!, run[i]!, 0.5);
    // Out of one limb can mean into the next, so look again until it stays put.
    for (let k = 0; k < 20; k++) {
      const next = outOfWood(p, i);
      if (next === p) break;
      p = next;
    }
    return p;
  });

  /** A twig's middle can lie inside a thick limb. Then its spot is on that limb's bark, or it would be dark for ever. */
  function outOfWood(p: Vec3, me: number): Vec3 {
    let limb = -1;
    let off: Vec3 = [0, 0, 0];
    for (let j = 0; j < bars; j++) {
      const r = radius[j]!;
      if (j === me || (limb >= 0 && r <= radius[limb]!)) continue;
      const a = foot[j]!, d = run[j]!;
      const wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2];
      const u = Math.min(1, Math.max(0, (wx * d[0] + wy * d[1] + wz * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])));
      const x = wx - d[0] * u, y = wy - d[1] * u, z = wz - d[2] * u;
      if (x * x + y * y + z * z >= r * r) continue;
      limb = j;
      off = [x, y, z];
    }
    if (limb < 0) return p;
    const far = size(off);
    const way = far > 1e-9 ? unit(off) : unit(cross(run[limb]!, Math.abs(run[limb]![1]) > 0.9 * size(run[limb]!) ? [1, 0, 0] : [0, 1, 0]));
    return along(p, way, radius[limb]! + BARK - far);
  }

  let reach = 0;
  for (const p of at.values()) reach = Math.max(reach, size(p));
  reach += leaf.leafReach + wood.reduce((most, n) => Math.max(most, n.radius), 0) + SQUARE;
  const across = Math.ceil((2 * reach) / SQUARE);
  const woodOver = new Picture(across, across);
  const leavesOver = new Picture(across, across);
  // x, y on the picture and how far toward the sky (z), for each bar's foot, each bar's run, and each ball.
  const bar = new Float64Array(bars * 6);
  const barLong = new Float64Array(bars); // squared, on the picture
  const barEdges = new Float64Array(bars * 4);
  const ball = new Float64Array(balls.length * 3);
  const ballEdges = new Float64Array(balls.length * 4);
  const sum = new Float64Array(spots.length);
  const r2 = leaf.leafReach * leaf.leafReach;

  for (const way of skyWays(rays)) {
    const side = unit(cross(way, way[1] < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const up = cross(way, side);
    for (let j = 0; j < bars; j++) {
      const a = foot[j]!, d = run[j]!, r = radius[j]!;
      const x = dot(a, side), y = dot(a, up), dx = dot(d, side), dy = dot(d, up);
      bar[j * 6] = x; bar[j * 6 + 1] = y; bar[j * 6 + 2] = dot(a, way);
      bar[j * 6 + 3] = dx; bar[j * 6 + 4] = dy; bar[j * 6 + 5] = dot(d, way);
      barLong[j] = dx * dx + dy * dy;
      barEdges[j * 4] = (Math.min(x, x + dx) - r + reach) / SQUARE;
      barEdges[j * 4 + 1] = (Math.max(x, x + dx) + r + reach) / SQUARE;
      barEdges[j * 4 + 2] = (Math.min(y, y + dy) - r + reach) / SQUARE;
      barEdges[j * 4 + 3] = (Math.max(y, y + dy) + r + reach) / SQUARE;
    }
    woodOver.fill(barEdges);
    for (let j = 0; j < balls.length; j++) {
      const x = dot(balls[j]!, side), y = dot(balls[j]!, up);
      ball[j * 3] = x; ball[j * 3 + 1] = y; ball[j * 3 + 2] = dot(balls[j]!, way);
      ballEdges[j * 4] = (x - leaf.leafReach + reach) / SQUARE;
      ballEdges[j * 4 + 1] = (x + leaf.leafReach + reach) / SQUARE;
      ballEdges[j * 4 + 2] = (y - leaf.leafReach + reach) / SQUARE;
      ballEdges[j * 4 + 3] = (y + leaf.leafReach + reach) / SQUARE;
    }
    leavesOver.fill(ballEdges);

    for (let s = 0; s < spots.length; s++) {
      const p = spotAt[s]!, me = spots[s]!;
      const x = dot(p, side), y = dot(p, up), z = dot(p, way);
      const sx = (x + reach) / SQUARE, sy = (y + reach) / SQUARE;
      if (tree.walls.some((w) => hitsWall(p, way, w)) || behindWood(x, y, z, me, woodOver.square(sx, sy))) continue;
      let fade = 0;
      const { start, items } = leavesOver;
      const square = leavesOver.square(sx, sy);
      for (let k = start[square]!; k < start[square + 1]!; k++) {
        const j = items[k]!;
        if (owner[j] === me) continue;
        const dx = ball[j * 3]! - x, dy = ball[j * 3 + 1]! - y;
        const h2 = r2 - dx * dx - dy * dy;
        if (h2 <= 0) continue;
        const h = Math.sqrt(h2), mid = ball[j * 3 + 2]! - z;
        if (mid + h > 0) fade += thick[j]! * (mid + h - Math.max(0, mid - h));
      }
      sum[s]! += fade > 0 ? exp(-fade) : 1;
    }
  }

  /** Does the ray that starts at height z over the dot (x, y) touch one of these bars? */
  function behindWood(x: number, y: number, z: number, me: number, square: number): boolean {
    const { start, items } = woodOver;
    for (let k = start[square]!; k < start[square + 1]!; k++) {
      const j = items[k]!;
      if (j === me) continue;
      const wx = x - bar[j * 6]!, wy = y - bar[j * 6 + 1]!, wz = z - bar[j * 6 + 2]!;
      const dx = bar[j * 6 + 3]!, dy = bar[j * 6 + 4]!, dz = bar[j * 6 + 5]!;
      const r = radius[j]!;
      let u = barLong[j]! > 1e-18 ? (wx * dx + wy * dy) / barLong[j]! : dz > 0 ? 1 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = wx - u * dx, ey = wy - u * dy;
      if (ex * ex + ey * ey >= r * r) continue;
      if (u * dz >= wz) return true;
      // The line meets the bar below the spot. The ray only starts inside it if the spot itself is that close.
      let v = (wx * dx + wy * dy + wz * dz) / (barLong[j]! + dz * dz);
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      const fx = wx - v * dx, fy = wy - v * dy, fz = wz - v * dz;
      if (fx * fx + fy * fy + fz * fz < r * r) return true;
    }
    return false;
  }

  return new Map(spots.map((i, s) => [wood[i]!.id, sum[s]! / rays]));
}
