/**
 * Does the tree answer cuts the right way round? 200 trees, all four shapes, 7 to 10 years old.
 *   node cli/sanity.ts [square meters of leaf per meter of young wood]
 * The seeds are 10000 to 10199, so none is a practice tree or a test tree of the harness.
 * It prints every number, good or bad.
 */
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { SHAPES } from "../src/contract.ts";
import type { Tree } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { LEAF, light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { score } from "../src/engine/score.ts";
import { branchLight, headEveryShoot, mean, simpleRule } from "./plans.ts";

const TREES = 200;
const WORKERS = 4;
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
