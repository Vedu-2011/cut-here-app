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

/**
 * What `compare` in bench/stats.py gives, with what `worst_shake` there gives as `worst`: [setting, gain, how many settings].
 * Shares are in points. A gain is [mean, low, high] of its 95% interval.
 */
export interface Final {
  a: string;
  b: string;
  trees: number;
  share30: { a: number; b: number; gain: [number, number, number] };
  lit30: { a: number; b: number; gain: [number, number, number] };
  worst: [string, number, number];
}

/** The run on the 240 kept-back trees, or null as long as it hasn't happened. */
export function readFinal(file: string | URL = new URL("../bench/FINAL.json", import.meta.url)): Final | null {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Final : null;
}

/** One sentence, true whichever way it went. It wins only by all four bars in bench/FROZEN.md. */
export function finalSentence(f: Final): string {
  const [gain, low, high] = f.share30.gain;
  const worst = f.worst?.[1] ?? Number.NaN;
  if (f.a !== "solver" || f.b !== "rule" || f.trees !== 240 || ![gain, low, high, f.lit30.a, f.lit30.b, worst].every(Number.isFinite)) {
    throw new Error("bench/FINAL.json must hold compare(rows, \"solver\", \"rule\") on all 240 test trees, and worst_shake() of the shaken run as \"worst\".");
  }
  const spots = `${f.lit30.a.toFixed(0)} lit spots a tree, not ${f.lit30.b.toFixed(0)}`;
  const range = `(95% interval ${one(low)} to ${one(high)})`;
  const on = `On ${f.trees} trees kept back until the end, the long search`;
  if (gain >= 3 && low > 0 && f.lit30.a >= f.lit30.b && worst > 0) return `${on} beat simple rules by ${one(gain)} points of good light ${range}, with ${spots}. Separate light judge, same growth model.`;
  if (high < 0) return `${on} did worse than simple rules, by ${one(-gain)} points of good light ${range}, with ${spots}. Separate light judge, same growth model.`;
  return `${on} did not clearly beat simple rules: ${gain < 0 ? "" : "+"}${one(gain)} points of good light ${range}, with ${spots}. ${worst > 0 ? "" : "With one growth number moved by a quarter, the gain was gone. "}Separate light judge, same growth model.`;
}

const SLOT = /<p id="final"([^>]*?) hidden><!-- final:start --><!-- final:end --><\/p>/g;

/** Puts the numbers into a page, and the final sentence into its slot. A slot with anything typed in it stops the build. */
export function fillFigures(html: string, numbers: Record<string, string>, final: Final | null): string {
  const slots = html.match(SLOT)?.length ?? 0;
  if ((html.match(/id="final"|final:start|final:end/g)?.length ?? 0) !== slots * 3) throw new Error("The slot for the final result must be empty in the page itself.");
  const filled = html.replace(/\{\{([\w-]+)\}\}/g, (_, name: string) => {
    const number = numbers[name];
    if (number === undefined) throw new Error(`No saved number is called "${name}".`);
    return number;
  });
  return final ? filled.replace(SLOT, (_, rest: string) => `<p id="final"${rest}>${finalSentence(final)}</p>`) : filled;
}
