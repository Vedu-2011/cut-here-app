/**
 * Picks the ten trees of /test: an easy one first, then 2 sparse, 4 medium, 3 dense, least crowded first.
 * Run: node tools/pick-test-trees.ts (about a minute)
 *
 * Nobody picks a tree by hand. The rules, in order:
 * - Seeds are hashes of a fixed text, all under one billion, so they can't meet the test trees in bench/split.json.
 * - No leaning trees: a wall shades them, and the page doesn't draw that wall, so a person couldn't see why it is dark.
 * - All are middle-sized: big enough to need pruning, small enough to tap on a phone.
 * - Room to improve: one summer later the simple rules give at least ROOM more good light than no cuts.
 * - Crowded = meters of young wood in each cubic meter of the box around that wood. The two lines between the groups
 *   cut the trees that are left into thirds.
 * - In each group: put the trees in order of crowding, cut that row in equal parts, take the middle tree of each part.
 * - Tree 1 is the easiest of all the trees that are left and not picked yet, so a first try can work: the tree where the
 *   most of its usual branches (USUAL of the tree) help when only that one comes off, by the page's own "That helped".
 *   Its best branch must also be crowded: its young wood gets less light than the tree's young wood on average.
 *   It takes the place of the least crowded tree.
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
import { withAllBeyond, branches, mapOf } from "../src/view/branches.ts";
import { look, makeCut, nextSummer, open } from "../src/view/game.ts";
import type { Score } from "../src/view/game.ts";
import { simpleRules } from "../src/view/simple-rules.ts";
import { crowding } from "./crowding.ts";

const BILLION = 1_000_000_000n;
const ROOM = 0.05;
const PIECES = [250, 600] as const;
const EACH_SHAPE = 60;
/** One ordinary cut on tree 1: not a twig, and inside the page's limit. */
const USUAL = [0.02, 0.25] as const;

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

/** How easy a tree is: which single cuts help, and is the best one a crowded branch? */
function easy({ seed, shape, years }: Candidate) {
  const winter = open(engine, grow(seed, shape, years));
  const { byId } = mapOf(winter.tree);
  const sun = (ids: Iterable<number>) => {
    const young = [...ids].filter((id) => isYoungWood(winter.tree, byId.get(id)!));
    return young.reduce((sum, id) => sum + (winter.light.get(id) ?? 0), 0) / (young.length || 1);
  };
  const usual = branches(winter.tree).filter((b) => b.share >= USUAL[0] && b.share <= USUAL[1]);
  const good = usual.map((b) => ({ ...b, summer: nextSummer(engine, makeCut(engine, winter, { node: b.first, kind: "thin" })) }))
    .filter((b) => b.summer.story!.helped).sort((a, b) => b.summer.score.lit - a.summer.score.lit);
  const best = good[0];
  return { part: good.length / (usual.length || 1), good: good.length, of: usual.length, best, dark: best !== undefined && sun(withAllBeyond(winter.tree, best.first)) < sun(byId.keys()) };
}
const first = all.filter((t) => !picked.some((p) => p.seed === t.seed)).map((t) => ({ ...t, ...easy(t) }))
  .filter((t) => t.dark).sort((a, b) => b.part - a.part)[0]!;
picked[0] = { ...first, name: groups.find((g) => g.from.some((t) => t.seed === first.seed))!.name };
console.error(`Tree 1: ${first.good} of its ${first.of} usual branches help when only that one comes off. The best one is ${(first.best!.share * 100).toFixed(1)}% of the tree.`);

for (const t of picked) console.log(`  { seed: ${t.seed}, shape: "${t.shape}", years: ${t.years}, group: "${t.name}" }, // ${t.crowd.toFixed(2)} m of young wood per cubic meter, ${t.pieces} pieces`);

const cell = (s: Score) => `${(s.lit * 100).toFixed(1)}%, ${s.spots} lit spots, ${Math.round(s.cut * 100)}% off`;
console.log("\n| Tree | Seed | Group | No cuts | Simple rules | Head all |\n| --- | --- | --- | --- | --- | --- |");
picked.forEach((t, i) => console.log(`| ${i + 1} | ${t.seed} | ${t.name} | ${cell(t.none)} | ${cell(t.rules)} | ${cell(t.head)} |`));
const worse = (list: Candidate[]) => list.filter((t) => t.head.lit <= t.none.lit - 0.03).length;
console.log(`\nHead all is at least 3 points under no cuts on ${worse(picked)} of 10 (and on ${worse(all)} of all ${all.length} with room, ${worse(sized)} of all ${sized.length}).`);
if (worse(picked) < 7) process.exitCode = 1;
