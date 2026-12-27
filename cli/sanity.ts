/**
 * Does the tree answer cuts the right way round? 200 trees, all four shapes, 7 to 10 years old.
 *   node cli/sanity.ts [square meters of leaf per meter of young wood]
 * The seeds are 10000 to 10199, so none is a practice tree or a test tree of the harness.
 * It prints every number, good or bad.
 */
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { removedShare, SHAPES } from "../src/contract.ts";
import type { Cut, Tree } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { LEAF, light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { score } from "../src/engine/score.ts";

const TREES = 200;
const WORKERS = 4;
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

function childrenOf(tree: Tree): Map<number, number[]> {
  const kids = new Map<number, number[]>();
  for (const n of tree.nodes) if (n.parent !== null) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  return kids;
}

/** Mean light on the young wood of one branch and all it carries. */
function branchLight(tree: Tree, sun: ReadonlyMap<number, number>): (first: number) => number {
  const kids = childrenOf(tree);
  return (first) => {
    const seen: number[] = [], todo = [first];
    for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
      const share = sun.get(id);
      if (share !== undefined) seen.push(share);
      todo.push(...(kids.get(id) ?? []));
    }
    return seen.length ? mean(seen) : 1;
  };
}

/** A heading cut in the middle of every shoot that grew last summer. */
function headEveryShoot(tree: Tree): Cut[] {
  const kids = childrenOf(tree);
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const cuts: Cut[] = [];
  for (const n of tree.nodes) {
    const parent = n.parent === null ? undefined : byId.get(n.parent);
    if (!parent || n.yearMade !== tree.year || (parent.yearMade === tree.year && n.axis === "main")) continue;
    const shoot = [n.id];
    for (let next: number | undefined = n.id; next !== undefined; ) {
      next = kids.get(next)?.find((id) => byId.get(id)!.axis === "main");
      if (next !== undefined) shoot.push(next);
    }
    if (shoot.length > 1) cuts.push({ node: shoot[Math.ceil(shoot.length / 2) - 1]!, kind: "head" });
  }
  return cuts;
}

/** A rule a person could follow: thin the dead, rubbing, inward and upright branches, then the darkest ones, and stop before a quarter is off. */
function simpleRule(tree: Tree, sun: ReadonlyMap<number, number>): Tree {
  const m = marks(tree);
  const dark = branchLight(tree, sun);
  const rest = tree.nodes.filter((n) => n.axis === "side" && n.alive).map((n) => ({ id: n.id, sun: dark(n.id) })).sort((a, b) => a.sun - b.sun);
  let now = tree;
  for (const id of [...m.dead, ...m.rubbing, ...m.inward, ...m.upright, ...rest.map((x) => x.id)]) {
    if (!now.nodes.some((n) => n.id === id)) continue;
    const next = cut(now, id, "thin");
    if (removedShare(tree, next) <= 0.25) now = next;
    if (removedShare(tree, now) > 0.23) break;
  }
  return now;
}

const TITLES = {
  thinNow: "thin the darkest crossing or inward branch: mean light on what is left, that winter",
  thinNext: "the same cut: mean light next summer",
  headNext: "head every shoot: mean light next summer",
  headShare: "head every shoot: share of young wood with 30% sun or more, next summer",
  ruleShare: "simple rule against no cuts: that share after 3 summers",
  ruleCount: "simple rule against no cuts: how many lit pieces after 3 summers",
};
type Row = Record<keyof typeof TITLES, number | null> & { shape: string; none: number; rule: number };

function check(i: number, leafAreaPerMeter: number): Row {
  const leaf = { ...LEAF, leafAreaPerMeter };
  const shape = SHAPES[i % 4]!;
  const tree = grow(10_000 + i, shape, 7 + (Math.floor(i / 4) % 4));
  const later = (t: Tree, years: number) => regrow(t, { seed: 77, years });
  const look = (t: Tree) => {
    const sun = light(t, leaf);
    return { ...score(t, sun), mean: mean([...sun.values()]) };
  };
  const sun = light(tree, leaf);
  const uncut = look(later(tree, 1));

  const m = marks(tree), dark = branchLight(tree, sun);
  const darkest = [...new Set([...m.rubbing, ...m.inward])].sort((a, b) => dark(a) - dark(b))[0];
  let thinNow = null, thinNext = null;
  if (darkest !== undefined) {
    const after = cut(tree, darkest, "thin");
    thinNow = mean([...light(after, leaf)].map(([id, share]) => share - sun.get(id)!));
    thinNext = look(later(after, 1)).mean - uncut.mean;
  }
  const headed = look(later(cut(tree, headEveryShoot(tree)), 1));
  const none = look(later(tree, 3)), rule = look(later(simpleRule(tree, sun), 3));
  return {
    shape, thinNow, thinNext, headNext: headed.mean - uncut.mean, headShare: headed.share30 - uncut.share30,
    ruleShare: rule.share30 - none.share30, ruleCount: rule.lit30 - none.lit30, none: none.share30, rule: rule.share30,
  };
}

if (isMainThread) {
  const area = Number(process.argv[2] ?? LEAF.leafAreaPerMeter);
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise<Row[]>((done, fail) => {
    new Worker(fileURLToPath(import.meta.url), { workerData: { w, area } }).on("message", done).on("error", fail);
  })));
  const rows = parts.flat();
  console.log(`${rows.length} trees, ${area} square meters of leaf per meter of young wood`);
  for (const [key, title] of Object.entries(TITLES) as [keyof typeof TITLES, string][]) {
    const list = rows.map((r) => r[key]).filter((x) => x !== null);
    const change = mean(list);
    console.log(`${title}\n  ${change > 0 ? "+" : ""}${change.toFixed(4)} on average, up in ${list.filter((x) => x > 0).length}, down in ${list.filter((x) => x < 0).length}, of ${list.length} trees`);
  }
  for (const s of SHAPES) {
    const some = rows.filter((r) => r.shape === s);
    console.log(`${s}: share after 3 summers ${mean(some.map((r) => r.none)).toFixed(3)} with no cuts, ${mean(some.map((r) => r.rule)).toFixed(3)} with the simple rule`);
  }
} else {
  const rows: Row[] = [];
  for (let i = workerData.w; i < TREES; i += WORKERS) rows.push(check(i, workerData.area));
  parentPort!.postMessage(rows);
}
