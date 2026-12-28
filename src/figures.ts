import { existsSync, readFileSync } from "node:fs";

/**
 * The numbers about the good answer that stand on the pages. The build works them out from the saved results and puts
 * them where a page says {{name}}, so nobody types one. vite.config.ts runs this on every page. Only Node reads this file.
 */

interface Row { method: string; setting: string; share30: number; lit30: number }

const rows = (file: string) => readFileSync(new URL(`../docs/solver/${file}`, import.meta.url), "utf8").trim().split("\n")
  .map((l) => JSON.parse(l) as Row).filter((r) => r.setting === "normal");
const mean = (list: Row[], method: string, of: (r: Row) => number) => {
  const mine = list.filter((r) => r.method === method);
  if (mine.length === 0) throw new Error(`No saved results for "${method}".`);
  return mine.reduce((sum, r) => sum + of(r), 0) / mine.length;
};
const points = (r: Row) => 100 * r.share30;
const one = (x: number) => x.toFixed(1);

/** Every number a page can ask for. The same ones stand in docs/SOLVER.md. */
export function figures(): Record<string, string> {
  const split = rows("split.jsonl"), later = rows("split-3-summers.jsonl"), practice = rows("practice.jsonl");
  const gain = mean(split, "solver", points) - mean(split, "rule", points);
  const behind = mean(later, "rule", points) - mean(later, "solver", points);
  const quick = mean(practice, "quick", points) - mean(practice, "rule", points);
  // The words around these say who is ahead. If that ever turns around, the words must change too.
  if (!(gain > 0 && behind > 0 && quick > 0)) throw new Error("The saved results changed sides. Rewrite the sentences on the pages.");
  return {
    trees: String(split.filter((r) => r.method === "solver").length),
    gain: one(gain),
    behind: one(behind),
    solver: one(mean(split, "solver", points)),
    rule: one(mean(split, "rule", points)),
    "solver-lit": mean(split, "solver", (r) => r.lit30).toFixed(0),
    "rule-lit": mean(split, "rule", (r) => r.lit30).toFixed(0),
    "solver-later": one(mean(later, "solver", points)),
    "rule-later": one(mean(later, "rule", points)),
    "none-later": one(mean(later, "none", points)),
    "quick-trees": String(practice.filter((r) => r.method === "quick").length),
    "quick-gain": one(quick),
  };
}

interface Spread { mean: number; low: number; high: number }
interface Gap { gain: number; low: number; high: number }
type Method = "none" | "random" | "rule" | "plain-ai" | "greedy-any" | "quick" | "solver";

/** The parts of bench/FINAL.json the pages use. bench/final_report.py writes that file. Shares are in %, gaps in points. */
export interface Final {
  set: string;
  trees: number;
  holds: boolean;
  sentence: string;
  bars: { bar: string; pass: boolean }[];
  methods: Record<Method, { share30: Spread; share20: Spread; lit30: Spread; woodRemoved: Spread }>;
  solverMinus: Record<Exclude<Method, "solver">, { share30: Gap }>;
  liveBranchesCut: Record<"greedy-any" | "solver", { mean: number }>;
  threeSummers: { methods: Record<Method, { share30: Spread }>; solverMinus: Record<"random" | "rule", { share30: Gap }> };
}

/** The run on the 240 kept-back trees, or null without the file. The pages ask for its numbers, so then their build stops. */
export function readFinal(file: string | URL = new URL("../bench/FINAL.json", import.meta.url)): Final | null {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Final : null;
}

/** The one sentence, word for word from the file. Its numbers must be the ones in the same file's table, and all four bars in bench/FROZEN.md must hold. */
export function finalSentence(f: Final): string {
  if (f.set !== "test" || f.trees !== 240) throw new Error("bench/FINAL.json must be about all 240 test trees.");
  if (f.holds !== true || f.bars.length !== 4 || f.bars.some((b) => b.pass !== true)) throw new Error("Not all four bars hold, so the pages can't say the plan won.");
  const said = `On ${f.trees} trees it had never seen, the app's plan left ${one(f.methods.solver.share30.mean)}% of young wood in good light; the simple pruning rule left ${one(f.methods.rule.share30.mean)}%.`;
  if (f.sentence !== said) throw new Error("The sentence in bench/FINAL.json doesn't fit its own numbers.");
  return said;
}

/** Every number of the test that a page can ask for, by name. */
export function finalFigures(f: Final): Record<string, string> {
  finalSentence(f);
  const { solver, rule, none, quick } = f.methods;
  const ahead = f.solverMinus.rule.share30, any = f.solverMinus["greedy-any"].share30, later = f.threeSummers.solverMinus.rule.share30;
  // The words around these say who is ahead, and by how little. If one ever turns around, the words must change too.
  if (!(ahead.low > 0 && solver.lit30.mean > rule.lit30.mean && none.lit30.mean > solver.lit30.mean && f.solverMinus["plain-ai"].share30.low > 0
    && f.solverMinus.quick.share30.low > 0 && any.gain > 0 && any.gain < 1 && later.high < 0 && later.gain > -1
    && f.threeSummers.solverMinus.random.share30.high < 0 && solver.share20.mean > rule.share20.mean)) {
    throw new Error("The test result changed sides. Rewrite the sentences on the pages.");
  }
  const wood = Object.entries(f.methods).filter(([name]) => name !== "none").map(([, m]) => m.woodRemoved.mean);
  return {
    "test-trees": String(f.trees),
    "test-solver": one(solver.share30.mean),
    "test-none": one(none.share30.mean),
    "test-solver-20": one(solver.share20.mean),
    "test-rule-20": one(rule.share20.mean),
    "test-wood-low": String(Math.floor(Math.min(...wood))),
    "test-wood-high": String(Math.ceil(Math.max(...wood))),
    "test-gain": ahead.gain.toFixed(2),
    "test-gain-low": ahead.low.toFixed(2),
    "test-gain-high": ahead.high.toFixed(2),
    "test-solver-lit": one(solver.lit30.mean),
    "test-rule-lit": one(rule.lit30.mean),
    "test-none-lit": one(none.lit30.mean),
    "test-ai": one(f.methods["plain-ai"].share30.mean),
    "test-solver-later": one(f.threeSummers.methods.solver.share30.mean),
    "test-rule-later": one(f.threeSummers.methods.rule.share30.mean),
    "test-random-later": one(f.threeSummers.methods.random.share30.mean),
    "test-any-behind": one(any.gain),
    "test-any-cuts": one(f.liveBranchesCut["greedy-any"].mean),
    "test-solver-cuts": one(f.liveBranchesCut.solver.mean),
    "test-quick": one(quick.share30.mean),
  };
}

/** What the growth model gets wrong, counted in the tables of docs/CALIBRATION.md, which cli/calibrate.ts writes. */
export function missFigures(text = readFileSync(new URL("../docs/CALIBRATION.md", import.meta.url), "utf8")): Record<string, string> {
  const part = (name: string) => {
    const found = new RegExp(`<!-- ${name}: written by[\\s\\S]*?<!-- end ${name} -->`).exec(text)?.[0];
    if (!found) throw new Error(`docs/CALIBRATION.md has no table "${name}".`);
    return found.split("\n").filter((l) => l.startsWith("| ")).map((l) => l.split(" | ").map((c) => c.replace(/^\| | \|$/g, "").trim()));
  };
  const where = part("tree").map((r) => r[3]!.replaceAll("*", ""));
  const [inside, outside] = ["inside", "outside"].map((w) => where.filter((x) => x === w).length) as [number, number];
  const near = part("rules").find((r) => r[0]!.includes("closer to the trunk"));
  if (near?.[4]?.replaceAll("*", "") !== "no") throw new Error("The rule about branches near the trunk isn't a miss any more. Rewrite the page.");
  const rows = part("sensitivity");
  const gain = (name: string) => {
    const row = rows.find((r) => r[0] === name);
    const [none, , rule] = (row ?? []).slice(1).map((c) => Number.parseFloat(c));
    if (!Number.isFinite(none) || !Number.isFinite(rule)) throw new Error(`docs/CALIBRATION.md has no row "${name}".`);
    return rule! - none!;
  };
  const now = gain("as set"), fewer = gain("leaf area per meter: 0.2"), half = gain("leaf area per meter: 0.13 (canopy k 0.25)");
  if (!(half > 0 && half < fewer && fewer < now)) throw new Error("Fewer leaves no longer make cutting matter less. Rewrite the page.");
  return { "miss-out": String(outside), "miss-checks": String(inside + outside), "leaf-gain": one(now), "leaf-gain-fewer": one(fewer), "leaf-gain-half": one(half) };
}

/** Everything the build fills in. */
export function allFigures(final: Final | null = readFinal()): Record<string, string> {
  return { ...figures(), ...missFigures(), ...(final ? finalFigures(final) : {}) };
}

/** Empty for the sentence, with room for what kind of trees these are and one link to the test behind it. */
const SLOT = /<p id="final"([^>]*?) hidden><!-- final:start --><!-- final:end -->((?: Computer-grown trees, one summer later\. <a href="\/method#the-test" target="_blank">How it was tested<\/a>)?)<\/p>/g;

/** Puts the numbers into a page, and the final sentence into its slot. A slot with anything typed in it stops the build. */
export function fillFigures(html: string, numbers: Record<string, string>, final: Final | null): string {
  const slots = html.match(SLOT)?.length ?? 0;
  if ((html.match(/id="final"|final:start|final:end/g)?.length ?? 0) !== slots * 3) throw new Error("The slot for the final result must be empty in the page itself.");
  const filled = html.replace(/\{\{([\w-]+)\}\}/g, (_, name: string) => {
    const number = numbers[name];
    if (number === undefined) throw new Error(`No saved number is called "${name}".`);
    return number;
  });
  return final ? filled.replace(SLOT, (_, rest: string, link: string) => `<p id="final"${rest}>${finalSentence(final)}${link}</p>`) : filled;
}
