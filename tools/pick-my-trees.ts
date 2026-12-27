/**
 * Picks the trees behind "Make it like my tree". Run: node tools/pick-my-trees.ts, then paste the table into src/view/my-tree.ts.
 *
 * Nobody picks a tree by hand. For each age and shape it grows trees until it has 60 that aren't lopsided, and puts them in order of crowding (crowding.ts).
 * - Open: of the 12 least crowded, the one with the biggest share of young wood in good light.
 * - Average: the one in the middle.
 * - Crowded: of the 12 most crowded, the one with the smallest share in good light.
 * A tree planted this year has three or four short branches. In this engine it has no shape yet and can't be crowded, so it gets one tree, the middle one.
 * Seeds are hashes of a fixed text, all under one billion, so they can't meet the test trees in bench/split.json.
 */
import { createHash } from "node:crypto";
import type { Tree } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { branches } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { look } from "../src/view/game.ts";
import { SUMMERS } from "../src/view/my-tree.ts";
import { crowding } from "./crowding.ts";

const EACH = 60;
const FIFTH = EACH / 5;
const LOPSIDED = 0.4;

/** How far the middle of all live wood sits from the trunk, as a share of how far the wood reaches on average. 0 = even on all sides. */
export function lean(tree: Tree): number {
  const trunk = tree.nodes[0]!.position;
  const out = tree.nodes.filter((n) => n.alive).map((n) => [n.position[0] - trunk[0], n.position[2] - trunk[2]] as const);
  const sum = (f: (p: readonly [number, number]) => number) => out.reduce((s, p) => s + f(p), 0);
  return Math.hypot(sum((p) => p[0]), sum((p) => p[1])) / sum((p) => Math.hypot(...p));
}

export function row(shape: "one-trunk" | "open-center", years: number) {
  const all: { seed: number; tree: Tree; crowd: number }[] = [];
  for (let i = 0; all.length < EACH; i++) {
    const seed = Number(createHash("sha256").update(`cut-here/my-trees/${shape}/${years}/${i}`).digest().readBigUInt64BE() % 1_000_000_000n);
    const tree = grow(seed, shape, years);
    if (lean(tree) < LOPSIDED) all.push({ seed, tree, crowd: crowding(tree) });
  }
  all.sort((a, b) => a.crowd - b.crowd);
  const seen = (t: (typeof all)[number]) => ({ ...t, lit: look(engine, t.tree, 0).score.lit, branches: branches(t.tree).length });
  const byLight = (from: typeof all) => from.map(seen).sort((a, b) => b.lit - a.lit);
  return { open: byLight(all.slice(0, FIFTH))[0]!, average: seen(all[EACH / 2]!), crowded: byLight(all.slice(-FIFTH)).at(-1)! };
}

if (import.meta.main) {
  for (const [age, years] of Object.entries(SUMMERS)) for (const shape of ["one-trunk", "open-center"] as const) {
    for (const [crowd, t] of Object.entries(row(shape, years))) {
      console.log(`${age} ${shape} ${crowd}: seed ${t.seed}, ${t.crowd.toFixed(1)} m of young wood per cubic meter, ${Math.round(t.lit * 100)}% in good light, ${t.branches} branches`);
    }
  }
}
