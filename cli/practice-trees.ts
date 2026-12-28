/**
 * Writes docs/solver/trees.json: the trees the solver is built and compared on. None of them is a test tree.
 *
 *   node cli/practice-trees.ts
 *
 * - tune: 60 trees. Every choice about the solver was made on these.
 * - practice: 360 other trees, split into thirds by how crowded they are: meters of young wood per cubic meter of the box
 *   around it. The split was fixed before there was a solver.
 * Seeds are hashes of a fixed text, below 1,000,000,000: the free band in bench/make_split.py. The judge's seeds come from the judge's band.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isYoungWood, SHAPES } from "../src/contract.ts";
import type { Shape, Tree } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { size, minus } from "../src/engine/math.ts";

export interface PracticeTree {
  shape: Shape;
  seed: number;
  years: number;
  judgeSeeds: number[];
  /** Meters of young wood per cubic meter, and the third it falls in. */
  crowd?: number;
  group?: "sparse" | "medium" | "dense";
}

const BAND = 1_000_000_000;
const seed = (text: string, from = 0) => from + Number(createHash("sha256").update(`cut-here/${text}`).digest().readBigUInt64BE() % BigInt(BAND));

const list = (name: string, perShape: number): PracticeTree[] =>
  SHAPES.flatMap((shape) => Array.from({ length: perShape }, (_, i) => ({
    shape, seed: seed(`${name}/${shape}/${i}`), years: 6 + (i % 5),
    judgeSeeds: Array.from({ length: 5 }, (_, k) => seed(`${name}/${shape}/${i}/regrow/${k}`, 3 * BAND)),
  })));

function crowding(tree: Tree): number {
  const at = new Map(tree.nodes.map((n) => [n.id, n.position]));
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  let meters = 0;
  for (const n of tree.nodes) {
    if (!isYoungWood(tree, n) || n.parent === null) continue;
    meters += size(minus(n.position, at.get(n.parent)!));
    n.position.forEach((v, k) => {
      low[k] = Math.min(low[k]!, v);
      high[k] = Math.max(high[k]!, v);
    });
  }
  return meters / high.reduce((v, h, k) => v * (h - low[k]!), 1);
}

const tune = list("solver-tune", 15);
const practice = list("solver-practice", 90);
for (const t of practice) t.crowd = crowding(grow(t.seed, t.shape, t.years));
[...practice].sort((a, b) => a.crowd! - b.crowd!).forEach((t, i) => (t.group = (["sparse", "medium", "dense"] as const)[Math.floor(i / 120)]));

const split = JSON.parse(readFileSync(new URL("../bench/split.json", import.meta.url), "utf8")) as Record<string, PracticeTree[]>;
const taken = new Set(Object.values(split).flat().flatMap((t) => [t.seed, ...t.judgeSeeds]));
const ours = [...tune, ...practice].flatMap((t) => [t.seed, ...t.judgeSeeds]);
if (ours.some((s) => taken.has(s)) || new Set(ours).size !== ours.length) throw new Error("a seed is used twice");

const lines = (all: PracticeTree[]) => all.map((t) => "    " + JSON.stringify(t)).join(",\n");
writeFileSync(new URL("../docs/solver/trees.json", import.meta.url), `{\n  "tune": [\n${lines(tune)}\n  ],\n  "practice": [\n${lines(practice)}\n  ]\n}\n`);
for (const g of ["sparse", "medium", "dense"]) {
  const some = practice.filter((t) => t.group === g);
  console.log(g, some.length, SHAPES.map((s) => `${s} ${some.filter((t) => t.shape === s).length}`).join(", "));
}
