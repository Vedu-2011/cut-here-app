import { describe, expect, it } from "vitest";
import { checkTreeFile } from "../src/check.ts";
import { branches } from "../src/view/branches.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, start } from "../src/view/game.ts";
import { engine } from "../src/view/engine-port.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";

// The page on the real engine: what a visitor really gets.
describe("the page on the real engine", () => {
  it("does not use the stand-in", () => {
    expect(engine.standIn).toBe(false);
    checkTreeFile({ format: "cut-here/tree", version: 1, tree: engine.makeTree(GOOD_ONES[0]) });
  });

  for (const seed of GOOD_ONES) {
    it(`tree ${seed} has branches to cut, some shade, and a cut that lets light in`, () => {
      const first = start(engine, seed);
      const all = branches(first.tree);
      expect(all.length).toBeGreaterThan(40);
      const alone = nextSummer(engine, first);
      expect(alone.score.lit).toBeLessThan(0.97);
      expect(alone.score.lit).toBe(alone.uncutScore.lit);

      const tries = all.filter((b) => b.share < 0.25).slice(0, 4).map((b) => nextSummer(engine, makeCut(engine, first, { node: b.first, kind: "thin" })));
      expect(Math.max(...tries.map((t) => t.score.lit))).toBeGreaterThan(alone.score.lit);
      for (const t of tries) {
        expect(t.story!.text).not.toMatch(/NaN|undefined|Infinity/);
        expect(t.story!.text).toMatch(/fruit/);
      }
    });
  }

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
