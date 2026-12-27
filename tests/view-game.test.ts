import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { isYoungWood } from "../src/contract.ts";
import { checkTreeFile } from "../src/check.ts";
import { branches, chain, firstPiece, mapOf, shortenPoint, woodShare, withAllBeyond } from "../src/view/branches.ts";
import { GOOD_LIGHT } from "../src/view/engine-port.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, start } from "../src/view/game.ts";
import { standIn } from "../src/view/mock/stand-in-engine.ts";
import { GOOD_ONES, TOO_BIG, nextSeed, seedFrom } from "../src/view/seeds.ts";
import { amount, lightAround, shootsBelow, tellStory } from "../src/view/story.ts";

const first = start(standIn, 6);
const biggest = branches(first.tree)[0]!;

describe("which trees the page can open", () => {
  const split = readFileSync(new URL("../bench/split.json", import.meta.url), "utf8");
  const kept = [...split.matchAll(/\d{7,}/g)].map((m) => Number(m[0]));

  test("never one of the trees kept for the test", () => {
    expect(kept.length).toBeGreaterThanOrEqual(320);
    expect(Math.min(...kept)).toBeGreaterThan(TOO_BIG);
    for (const seed of kept) expect(seedFrom(`?tree=${seed}`)).toBe(GOOD_ONES[0]);
    for (const seed of GOOD_ONES) expect(kept).not.toContain(seed);
  });

  test("odd addresses open the first tree", () => {
    for (const bad of ["", "?tree=", "?tree=-4", "?tree=1.5", "?tree=1e5", "?tree=<b>", "?tree=9999999999", "?tree= 7"]) expect(seedFrom(bad)).toBe(GOOD_ONES[0]);
    expect(seedFrom("?tree=12")).toBe(12);
  });

  test("New tree goes through all of them and comes back", () => {
    let seed: number = GOOD_ONES[0];
    const seen = GOOD_ONES.map(() => (seed = nextSeed(seed)));
    expect(new Set(seen).size).toBe(GOOD_ONES.length);
    expect(seed).toBe(GOOD_ONES[0]);
  });
});

describe("the stand-in engine", () => {
  test("same number, same tree, and it follows the shared format", () => {
    expect(JSON.stringify(standIn.makeTree(3))).toBe(JSON.stringify(standIn.makeTree(3)));
    checkTreeFile({ format: "cut-here/tree", version: 1, tree: standIn.makeTree(3) });
    expect(first.tree.engine).not.toBe("stub");
    expect(standIn.standIn).toBe(true);
  });
});

describe("cutting", () => {
  test("removes that branch and counts how much came off", () => {
    const after = makeCut(standIn, first, { node: biggest.first, kind: "thin" });
    expect(mapOf(after.tree).byId.has(biggest.first)).toBe(false);
    expect(after.score.cut).toBeCloseTo(biggest.share, 6);
    expect(after.score.cut).toBeCloseTo(woodShare(first.tree, withAllBeyond(first.tree, biggest.first)), 6);
    expect(after.wounds).toHaveLength(1);
    expect(after.fallen).toEqual([{ tree: first.tree, first: biggest.first }]);
  });

  test("changes nothing in the moment before it, so undo is exact", () => {
    const before = JSON.stringify({ ...first, light: [...first.light] });
    nextSummer(standIn, makeCut(standIn, first, { node: biggest.first, kind: "thin" }));
    expect(JSON.stringify({ ...first, light: [...first.light] })).toBe(before);
  });

  test("light and fruit stay last summer's until the next summer is grown", () => {
    const after = makeCut(standIn, first, { node: biggest.first, kind: "thin" });
    expect(after.score.lit).toBe(first.score.lit);
    expect(after.score.fruit).toBe(first.score.fruit);
  });
});

describe("the next summer", () => {
  const end = shortenPoint(first.tree, biggest.first, chain(first.tree, biggest.first)[4]!)!;
  const summer = nextSummer(standIn, makeCut(standIn, first, { node: end, kind: "head" }));

  test("score: the light number is a plain count of well lit fruit wood", () => {
    const young = summer.tree.nodes.filter((n) => isYoungWood(summer.tree, n));
    expect(summer.score.lit).toBe(young.filter((n) => summer.light.get(n.id)! >= GOOD_LIGHT).length / young.length);
    expect(summer.score.fruit).toBe(summer.fruit.length);
  });

  test("the no-cuts side is the same tree, never cut", () => {
    const alone = nextSummer(standIn, first);
    expect(alone.uncutScore).toEqual({ ...alone.score, cut: 0 });
    expect(summer.uncutScore).toEqual(alone.uncutScore);
    expect(summer.uncut.pastCuts).toEqual([]);
  });

  test("the sentence only says what was counted", () => {
    const words = ["nothing new grew", "one new shoot ", "two new shoots", "three new shoots", "four new shoots", "five new shoots", "six new shoots"];
    expect(summer.story!.text).toContain(words[shootsBelow(summer.tree, end).length]);
    const alone = nextSummer(standIn, first).story!.text;
    expect(alone).toMatch(/^You left it alone\./);
  });

  test("says the light went up only when it did, for every branch of a good size", () => {
    for (const b of branches(first.tree).slice(0, 25)) {
      const cut = makeCut(standIn, first, { node: b.first, kind: "thin" });
      const s = nextSummer(standIn, cut);
      const alone = standIn.grow(first.tree, 1);
      const at = mapOf(first.tree).byId.get(mapOf(first.tree).byId.get(b.first)!.parent!)!.position;
      const around = lightAround({ tree: s.tree, light: s.light, lit: 0, fruit: 0, cut: 0, start: first.tree, alone, aloneLight: standIn.light(alone), aloneLit: 0, aloneFruit: 0, later: false }, at);
      const change = around ? around.now - around.alone : 0;
      expect(s.story!.text.includes("which lets light in")).toBe(change >= 0.02);
      expect(s.story!.text.includes("filled the gap")).toBe(change <= -0.02);
    }
  });

  test("a second winter starts from nothing cut, and past wounds stay", () => {
    const winter = backToWinter(summer);
    expect(winter.phase).toBe("winter");
    expect(winter.score.cut).toBe(0);
    expect(winter.wounds).toHaveLength(1);
    const again = nextSummer(standIn, winter);
    expect(again.tree.year).toBe(first.tree.year + 2);
    expect(again.uncut.year).toBe(first.tree.year + 2);
    expect(again.story!.text).toMatch(/^You left it alone\./);
  });
});

describe("what the sentence must never get wrong", () => {
  const cutAll = (nodes: [number, "thin" | "head"][]) => nodes.reduce((m, [node, kind]) => makeCut(standIn, m, { node, kind }), first);

  test("fruit is always compared with the same tree left alone", () => {
    const alone = nextSummer(standIn, first).score.fruit;
    for (const b of branches(first.tree).slice(0, 12)) {
      const s = nextSummer(standIn, cutAll([[b.first, "thin"]]));
      const change = s.score.fruit - alone;
      expect(s.story!.text).toContain(change === 0 ? "as much fruit as with no cuts" : `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} fruit than with no cuts`);
    }
  });

  test("a cut is never called leaving it alone, even when the wood around it is gone", () => {
    const s = nextSummer(standIn, cutAll([[biggest.first, "thin"]]));
    const gone = { ...s.tree, pastCuts: s.tree.pastCuts.map((c) => ({ ...c, at: 9_999_999 })) };
    const told = tellStory({ tree: gone, light: s.light, lit: 0.5, fruit: 3, cut: 0.1, start: first.tree, alone: s.uncut, aloneLight: standIn.light(s.uncut), aloneLit: 0.5, aloneFruit: 3, later: false });
    expect(told.text).toMatch(/^What was left of that branch had died/);
    expect(told.text).not.toContain("left it alone");
  });

  test("counts every cut, also one whose place was cut off later", () => {
    const { byId } = mapOf(first.tree);
    const small = branches(first.tree).find((b) => firstPiece(first.tree, byId.get(b.first)!.parent!) === biggest.first)!;
    const s = nextSummer(standIn, cutAll([[small.first, "thin"], [biggest.first, "thin"]]));
    expect(s.story!.text).toContain("After your two cuts");
  });

  test("shoots are counted once, and only on the branch that was shortened", () => {
    for (const b of branches(first.tree).slice(0, 30)) {
      const line = chain(first.tree, b.first);
      const end = shortenPoint(first.tree, b.first, line[0]!);
      if (end === null) continue;
      const s = nextSummer(standIn, cutAll([[end, "head"]]));
      const branch = withAllBeyond(s.tree, b.first);
      for (const n of shootsBelow(s.tree, end)) expect(branch.has(n.id)).toBe(true);
    }
    const line = chain(first.tree, biggest.first);
    const two = nextSummer(standIn, cutAll([[line[5]!, "head"], [line[4]!, "head"]]));
    const real = new Set([...shootsBelow(two.tree, line[4]!)].map((n) => n.id)).size;
    const words = ["", "One new shoot ", "Two new shoots", "Three new shoots", "Four new shoots", "Five new shoots"];
    expect(two.story!.text).toContain(words[real]);
  });

  test("says nothing about light when too little wood was near to measure", () => {
    const s = nextSummer(standIn, cutAll([[biggest.first, "thin"]]));
    const empty = { ...first.tree, nodes: [] };
    const told = tellStory({ tree: s.tree, light: s.light, lit: 0.5, fruit: 3, cut: 0.1, start: empty, alone: s.uncut, aloneLight: standIn.light(s.uncut), aloneLit: 0.5, aloneFruit: 5, later: false });
    expect(told.text).toBe("You took the whole branch off. It grew 2 fewer fruit than with no cuts.");
  });

  test("from the second winter on it says which winter it means", () => {
    let m = first;
    for (let i = 1; i <= MOST_SUMMERS; i++) {
      m = nextSummer(standIn, m.phase === "summer" ? backToWinter(m) : m);
      expect(m.summers).toBe(i);
    }
    const again = backToWinter(m);
    const s = nextSummer(standIn, makeCut(standIn, again, { node: branches(again.tree)[3]!.first, kind: "thin" }));
    expect(s.story!.text).toContain("with no cuts last winter");
  });
});

test("the share on a button is what gets added to \"You cut off\"", () => {
  const one = makeCut(standIn, first, { node: biggest.first, kind: "thin" });
  const next = branches(one.tree)[0]!;
  const two = makeCut(standIn, one, { node: next.first, kind: "thin" });
  expect(one.score.cut + next.share * (1 - one.score.cut)).toBeCloseTo(two.score.cut, 9);
});

test("a small cut is never called 0%", () => {
  expect(amount(0)).toBe("0%");
  expect(amount(0.002)).toBe("under 1%");
  expect(amount(0.114)).toBe("11%");
});
