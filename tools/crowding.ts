import { isYoungWood } from "../src/contract.ts";
import type { Tree } from "../src/contract.ts";

/** Meters of young wood in each cubic meter of the box around that wood. */
export function crowding(tree: Tree): number {
  const at = new Map(tree.nodes.map((n) => [n.id, n.position]));
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  let meters = 0;
  for (const n of tree.nodes) {
    if (!isYoungWood(tree, n) || n.parent === null) continue;
    const from = at.get(n.parent)!;
    meters += Math.hypot(...n.position.map((x, k) => x - from[k]!));
    n.position.forEach((x, k) => { low[k] = Math.min(low[k]!, x); high[k] = Math.max(high[k]!, x); });
  }
  return meters / high.reduce((v, h, k) => v * (h - low[k]!), 1);
}
