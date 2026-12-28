import { isYoungWood } from "../contract.ts";
import type { Tree, Vec3 } from "../contract.ts";
import { LEAF } from "../engine/light.ts";
import { along, cos, cross, exp, minus, PI, sin, size, unit } from "../engine/math.ts";
import { hitsWall } from "../engine/shade.ts";

/**
 * One grown tree, looked at so that "what if this branch weren't there?" costs almost nothing.
 *
 * light() in the engine says how much sun each spot gets. This keeps more: for every ray it writes down WHICH piece is in
 * the way, and how much it lets through. Then taking a branch away is only leaving its pieces out of a product, and one
 * grown tree can answer the question for hundreds of cuts. With nothing taken away it gives the same light as light().
 *
 * What it can't know is how the tree would have grown after that cut. So the search uses it to pick cuts worth trying,
 * and then grows the tree again to see what they really do.
 */
export interface Look {
  /** Pieces of the grown tree, as places in tree.nodes. */
  parent: Int32Array;
  ids: Int32Array;
  /** Which piece each spot sits on. */
  spots: Int32Array;
  rays: number;
  /** What is in the way of ray r of spot s: things[start[s * rays + r]] up to start[s * rays + r + 1]. */
  start: Int32Array;
  /** The piece a thing belongs to. Walls belong to piece 0, which never goes. */
  owner: Int32Array;
  /** Share of the ray it lets through. Wood and walls: 0. */
  through: Float64Array;
}

const PUFF_EVERY = 0.1;
const LEAF_FACING = 0.5;
const SQUARE = 0.08;
const BARK = 1e-6;

export function skyWays(rays: number): Vec3[] {
  return Array.from({ length: rays }, (_, i) => {
    const flat = Math.sqrt((i + 0.5) / rays);
    const turn = i * PI * (3 - Math.sqrt(5));
    return [flat * cos(turn), Math.sqrt(1 - flat * flat), flat * sin(turn)];
  });
}

/** Things sorted by the square of the flat picture they lie over. */
class Squares {
  start = new Int32Array(1);
  items = new Int32Array(1);
  private box = new Int32Array(0);
  fill(edges: Float64Array, many: number, across: number): void {
    if (this.start.length !== across * across + 1) this.start = new Int32Array(across * across + 1);
    if (this.box.length < many * 4) this.box = new Int32Array(many * 4);
    const { start, box } = this;
    start.fill(0);
    for (let j = 0; j < many * 4; j++) {
      const c = Math.floor(edges[j]!);
      box[j] = c < 0 ? 0 : c >= across ? across - 1 : c;
    }
    for (let j = 0; j < many * 4; j += 4) {
      for (let y = box[j + 2]!; y <= box[j + 3]!; y++) for (let x = box[j]!; x <= box[j + 1]!; x++) start[y * across + x]!++;
    }
    for (let s = 1; s < start.length; s++) start[s]! += start[s - 1]!;
    const total = start[start.length - 1]!;
    if (this.items.length < total) this.items = new Int32Array(total * 2);
    for (let j = many - 1; j >= 0; j--) {
      const b = j * 4;
      for (let y = box[b + 2]!; y <= box[b + 3]!; y++) for (let x = box[b]!; x <= box[b + 1]!; x++) this.items[--start[y * across + x]!] = j;
    }
  }
}

/** The same list with room for twice `many`. */
function bigger<T extends Int32Array | Float64Array>(list: T, many: number): T {
  const next = new (list.constructor as new (n: number) => T)(many * 2);
  next.set(list);
  return next;
}

/** `stays` marks pieces that no cut will take off. A ray that hits one is dark for good, so the rest of its way is left out. */
export function look(tree: Tree, rays: number, stays?: Uint8Array): Look {
  const { nodes } = tree;
  const count = nodes.length;
  const place = new Map(nodes.map((n, i) => [n.id, i]));
  const parent = Int32Array.from(nodes, (n) => (n.parent === null ? -1 : place.get(n.parent)!));
  const foot = new Float64Array(count * 3);
  const run = new Float64Array(count * 3);
  const radius = Float64Array.from(nodes, (n) => n.radius);
  const box = new Float64Array(count * 6);
  for (let i = 1; i < count; i++) {
    const a = nodes[parent[i]!]!.position, b = nodes[i]!.position;
    for (let k = 0; k < 3; k++) {
      foot[i * 3 + k] = a[k]!;
      run[i * 3 + k] = b[k]! - a[k]!;
      box[i * 6 + k] = Math.min(a[k]!, b[k]!) - radius[i]! - BARK;
      box[i * 6 + 3 + k] = Math.max(a[k]!, b[k]!) + radius[i]! + BARK;
    }
  }
  const footOf = (i: number): Vec3 => [foot[i * 3]!, foot[i * 3 + 1]!, foot[i * 3 + 2]!];
  const runOf = (i: number): Vec3 => [run[i * 3]!, run[i * 3 + 1]!, run[i * 3 + 2]!];

  const spots: number[] = [];
  const balls: number[] = [];
  const ownerOf: number[] = [];
  const thick: number[] = [];
  const room = (4 / 3) * PI * LEAF.leafReach * LEAF.leafReach * LEAF.leafReach;
  for (let i = 1; i < count; i++) {
    if (!isYoungWood(tree, nodes[i]!)) continue;
    spots.push(i);
    const long = size(runOf(i));
    const parts = Math.max(1, Math.ceil(long / PUFF_EVERY - 1e-9));
    for (let k = 0; k < parts; k++) {
      balls.push(...along(footOf(i), runOf(i), (k + 0.5) / parts));
      ownerOf.push(i);
      thick.push((LEAF_FACING * LEAF.leafAreaPerMeter * long) / parts / room);
    }
  }

  // Pieces by the square of ground they stand over, so each spot only checks its own surroundings.
  let half = 0;
  for (let j = 6; j < box.length; j++) half = Math.max(half, Math.abs(box[j]!));
  const wide = Math.ceil((2 * half) / SQUARE) + 1;
  const ground = new Squares();
  const sides = new Float64Array(count * 4);
  sides[0] = 1; // piece 0 again: an empty box
  sides[2] = 1;
  for (let j = 1; j < count; j++) {
    sides[j * 4] = (box[j * 6]! + half) / SQUARE;
    sides[j * 4 + 1] = (box[j * 6 + 3]! + half) / SQUARE;
    sides[j * 4 + 2] = (box[j * 6 + 2]! + half) / SQUARE;
    sides[j * 4 + 3] = (box[j * 6 + 5]! + half) / SQUARE;
  }
  ground.fill(sides, count, wide);

  /** A twig's middle can lie inside a thick limb. Then the spot is on that limb's bark. Same rule as light(). */
  const outOfWood = (p: Vec3, me: number): Vec3 => {
    let limb = -1;
    let off: Vec3 = [0, 0, 0];
    const square = Math.floor((p[2] + half) / SQUARE) * wide + Math.floor((p[0] + half) / SQUARE);
    for (let k = ground.start[square]!, end = ground.start[square + 1]!; k < end; k++) {
      const j = ground.items[k]!, b = j * 6;
      if (p[0] < box[b]! || p[0] > box[b + 3]! || p[2] < box[b + 2]! || p[2] > box[b + 5]! || p[1] < box[b + 1]! || p[1] > box[b + 4]!) continue;
      const r = radius[j]!;
      if (j === me || (limb >= 0 && r <= radius[limb]!)) continue;
      const d = runOf(j), w = minus(p, footOf(j));
      const u = Math.min(1, Math.max(0, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])));
      const gap: Vec3 = [w[0] - d[0] * u, w[1] - d[1] * u, w[2] - d[2] * u];
      if (gap[0] * gap[0] + gap[1] * gap[1] + gap[2] * gap[2] >= r * r) continue;
      limb = j;
      off = gap;
    }
    if (limb < 0) return p;
    const far = size(off);
    const d = runOf(limb);
    const way = far > 1e-9 ? unit(off) : unit(cross(d, Math.abs(d[1]) > 0.9 * size(d) ? [1, 0, 0] : [0, 1, 0]));
    return along(p, way, radius[limb]! + BARK - far);
  };
  const spotAt = new Float64Array(spots.length * 3);
  spots.forEach((i, s) => {
    let p = along(footOf(i), runOf(i), 0.5);
    for (let k = 0; k < 20; k++) {
      const next = outOfWood(p, i);
      if (next === p) break;
      p = next;
    }
    spotAt.set(p, s * 3);
  });

  let reach = 0, widest = 0;
  for (const n of nodes) {
    reach = Math.max(reach, size(n.position));
    widest = Math.max(widest, n.radius);
  }
  reach += LEAF.leafReach + widest + SQUARE;
  const across = Math.ceil((2 * reach) / SQUARE);
  const woodOver = new Squares(), leavesOver = new Squares();
  const bar = new Float64Array(count * 6);
  const barLong = new Float64Array(count);
  const barFar = new Float64Array(count);
  const barEdges = new Float64Array(count * 4);
  const ball = new Float64Array(balls.length);
  const ballEdges = new Float64Array(ownerOf.length * 4);
  const LEAF_REACH = LEAF.leafReach, r2 = LEAF_REACH * LEAF_REACH;
  const ballAt = Float64Array.from(balls), leafOwner = Int32Array.from(ownerOf), leafThick = Float64Array.from(thick);
  // Rays are taken one at a time, so what is found lands here first and is put in spot order at the end.
  let foundOwner = new Int32Array(spots.length * rays * 8), foundThrough = new Float64Array(spots.length * rays * 8);
  const from = new Int32Array(spots.length * rays), upTo = new Int32Array(spots.length * rays);
  let found = 0;
  const ways = skyWays(rays);
  for (let r = 0; r < rays; r++) {
    const way = ways[r]!;
    const side = unit(cross(way, way[1] < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const up = cross(way, side);
    const [wx, wy, wz] = way, [sx, sy, sz] = side, [ux, uy, uz] = up;
    for (let j = 1; j < count; j++) {
      const w = radius[j]!, a = j * 3, b = j * 6, e = j * 4;
      const x = foot[a]! * sx + foot[a + 1]! * sy + foot[a + 2]! * sz, y = foot[a]! * ux + foot[a + 1]! * uy + foot[a + 2]! * uz;
      const dx = run[a]! * sx + run[a + 1]! * sy + run[a + 2]! * sz, dy = run[a]! * ux + run[a + 1]! * uy + run[a + 2]! * uz;
      bar[b] = x; bar[b + 1] = y; bar[b + 2] = foot[a]! * wx + foot[a + 1]! * wy + foot[a + 2]! * wz;
      bar[b + 3] = dx; bar[b + 4] = dy; bar[b + 5] = run[a]! * wx + run[a + 1]! * wy + run[a + 2]! * wz;
      barLong[j] = dx * dx + dy * dy;
      barFar[j] = Math.max(bar[b + 2]!, bar[b + 2]! + bar[b + 5]!) + w;
      barEdges[e] = ((dx < 0 ? x + dx : x) - w + reach) / SQUARE;
      barEdges[e + 1] = ((dx < 0 ? x : x + dx) + w + reach) / SQUARE;
      barEdges[e + 2] = ((dy < 0 ? y + dy : y) - w + reach) / SQUARE;
      barEdges[e + 3] = ((dy < 0 ? y : y + dy) + w + reach) / SQUARE;
    }
    // Piece 0 has no length. An empty box keeps it out of every square.
    barEdges[0] = 1; barEdges[1] = 0; barEdges[2] = 1; barEdges[3] = 0;
    woodOver.fill(barEdges, count, across);
    for (let j = 0; j < leafOwner.length; j++) {
      const a = j * 3, e = j * 4;
      const x = ballAt[a]! * sx + ballAt[a + 1]! * sy + ballAt[a + 2]! * sz, y = ballAt[a]! * ux + ballAt[a + 1]! * uy + ballAt[a + 2]! * uz;
      ball[a] = x; ball[a + 1] = y; ball[a + 2] = ballAt[a]! * wx + ballAt[a + 1]! * wy + ballAt[a + 2]! * wz;
      ballEdges[e] = (x - LEAF.leafReach + reach) / SQUARE;
      ballEdges[e + 1] = (x + LEAF.leafReach + reach) / SQUARE;
      ballEdges[e + 2] = (y - LEAF.leafReach + reach) / SQUARE;
      ballEdges[e + 3] = (y + LEAF.leafReach + reach) / SQUARE;
    }
    leavesOver.fill(ballEdges, ownerOf.length, across);

    spots: for (let s = 0; s < spots.length; s++) {
      const me = spots[s]!, at = s * rays + r;
      from[at] = found;
      const ax = spotAt[s * 3]!, ay = spotAt[s * 3 + 1]!, az = spotAt[s * 3 + 2]!;
      const x = ax * sx + ay * sy + az * sz, y = ax * ux + ay * uy + az * uz, z = ax * wx + ay * wy + az * wz;
      if (tree.walls.length && tree.walls.some((w) => hitsWall([ax, ay, az], way, w))) {
        if (found === foundOwner.length) {
          foundOwner = bigger(foundOwner, found + 1);
          foundThrough = bigger(foundThrough, found + 1);
        }
        foundOwner[found] = 0;
        foundThrough[found++] = 0;
        upTo[at] = found;
        continue;
      }
      const cx = Math.floor((x + reach) / SQUARE), cy = Math.floor((y + reach) / SQUARE);
      const square = cy * across + cx;
      const most = found + woodOver.start[square + 1]! - woodOver.start[square]! + leavesOver.start[square + 1]! - leavesOver.start[square]!;
      if (most > foundOwner.length) {
        foundOwner = bigger(foundOwner, most);
        foundThrough = bigger(foundThrough, most);
      }
      for (let k = woodOver.start[square]!, end = woodOver.start[square + 1]!; k < end; k++) {
        const j = woodOver.items[k]!;
        // Behind the spot, or the spot's own piece.
        if (barFar[j]! < z || j === me) continue;
        const b = j * 6;
        const px = x - bar[b]!, py = y - bar[b + 1]!, pz = z - bar[b + 2]!;
        const dx = bar[b + 3]!, dy = bar[b + 4]!, dz = bar[b + 5]!, w = radius[j]!, long = barLong[j]!;
        let u = long > 1e-18 ? (px * dx + py * dy) / long : dz > 0 ? 1 : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = px - u * dx, ey = py - u * dy;
        if (ex * ex + ey * ey >= w * w) continue;
        let hit = u * dz >= pz;
        if (!hit) {
          let v = (px * dx + py * dy + pz * dz) / (long + dz * dz);
          v = v < 0 ? 0 : v > 1 ? 1 : v;
          const fx = px - v * dx, fy = py - v * dy, fz = pz - v * dz;
          hit = fx * fx + fy * fy + fz * fz < w * w;
        }
        if (!hit) continue;
        if (stays?.[j]) {
          foundOwner[from[at]!] = j;
          foundThrough[from[at]!] = 0;
          found = from[at]! + 1;
          upTo[at] = found;
          continue spots;
        }
        foundOwner[found] = j;
        foundThrough[found++] = 0;
      }
      for (let k = leavesOver.start[square]!, end = leavesOver.start[square + 1]!; k < end; k++) {
        const j = leavesOver.items[k]!, a = j * 3;
        if (ball[a + 2]! + LEAF_REACH <= z || leafOwner[j] === me) continue;
        const dx = ball[a]! - x, dy = ball[a + 1]! - y;
        const h2 = r2 - dx * dx - dy * dy;
        if (h2 <= 0) continue;
        const h = Math.sqrt(h2), mid = ball[a + 2]! - z;
        if (mid + h <= 0) continue;
        foundOwner[found] = leafOwner[j]!;
        foundThrough[found++] = exp(-leafThick[j]! * (mid + h - Math.max(0, mid - h)));
      }
      upTo[at] = found;
    }
  }

  const start = new Int32Array(spots.length * rays + 1);
  const owner = new Int32Array(found), through = new Float64Array(found);
  let filled = 0;
  for (let i = 0; i < from.length; i++) {
    start[i] = filled;
    for (let k = from[i]!; k < upTo[i]!; k++) {
      owner[filled] = foundOwner[k]!;
      through[filled++] = foundThrough[k]!;
    }
  }
  start[from.length] = filled;
  return { parent, ids: Int32Array.from(nodes, (n) => n.id), spots: Int32Array.from(spots), rays, start, owner, through };
}

/** Share of full sun at each spot, with the pieces marked in `gone` left out. Spots on those pieces get -1. */
export function sunWithout(l: Look, gone: Uint8Array): Float64Array {
  const { spots, rays, start, owner, through } = l;
  const sun = new Float64Array(spots.length);
  for (let s = 0; s < spots.length; s++) {
    if (gone[spots[s]!]) {
      sun[s] = -1;
      continue;
    }
    let sum = 0;
    for (let i = s * rays, end = i + rays; i < end; i++) {
      let left = 1;
      for (let k = start[i]!, stop = start[i + 1]!; k < stop && left > 0; k++) if (!gone[owner[k]!]) left *= through[k]!;
      sum += left;
    }
    sun[s] = sum / rays;
  }
  return sun;
}
