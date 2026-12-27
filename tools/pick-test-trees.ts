/**
 * Picks the ten trees of /test: 3 sparse, 4 medium, 3 dense, least crowded first. Run: node tools/pick-test-trees.ts
 *
 * Nobody picks a tree by hand, and nothing here looks at light, cuts or scores.
 * - Seeds are hashes of a fixed text, all under one billion, so they can't meet the test trees in bench/split.json.
 * - Crowded = meters of young wood in each cubic meter of the box around that wood.
 * - The two lines between the groups are the thirds of 360 other practice trees (90 of each shape, 6 to 10 years old).
 * - No leaning trees: a wall shades them, and the page doesn't draw that wall, so a person couldn't see why it is dark.
 * - All ten are middle-sized: big enough to need pruning, small enough to tap on a phone.
 * - In each group: put the trees in order of crowding, cut that row in equal parts, take the middle tree of each part.
 */
import { createHash } from "node:crypto";
import { SHAPES, isYoungWood } from "../src/contract.ts";
import type { Shape, Tree } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";

const BILLION = 1_000_000_000n;
/** Below this is sparse, from the next one on is dense. */
const LINES = [2.1, 3.2] as const;
const PIECES = [250, 600] as const;
const EACH_SHAPE = 30;

function crowding(tree: Tree): number {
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

const all: { seed: number; shape: Shape; years: number; crowd: number; pieces: number }[] = [];
for (const shape of SHAPES.filter((s) => s !== "leaning")) for (let i = 0; i < EACH_SHAPE; i++) {
  const seed = Number(createHash("sha256").update(`cut-here/ten-trees/${shape}/${i}`).digest().readBigUInt64BE() % BILLION);
  const years = 6 + (i % 5);
  const tree = grow(seed, shape, years);
  if (tree.nodes.length < PIECES[0] || tree.nodes.length > PIECES[1]) continue;
  all.push({ seed, shape, years, crowd: crowding(tree), pieces: tree.nodes.length });
}
all.sort((a, b) => a.crowd - b.crowd);

const groups = [
  { name: "sparse", take: 3, from: all.filter((t) => t.crowd < LINES[0]) },
  { name: "medium", take: 4, from: all.filter((t) => t.crowd >= LINES[0] && t.crowd < LINES[1]) },
  { name: "dense", take: 3, from: all.filter((t) => t.crowd >= LINES[1]) },
];
for (const { name, take, from } of groups) {
  for (let k = 0; k < take; k++) {
    const t = from[Math.floor(((k + 0.5) / take) * from.length)]!;
    console.log(`  { seed: ${t.seed}, shape: "${t.shape}", years: ${t.years}, group: "${name}" }, // ${t.crowd.toFixed(2)} m of young wood per cubic meter, ${t.pieces} pieces`);
  }
}
