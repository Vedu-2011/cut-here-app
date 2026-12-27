import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { isYoungWood } from "../src/contract.ts";
import { checkTreeFile } from "../src/check.ts";
import { branches, chain, firstPiece, mapOf, shortenPoint, woodShare, withAllBeyond } from "../src/view/branches.ts";
import { GOOD_LIGHT } from "../src/view/engine-port.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, plainCut, start } from "../src/view/game.ts";
import { standIn } from "./stand-in-engine.ts";
import { GOOD_ONES, TOO_BIG, asksForTree, nextSeed, seedFrom } from "../src/view/seeds.ts";
import { amount, lightAround, shootsBelow, tellStory, turned, verdict } from "../src/view/story.ts";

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
    expect(["", "?utm_source=news", "?tree=12", "?a=b&tree=3"].map(asksForTree)).toEqual([false, false, true, true]);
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
    expect(summer.score.spots).toBe(young.filter((n) => summer.light.get(n.id)! >= GOOD_LIGHT).length);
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

  test("says the light went up only when it did, for every branch of a good size", { timeout: 30_000 }, () => {
    for (const b of branches(first.tree).slice(0, 25)) {
      const cut = makeCut(standIn, first, { node: b.first, kind: "thin" });
      const s = nextSummer(standIn, cut);
      const alone = standIn.grow(first.tree, 1);
      const at = mapOf(first.tree).byId.get(mapOf(first.tree).byId.get(b.first)!.parent!)!.position;
      const around = lightAround({ tree: s.tree, light: s.light, lit: 0, spots: 0, cut: 0, start: first.tree, alone, aloneLight: standIn.light(alone), aloneLit: 0, aloneSpots: 0, plainSpots: 0, later: false }, at);
      const change = around ? around.now - around.alone : 0;
      expect(s.story!.text.includes("let light in")).toBe(change >= 0.02);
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

  test("spots that went light or dark are counted one by one, beside the tree left alone", () => {
    const s = nextSummer(standIn, cutAll([[biggest.first, "thin"]]));
    const alone = standIn.grow(first.tree, 1);
    const aloneLight = standIn.light(alone);
    const both = first.tree.nodes.filter((n) => mapOf(s.tree).byId.has(n.id) && mapOf(alone).byId.get(n.id)?.alive && isYoungWood(s.tree, mapOf(s.tree).byId.get(n.id)!));
    const good = (light: Map<number, number>, id: number) => light.get(id)! >= GOOD_LIGHT;
    expect(turned({ tree: s.tree, light: s.light, start: first.tree, alone, aloneLight })).toEqual({
      lit: both.filter((n) => good(s.light, n.id) && !good(aloneLight, n.id)).length,
      dark: both.filter((n) => !good(s.light, n.id) && good(aloneLight, n.id)).length,
    });
  });

  test("a cut is never called leaving it alone, even when the wood around it is gone", () => {
    const s = nextSummer(standIn, cutAll([[biggest.first, "thin"]]));
    const gone = { ...s.tree, pastCuts: s.tree.pastCuts.map((c) => ({ ...c, at: 9_999_999 })) };
    const told = tellStory({ tree: gone, light: s.light, lit: 0.5, spots: 30, cut: 0.1, start: first.tree, alone: s.uncut, aloneLight: standIn.light(s.uncut), aloneLit: 0.5, aloneSpots: 30, plainSpots: 30, later: false });
    expect(told.text).toMatch(/^What was left of that branch had died/);
    expect(told.text).not.toContain("left it alone");
  });

  test("counts every cut, also one whose place was cut off later", () => {
    const { byId } = mapOf(first.tree);
    const small = branches(first.tree).find((b) => firstPiece(first.tree, byId.get(b.first)!.parent!) === biggest.first)!;
    const s = nextSummer(standIn, cutAll([[small.first, "thin"], [biggest.first, "thin"]]));
    expect(s.story!.text).toContain("After your two cuts");
  });

  test("shoots are counted once, and only on the branch that was shortened", { timeout: 30_000 }, () => {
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
    const told = tellStory({ tree: s.tree, light: s.light, lit: 0.5, spots: 30, cut: 0.1, start: empty, alone: s.uncut, aloneLight: standIn.light(s.uncut), aloneLit: 0.5, aloneSpots: 32, plainSpots: 30, later: false });
    expect(told.text).toBe("With that branch gone, there is less tree to fill. About the same share gets good light as with no cuts, and you have 2 fewer lit spots.");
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

describe("when a cut is called helpful", () => {
  const facts = { cut: 0.1, lit: 0.6, aloneLit: 0.5, spots: 300, aloneSpots: 310, plainSpots: 295, later: false };

  test("only when the share rose, the lit spots kept up with a plain cut, and no more than a quarter came off", () => {
    expect(verdict(facts)).toBe("That helped: a bigger share of what is left gets good light than with no cuts. The tree kept 300 lit spots. A plain cut this size keeps 295, and no cuts at all keeps 310.");
    expect(verdict({ ...facts, spots: 295 })).toContain("That helped");
    expect(verdict({ ...facts, cut: 0.25 })).toContain("That helped");
    for (const worse of [{ spots: 294 }, { cut: 0.26 }, { lit: 0.505 }, { lit: 0.5 }, { lit: 0.4 }]) {
      expect(verdict({ ...facts, ...worse }), JSON.stringify(worse)).not.toContain("That helped");
    }
  });

  test("otherwise it says what was traded, in numbers", () => {
    expect(verdict({ ...facts, spots: 268 })).toBe("A bigger share of what is left gets good light than with no cuts, but a plain cut this size would keep 27 more lit spots.");
    expect(verdict({ ...facts, spots: 294 })).toContain("1 more lit spot.");
    expect(verdict({ ...facts, lit: 0.502 })).toBe("About the same share gets good light as with no cuts, and you have 10 fewer lit spots.");
    expect(verdict({ ...facts, lit: 0.4 })).toBe("That didn't help: a smaller share gets good light than with no cuts, and you have 10 fewer lit spots.");
  });

  test("holds for real cuts too, and the plain cut takes about as much wood", { timeout: 30_000 }, () => {
    let near = 0;
    for (const b of branches(first.tree).slice(0, 12)) {
      const m = makeCut(standIn, first, { node: b.first, kind: "thin" });
      const s = nextSummer(standIn, m);
      const plain = plainCut(standIn, first.tree, m.score.cut)!;
      expect(plain.cut).toBeLessThanOrEqual(m.score.cut + 1e-9);
      if (plain.cut > m.score.cut * 0.8) near++;
      const helped = s.score.lit - s.uncutScore.lit >= 0.01 && s.score.spots >= plain.spots && m.score.cut <= 0.25;
      expect(s.story!.text.includes("That helped"), String(b.first)).toBe(helped);
      expect(s.story!.text.startsWith("That was over 25%, more than Purdue's guide allows")).toBe(m.score.cut > 0.25);
    }
    expect(near).toBeGreaterThan(8);
    expect(plainCut(standIn, first.tree, 0)).toBeNull();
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
