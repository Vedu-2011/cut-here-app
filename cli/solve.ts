/**
 * Writes the cuts of the solver and its rivals, one file per tree, ready for the harness.
 *
 *   node cli/solve.ts tune|practice|dense|split|test OUTDIR METHOD...
 *
 * tune and practice are the lists in docs/solver/trees.json, dense is the crowded third of practice. split is the 80 practice trees of bench/split.json.
 * test is its 240 test trees, for the one test run: it needs the tag frozen-plan, with this file, the solver and the engine unchanged since. OUTDIR/METHOD/<shape>-<seed>.json holds the cuts, OUTDIR/METHOD.jsonl what each took.
 * Stop it any time and run it again: it goes on. JOBS sets how many trees at once, 3 if not set.
 */
import { fork, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { FORMAT_VERSION, removedShare } from "../src/contract.ts";
import type { Cut, CutsFile, Tree } from "../src/contract.ts";
import { cut, grow } from "../src/engine/index.ts";
import { BUDGET, EFFORTS, solve } from "../src/solver/index.ts";
import { gardenerCuts, greedyCuts } from "../src/solver/rivals.ts";
import type { PracticeTree } from "./practice-trees.ts";

/** More cuts than any plan needs, so only the wood limits it. */
const ANY = 200;
const TRY = [1000, 1001];
const greedy = (sees: "winter" | "summer", by: "light" | "light for wood", cuts = BUDGET.cuts) => (tree: Tree) =>
  greedyCuts(tree, BUDGET, cuts, { sees, by }, EFFORTS.full, TRY);

const METHODS: Record<string, (tree: Tree) => Cut[]> = {
  solver: (tree) => solve(tree).cuts,
  quick: (tree) => solve(tree, BUDGET, EFFORTS.quick).cuts,
  "solver-any": (tree) => solve(tree, { ...BUDGET, cuts: ANY }).cuts,
  // Best single cut each time: by light alone or by light for its wood, on the tree as it stands or after a summer regrown for every cut.
  "greedy-winter": greedy("winter", "light"),
  "greedy-winter-wood": greedy("winter", "light for wood"),
  "greedy-summer": greedy("summer", "light"),
  greedy: greedy("summer", "light for wood"),
  "greedy-any": greedy("summer", "light for wood", ANY),
  gardener: (tree) => gardenerCuts(tree, BUDGET),
};

const [name, out, ...methods] = process.argv.slice(2);
if (!name || !out || !methods.length || methods.some((m) => !METHODS[m])) throw new Error(`node cli/solve.ts tune|practice|dense|split|test OUTDIR ${Object.keys(METHODS).join("|")}`);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as Record<string, PracticeTree[]>;
const lists: Record<string, () => PracticeTree[]> = {
  tune: () => read("../docs/solver/trees.json").tune!,
  practice: () => read("../docs/solver/trees.json").practice!,
  dense: () => read("../docs/solver/trees.json").practice!.filter((t) => t.group === "dense"),
  split: () => read("../bench/split.json").practice!,
  test: () => {
    if (spawnSync("git", ["diff", "--quiet", "refs/tags/frozen-plan", "--", "src", "cli/solve.ts", "bench/split.json"], { cwd: new URL("..", import.meta.url) }).status !== 0)
      throw new Error("no test tree is grown before the tag frozen-plan, or after a change to the solver");
    return read("../bench/split.json").test!;
  },
};
if (!lists[name]) throw new Error("the first word is tune, practice, dense, split or test");
const trees = lists[name]!();
const jobs = methods.flatMap((m) => trees.map((t) => ({ m, t, file: `${out}/${m}/${t.shape}-${t.seed}.json` })));
for (const m of methods) mkdirSync(`${out}/${m}`, { recursive: true });

const mine = process.env.CUT_HERE_PART;
if (mine === undefined) {
  // Old cuts are kept, so they must come from the same code.
  const code = createHash("sha256");
  for (const folder of ["../src/engine/", "../src/solver/"]) {
    const at = new URL(folder, import.meta.url);
    for (const f of readdirSync(at).sort()) code.update(f).update(readFileSync(new URL(f, at)));
  }
  const made = code.digest("hex");
  for (const m of methods) {
    const note = `${out}/${m}.code`;
    if (existsSync(note) ? readFileSync(note, "utf8") !== made : readdirSync(`${out}/${m}`).length) throw new Error(`${out}/${m} holds cuts made by other code. Use a new folder.`);
    writeFileSync(note, made);
  }
  const parts = Number(process.env.JOBS ?? 3);
  const codes = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise((done) => {
    fork(process.argv[1]!, process.argv.slice(2), { env: { ...process.env, CUT_HERE_PART: `${i}/${parts}` } }).on("exit", done);
  })));
  if (codes.some((c) => c !== 0)) process.exit(1);
  const lost = jobs.filter(({ file }) => !existsSync(file)).length;
  console.log(`${jobs.length - lost} cuts files in ${out}${lost ? `, and ${lost} trees without a plan` : ""}`);
} else {
  const [i, parts] = mine.split("/").map(Number);
  for (const { m, t, file } of jobs.filter((_, k) => k % parts! === i)) {
    if (existsSync(file)) continue;
    const tree = grow(t.seed, t.shape, t.years);
    const start = performance.now();
    let cuts: Cut[];
    try {
      cuts = METHODS[m]!(tree).map(({ node, kind }) => ({ node, kind }));
    } catch (e) {
      if (!String(e).includes("no way to cut this tree inside the budget")) throw e;
      // One tree without a plan must not keep the others waiting. bench/no_plan.py says what happens to it.
      appendFileSync(`${out}/${m}.no-plan.jsonl`, JSON.stringify({ shape: t.shape, seed: t.seed, why: String(e) }) + "\n");
      continue;
    }
    const ms = Math.round(performance.now() - start);
    const after = cut(tree, cuts);
    const alive = new Set(tree.nodes.filter((n) => n.alive).map((n) => n.id));
    appendFileSync(`${out}/${m}.jsonl`, JSON.stringify({ shape: t.shape, seed: t.seed, pieces: tree.nodes.length, cuts: cuts.filter((c) => alive.has(c.node)).length, removed: removedShare(tree, after), ms }) + "\n");
    const { engine, seed, shape, year, nextId } = tree;
    const all: CutsFile = { format: "cut-here/cuts", version: FORMAT_VERSION, for: { engine, seed, shape, year, nextId }, cuts };
    writeFileSync(`${file}.part`, JSON.stringify(all));
    renameSync(`${file}.part`, file);
  }
}
