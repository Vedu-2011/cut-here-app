/**
 * The engine from the command line. The Python scorer talks to the engine only through these three commands.
 *
 *   node cli/engine.ts grow   --seed 7 --shape open-center --years 8 [--params params.json]
 *   node cli/engine.ts cut    --tree tree.json --cuts cuts.json
 *   node cli/engine.ts regrow --tree tree.json --seed 11 --years 3 [--params params.json]
 *
 * Each prints one tree file (TreeFile in src/contract.ts) and nothing else. "-" reads that file from stdin.
 * params.json holds only the numbers to change, like {"alpha": 2.5}.
 * cuts.json is a CutsFile. Its "for" part is copied from the tree, so cuts can't land on the wrong one.
 * The solver has its own command, cli/solve.ts, because bench/ takes a fingerprint of this file and all it imports.
 * Anything wrong: a sentence on stderr, exit code 1, nothing on stdout.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkCutsFile, checkSameTree, checkSeed, checkShape, checkSomeParams, checkTreeFile, checkYears } from "../src/check.ts";
import { FORMAT_VERSION } from "../src/contract.ts";
import type { Tree, TreeFile } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";

const FLAGS: Record<string, { must: string[]; may: string[] }> = {
  grow: { must: ["seed", "shape", "years"], may: ["params"] },
  cut: { must: ["tree", "cuts"], may: [] },
  regrow: { must: ["tree", "seed", "years"], may: ["params"] },
};

function run(argv: string[]): Tree {
  const [command = "", ...rest] = argv;
  const flags = Object.hasOwn(FLAGS, command) ? FLAGS[command] : undefined;
  if (!flags) throw new Error("use one of: grow, cut, regrow (examples at the top of cli/engine.ts)");
  const options = Object.fromEntries([...flags.must, ...flags.may].map((f) => [f, { type: "string" as const }]));
  const values = parseArgs({ args: rest, options, strict: true }).values as Record<string, string | undefined>;

  const text = (flag: string): string => {
    const v = values[flag];
    if (!v) throw new Error(`${command} needs --${flag}`);
    return v;
  };
  // Number("") and Number("1e3") would both slip through, so only plain digits count.
  const whole = (flag: string): number => (/^\d+$/.test(text(flag)) ? Number(text(flag)) : NaN);
  const json = (flag: string): unknown => {
    const path = text(flag);
    const body = readFileSync(path === "-" ? 0 : path, "utf8");
    try {
      return JSON.parse(body);
    } catch {
      throw new Error(`--${flag}: not a JSON file`);
    }
  };

  if (command === "cut") {
    const { tree } = checkTreeFile(json("tree"));
    const file = checkCutsFile(json("cuts"));
    checkSameTree(file.for, tree);
    return cut(tree, file.cuts);
  }
  const params = values.params === undefined ? undefined : checkSomeParams(json("params"));
  if (command === "grow") {
    return grow(checkSeed(whole("seed")), checkShape(text("shape")), checkYears(whole("years")), params);
  }
  const how = { seed: checkSeed(whole("seed")), years: checkYears(whole("years")), params };
  return regrow(checkTreeFile(json("tree")).tree, how);
}

try {
  const file: TreeFile = { format: "cut-here/tree", version: FORMAT_VERSION, tree: run(process.argv.slice(2)) };
  checkTreeFile(file);
  process.stdout.write(JSON.stringify(file) + "\n");
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
