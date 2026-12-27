import type { Tree, Vec3 } from "../contract.ts";
import { gap } from "./math.ts";

/** Two pieces of different branches rub when less than this is left between their bark, in meters. */
const TOUCH = 0.01;
/** Only wood this thick moves enough in the wind to hurt another branch, in meters. */
const HEAVY = 0.004;
const CELL = 0.25;

/**
 * Where branches rub: ids of the pieces that get hurt, the thinner one of each pair, if it is alive. Wood that grows from the same
 * fork touches there by nature, so pieces that are close along the tree don't count.
 */
export function rubbing(tree: Pick<Tree, "nodes">): Set<number> {
  const { nodes } = tree;
  const place = new Map(nodes.map((n, i) => [n.id, i]));
  const parent = nodes.map((n) => (n.parent === null ? -1 : place.get(n.parent)!));
  const hurt = new Set<number>();
  const cells = new Map<number, number[]>();
  const cell = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  const mid = (i: number): Vec3 => {
    const a = nodes[parent[i]!]!.position, b = nodes[i]!.position;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  };
  const near = (i: number, j: number) => {
    const up = [i];
    for (let k = 0, p = i; k < 4 && parent[p]! >= 0; k++) up.push((p = parent[p]!));
    for (let k = 0, p = j; k <= 4 && p >= 0; k++, p = parent[p]!) if (up.includes(p)) return true;
    return false;
  };
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.radius < HEAVY) continue;
    const m = mid(i);
    const [x, y, z] = [Math.floor(m[0] / CELL), Math.floor(m[1] / CELL), Math.floor(m[2] / CELL)];
    for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (let c = z - 1; c <= z + 1; c++) {
      for (const j of cells.get(cell(a, b, c)) ?? []) {
        const o = nodes[j]!;
        const far = gap(nodes[parent[i]!]!.position, n.position, nodes[parent[j]!]!.position, o.position);
        if (far >= n.radius + o.radius + TOUCH || near(i, j)) continue;
        const thin = n.radius <= o.radius ? n : o;
        if (thin.alive) hurt.add(thin.id);
      }
    }
    const key = cell(x, y, z);
    const there = cells.get(key);
    if (there) there.push(i);
    else cells.set(key, [i]);
  }
  return hurt;
}
