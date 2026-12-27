/**
 * Picks the ten trees of /test: 3 sparse, 4 medium, 3 dense, least crowded first. Run: node tools/pick-test-trees.ts
 *
 * Nobody picks a tree by hand. The rules, in order:
 * - Seeds are hashes of a fixed text, all under one billion, so they can't meet the test trees in bench/split.json.
 * - No leaning trees: a wall shades them, and the page doesn't draw that wall, so a person couldn't see why it is dark.
 * - All are middle-sized: big enough to need pruning, small enough to tap on a phone.
 * - Room to improve: one summer later the simple rules give at least ROOM more good light than no cuts.
 * - Crowded = meters of young wood in each cubic meter of the box around that wood. The two lines between the groups
 *   cut the trees that are left into thirds.
 * - In each group: put the trees in order of crowding, cut that row in equal parts, take the middle tree of each part.
 *
 * "Head all" is the bad plan of docs/CALIBRATION.md: every shoot from last summer cut in half. Trees are not picked by it.
 * It must come out at least 3 points under no cuts on 7 of the 10, or this script fails.
 */
import { createHash } from "node:crypto";
import { headEveryShoot } from "../cli/plans.ts";
import { SHAPES, isYoungWood, removedShare } from "../src/contract.ts";
import type { Shape, Tree } from "../src/contract.ts";
import { cut, grow } from "../src/engine/index.ts";
import { engine } from "../src/view/engine-port.ts";
import { look } from "../src/view/game.ts";
import type { Score } from "../src/view/game.ts";
import { simpleRules } from "../src/view/simple-rules.ts";

const BILLION = 1_000_000_000n;
const ROOM = 0.05;
const PIECES = [250, 600] as const;
const EACH_SHAPE = 60;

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

interface Candidate { seed: number; shape: Shape; years: number; crowd: number; pieces: number; none: Score; rules: Score; head: Score }
const sized: Candidate[] = [];
for (const shape of SHAPES.filter((s) => s !== "leaning")) for (let i = 0; i < EACH_SHAPE; i++) {
  const seed = Number(createHash("sha256").update(`cut-here/ten-trees/${shape}/${i}`).digest().readBigUInt64BE() % BILLION);
  const years = 6 + (i % 5);
  const tree = grow(seed, shape, years);
  if (tree.nodes.length < PIECES[0] || tree.nodes.length > PIECES[1]) continue;
  const next = (after: Tree) => look(engine, engine.grow(after, 1), removedShare(tree, after)).score;
  sized.push({
    seed, shape, years, crowd: crowding(tree), pieces: tree.nodes.length,
    none: next(tree), rules: next(cut(tree, simpleRules(engine, tree, engine.light(tree)))), head: next(cut(tree, headEveryShoot(tree))),
  });
}
const all = sized.filter((t) => t.rules.lit >= t.none.lit + ROOM).sort((a, b) => a.crowd - b.crowd);
const line = (part: number) => all[Math.floor(all.length * part)]!.crowd;
const LINES = [line(1 / 3), line(2 / 3)] as const;
console.error(`${sized.length} trees of the right size, ${all.length} with room to improve. Sparse is under ${LINES[0].toFixed(2)}, dense from ${LINES[1].toFixed(2)}.`);

const groups = [
  { name: "sparse", take: 3, from: all.filter((t) => t.crowd < LINES[0]) },
  { name: "medium", take: 4, from: all.filter((t) => t.crowd >= LINES[0] && t.crowd < LINES[1]) },
  { name: "dense", take: 3, from: all.filter((t) => t.crowd >= LINES[1]) },
];
const picked = groups.flatMap(({ name, take, from }) => Array.from({ length: take }, (_, k) => ({ ...from[Math.floor(((k + 0.5) / take) * from.length)]!, name })));
for (const t of picked) console.log(`  { seed: ${t.seed}, shape: "${t.shape}", years: ${t.years}, group: "${t.name}" }, // ${t.crowd.toFixed(2)} m of young wood per cubic meter, ${t.pieces} pieces`);

const cell = (s: Score) => `${(s.lit * 100).toFixed(1)}%, ${s.spots} lit spots, ${Math.round(s.cut * 100)}% off`;
console.log("\n| Tree | Seed | Group | No cuts | Simple rules | Head all |\n| --- | --- | --- | --- | --- | --- |");
picked.forEach((t, i) => console.log(`| ${i + 1} | ${t.seed} | ${t.name} | ${cell(t.none)} | ${cell(t.rules)} | ${cell(t.head)} |`));
const worse = (list: Candidate[]) => list.filter((t) => t.head.lit <= t.none.lit - 0.03).length;
console.log(`\nHead all is at least 3 points under no cuts on ${worse(picked)} of 10 (and on ${worse(all)} of all ${all.length} with room, ${worse(sized)} of all ${sized.length}).`);
if (worse(picked) < 7) process.exitCode = 1;
