import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removedShare } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { branches } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { makeCut, nextSummer, open } from "../src/view/game.ts";
import { decode, encode } from "../src/view/result-code.ts";
import type { Result } from "../src/view/result-code.ts";
import { simpleRules } from "../src/view/simple-rules.ts";
import { LIMIT, TEN, TenTrees, VERSION } from "../src/view/ten-trees.ts";
import type { Store } from "../src/view/ten-trees.ts";

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Made-up but repeatable numbers. */
const some = (n: number): Result => ({
  version: 1 + (n * 7) % 31,
  trees: Array.from({ length: 10 }, (_, i) => ({ score: (n * 37 + i * 53) % 101, cuts: (n * 11 + i * 17) % 64 })),
});

describe("the result code", () => {
  it("gives the same numbers back", () => {
    for (let n = 0; n < 200; n++) expect(decode(encode(some(n)))).toEqual(some(n));
    for (const [score, cuts] of [[0, 0], [100, 63]] as const) {
      const r = { version: 31, trees: Array.from({ length: 10 }, () => ({ score, cuts })) };
      expect(decode(encode(r))).toEqual(r);
    }
  });

  it("refuses a code with any one character changed, and any two swapped", () => {
    for (let n = 0; n < 5; n++) {
      const code = encode(some(n)).replaceAll("-", "");
      for (let i = 0; i < code.length; i++) {
        for (const letter of LETTERS) {
          if (letter !== code[i]) expect(() => decode(code.slice(0, i) + letter + code.slice(i + 1)), `${code} ${i} ${letter}`).toThrow();
        }
        for (let j = i + 1; j < code.length; j++) {
          if (code[i] === code[j]) continue;
          const c = [...code];
          [c[i], c[j]] = [c[j]!, c[i]!];
          expect(() => decode(c.join("")), `${code} ${i} ${j}`).toThrow();
        }
      }
    }
  });

  it("reads a code typed by hand, and refuses one that is too short or too long", () => {
    const code = encode(some(3));
    expect(decode(` ${code.toLowerCase().replaceAll("-", " ")}\n`)).toEqual(some(3));
    expect(decode(code.replaceAll("0", "O").replaceAll("1", "l"))).toEqual(some(3));
    expect(() => decode(code.slice(0, -1))).toThrow(/27 characters/);
    expect(() => decode(`${code}7`)).toThrow(/29 characters/);
    expect(() => decode("")).toThrow();
    expect(() => decode(code.replace(/.$/, "!"))).toThrow(/never used/);
  });

  it("the script prints the scores, and fails on a damaged code", () => {
    const run = (code: string) => execFileSync("node", ["tools/decode-result.ts", code], { encoding: "utf8", stdio: "pipe" });
    const code = encode({ ...some(1), version: VERSION });
    const out = run(code);
    some(1).trees.forEach((t, i) => expect(out).toMatch(new RegExp(`tree +${i + 1} .*score +${t.score}% +cuts ${t.cuts}\\b`)));
    expect(() => run(code.slice(0, -1) + (code.endsWith("7") ? "8" : "7"))).toThrow(/REJECTED/);
  });
});

describe("the ten trees", () => {
  it("are 3 sparse, 4 medium and 3 dense, and none is a reserved tree", () => {
    expect(TEN.map((t) => t.group).join(" ")).toBe("sparse sparse sparse medium medium medium medium dense dense dense");
    expect(new Set(TEN.map((t) => t.seed)).size).toBe(10);
    // Only the seeds are read here. No tree from this file is grown.
    const split = JSON.parse(readFileSync("bench/split.json", "utf8")) as Record<"practice" | "test", { seed: number; judgeSeeds: number[] }[]>;
    const reserved = new Set([...split.practice, ...split.test].flatMap((t) => [t.seed, ...t.judgeSeeds]));
    expect(reserved.size).toBeGreaterThan(1000);
    for (const { seed } of TEN) {
      expect(seed).toBeLessThan(1_000_000_000);
      expect(reserved.has(seed)).toBe(false);
    }
  });

  it("still score what they did when VERSION was set", { timeout: 20_000 }, () => {
    const now = TEN.map(({ seed, shape, years }) => {
      const first = open(engine, grow(seed, shape, years));
      const some = branches(first.tree).filter((b) => b.share < 0.08);
      // No cuts, one branch off, one shortened: regrowth after a cut counts too.
      return [first, makeCut(engine, first, { node: some[0]!.first, kind: "thin" }), makeCut(engine, first, { node: some[1]!.first, kind: "head" })]
        .map((m) => nextSummer(engine, m)).map((m) => `${(m.score.lit * 100).toFixed(1)}% of ${m.tree.nodes.length}`).join(", ");
    });
    // Different here? Then the trees or the light changed: raise VERSION in src/view/ten-trees.ts by one, then update this list.
    expect({ version: VERSION, now }).toMatchInlineSnapshot(`
      {
        "now": [
          "100.0% of 485, 100.0% of 450, 100.0% of 462",
          "98.8% of 804, 98.9% of 768, 98.7% of 770",
          "99.3% of 849, 99.2% of 807, 99.4% of 814",
          "99.8% of 664, 99.8% of 614, 99.8% of 621",
          "98.9% of 596, 99.1% of 554, 99.1% of 575",
          "100.0% of 429, 100.0% of 403, 100.0% of 409",
          "98.7% of 658, 98.8% of 616, 98.6% of 628",
          "99.6% of 601, 99.1% of 565, 99.8% of 586",
          "95.9% of 904, 96.4% of 858, 96.6% of 867",
          "99.5% of 836, 99.3% of 792, 99.8% of 794",
        ],
        "version": 1,
      }
    `);
  });

  it("the simple rules never cut more than the limit, and always find something to cut", () => {
    for (const { seed, shape, years } of TEN) {
      const tree = grow(seed, shape, years);
      const cuts = simpleRules(engine, tree, engine.light(tree));
      expect(cuts.length).toBeGreaterThan(0);
      const cut = removedShare(tree, engine.cut(tree, cuts));
      expect(cut).toBeLessThanOrEqual(LIMIT);
      expect(cut).toBeGreaterThan(0.1);
    }
  });
});

describe("a round of ten", () => {
  const memory = (text: string | null = null): Store & { text: string | null } => ({
    text, read() { return this.text; }, write(t) { this.text = t; },
  });
  const cutOne = (game: TenTrees) => {
    const m = game.moments.at(-1)!;
    return makeCut(engine, m, { node: branches(m.tree).find((b) => b.share < 0.05 && b.share > 0)!.first, kind: "thin" });
  };

  it("comes back after a reload: in the middle of a tree, in summer, on the next tree and at the end", () => {
    const store = memory();
    let game = new TenTrees(engine, store);
    const cut = cutOne(game);
    game.keep(cut);
    game = new TenTrees(engine, store);
    expect(game.moments).toHaveLength(2);
    expect(game.moments.at(-1)!.tree).toEqual(cut.tree);
    const summer = nextSummer(engine, cut);
    game.keep(summer);
    game = new TenTrees(engine, store);
    expect(game.moments.at(-1)).toEqual(summer);

    game.next(summer, game.rules());
    game = new TenTrees(engine, store);
    expect(game.number).toBe(2);
    expect(game.moments).toHaveLength(1);
    expect(game.moments[0]!.tree.seed).toBe(TEN[1]!.seed);

    for (let i = 2; i <= 10; i++) game.next(nextSummer(engine, game.moments[0]!), { lit: 0.5, fruit: 1, cut: 0.2 });
    expect(game.finished).toBe(true);
    const again = new TenTrees(engine, store);
    expect(again.code).toBe(game.code);
    expect(decode(again.code)).toEqual({ version: VERSION, trees: game.done.map(({ score, cuts }) => ({ score, cuts })) });
    expect(game.done[0]!.cuts).toBe(1);
    expect(game.done[1]!.cuts).toBe(0);
  });

  it("starts at tree 1 when the tab holds nothing, junk, or an older version", () => {
    const old = JSON.stringify({ version: VERSION + 1, done: [{ score: 5, cuts: 1, none: 5, rules: 5 }], cuts: [], seen: false });
    for (const text of [null, "", "{", "null", "7", "[]", old, old.replace(`${VERSION + 1}`, `${VERSION}`).replace("5", "500")]) {
      expect(new TenTrees(engine, memory(text)).number, String(text)).toBe(1);
    }
    const wrongCut = JSON.stringify({ version: VERSION, done: [], cuts: [{ node: 999999, kind: "thin" }], seen: true });
    expect(new TenTrees(engine, memory(wrongCut)).moments).toHaveLength(1);
  });
});
