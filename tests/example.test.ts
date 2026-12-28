import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { engine } from "../src/view/engine-port.ts";
import { EXAMPLE, TIMES } from "../src/view/example.ts";
import { makeCut, nextSummer, plainCut, start } from "../src/view/game.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";

it("the example is a cut that helped by the page's own rule, on the tree a new visitor gets", () => {
  expect(EXAMPLE.seed).toBe(GOOD_ONES[0]);
  const first = start(engine, EXAMPLE.seed);
  const cut = makeCut(engine, first, { node: EXAMPLE.first, kind: "thin" });
  const m = nextSummer(engine, cut);
  expect(m.score.lit).toBeGreaterThan(m.uncutScore.lit + 0.01);
  expect(m.score.spots).toBeGreaterThanOrEqual(plainCut(engine, first.tree, cut.score.cut)!.spots);
  expect(m.score.cut).toBeLessThan(0.25);
  expect(m.story!.verdict).toContain("That helped");
  // Both numbers are in the words too.
  expect(m.story!.verdict).toMatch(/lit spots/);
});

it("runs about six seconds", () => {
  const all = TIMES.mark + TIMES.fall + TIMES.summer;
  expect(all).toBeGreaterThanOrEqual(5500);
  expect(all).toBeLessThanOrEqual(6500);
});

it("the method page says the example was picked because it helped", () => {
  expect(readFileSync("method.html", "utf8")).toContain("The example was picked because it helped");
});
