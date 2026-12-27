import { describe, expect, it } from "vitest";
import { checkTreeFile } from "../src/check.ts";
import { branches } from "../src/view/branches.ts";
import { grow } from "../src/engine/index.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, open, plainCut, start } from "../src/view/game.ts";
import { engine } from "../src/view/engine-port.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";
import { MOST } from "../src/view/simple-rules.ts";

// The page on the real engine: what a visitor really gets.
describe("the page on the real engine", () => {
  it("grows trees in the shared format", () => {
    checkTreeFile({ format: "cut-here/tree", version: 1, tree: engine.makeTree(GOOD_ONES[0]) });
  });

  for (const seed of GOOD_ONES) {
    it(`tree ${seed} has branches to cut, some shade, and a cut that lets light in`, () => {
      const first = start(engine, seed);
      const all = branches(first.tree);
      expect(all.length).toBeGreaterThan(40);
      const alone = nextSummer(engine, first);
      // The old leaf number gave 96 to 100% here, with nothing left to win.
      expect(alone.score.lit).toBeLessThan(0.75);
      expect(alone.score.lit).toBe(alone.uncutScore.lit);

      const tries = all.filter((b) => b.share < 0.25).slice(0, 4).map((b) => nextSummer(engine, makeCut(engine, first, { node: b.first, kind: "thin" })));
      expect(Math.max(...tries.map((t) => t.score.lit))).toBeGreaterThan(alone.score.lit);
      for (const t of tries) {
        expect(t.story!.text).not.toMatch(/NaN|undefined|Infinity/);
        expect(t.story!.text).toMatch(/lit spots?|good light/);
      }
    });
  }

  it("counts a new shoot only where one started, and says what light is compared with", { timeout: 30_000 }, () => {
    const first = start(engine, GOOD_ONES[0]);
    const alone = nextSummer(engine, first);
    const old = new Set(first.tree.nodes.map((n) => n.id));
    const sides = alone.tree.nodes.filter((n) => n.axis === "side" && n.yearMade === alone.tree.year && old.has(n.parent!)).length;
    expect(sides).toBeGreaterThan(9);
    expect(alone.story!.text).toContain(`It put out ${sides} new shoots`);

    const other = start(engine, GOOD_ONES[1]);
    const told = branches(other.tree).slice(0, 30).map((b) => nextSummer(engine, makeCut(engine, other, { node: b.first, kind: "thin" })).story!.text);
    expect(told.filter((t) => t.includes("of full sun")).length).toBeGreaterThan(0); // the loop below must have something to check
    for (const t of told) if (t.includes("of full sun")) expect(t).toMatch(/gets [^.]*% of full sun, not [^.]*%/);
  });

  it("cutting changes the result: the simple rules win at least 5 points on every tree of the page", () => {
    for (const seed of GOOD_ONES) {
      const first = start(engine, seed);
      const plain = plainCut(engine, first.tree, MOST)!;
      expect(plain.lit - nextSummer(engine, first).score.lit, String(seed)).toBeGreaterThan(0.05);
    }
  });

  it("calls a cut helpful only by the rule, on cuts where each part of the rule decides", { timeout: 30_000 }, () => {
    const first = open(engine, grow(2034726, "open-center", 9)); // tree 2 of /test
    const cut = (node: number) => {
      const m = makeCut(engine, first, { node, kind: "thin" });
      const s = nextSummer(engine, m);
      return { cut: m.score.cut, you: s.score, none: s.uncutScore, plain: plainCut(engine, first.tree, m.score.cut)!, text: s.story!.text };
    };
    const TOO_BIG = "That was over 25%, more than Purdue's guide allows in one winter. ";

    // More lit spots than the plain cut but fewer than with no cuts: it helped, and all three counts are said.
    const good = cut(67);
    expect(good.you.spots).toBeGreaterThan(good.plain.spots);
    expect(good.you.spots).toBeLessThan(good.none.spots);
    expect(good.text).toContain(`That helped: a bigger share of what is left gets good light than with no cuts. You kept ${good.you.spots} lit spots. A plain cut this size keeps ${good.plain.spots}, and no cuts at all keeps ${good.none.spots}.`);
    expect(good.text).not.toContain(TOO_BIG);

    // The share rose by 5 points, but the plain cut keeps more lit spots.
    const traded = cut(41);
    expect(traded.you.lit - traded.none.lit).toBeGreaterThan(0.04);
    expect(traded.text).toContain(`but a plain cut this size would keep ${traded.plain.spots - traded.you.spots} more lit spots.`);
    expect(traded.text).not.toContain("That helped");

    // Over a quarter: the warning comes first, and it is never called a help.
    for (const node of [15, 16]) {
      const big = cut(node);
      expect(big.cut).toBeGreaterThan(0.25);
      expect(big.text.startsWith(TOO_BIG)).toBe(true);
      expect(big.text).not.toContain("That helped");
    }
  });

  it("holds a cut against no cuts when the simple rules find nothing that small", () => {
    const first = start(engine, GOOD_ONES[1]);
    expect(plainCut(engine, first.tree, 1e-6)).toBeNull();
  });

  it("the same seed and the same cut give the same summer", () => {
    const run = () => {
      const first = start(engine, GOOD_ONES[0]);
      const s = nextSummer(engine, makeCut(engine, first, { node: branches(first.tree)[2]!.first, kind: "head" }));
      return JSON.stringify([s.tree, s.score, s.story]);
    };
    expect(run()).toBe(run());
  });

  it("stays a size a phone can draw through the last summer", () => {
    let m = start(engine, GOOD_ONES[0]);
    for (let i = 0; i < MOST_SUMMERS; i++) m = nextSummer(engine, m.phase === "summer" ? backToWinter(m) : m);
    expect(m.tree.nodes.length).toBeLessThan(9000);
  }, 30000);
});
