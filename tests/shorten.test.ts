import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Shape, Tree } from "../src/contract.ts";
import { cut, grow } from "../src/engine/index.ts";
import { badSpot, branches, chain, goodSpot, mapOf, shortenPoint } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";
import { TEN, TenTrees } from "../src/view/ten-trees.ts";
import plan from "../src/view/tree-one-plan.json";
import { handmade } from "./trees.ts";
import type { Piece } from "./trees.ts";

/**
 * What a real pruner cuts back to, read off the tree the engine leaves and not off the rule: after the cut, the end that stays
 * has a living bud from last summer, or a living side branch of the same branch one piece below it.
 */
function fine(tree: Tree, id: number): boolean {
  if (!tree.nodes.some((x) => x.parent === id && x.alive)) return false;
  const left = cut(tree, [{ node: id, kind: "head" }]).nodes;
  const end = left.find((x) => x.id === id)!;
  if (!end.alive) return false;
  if (end.yearMade === tree.year && ["active", "dormant"].includes(end.bud)) return true;
  return end.axis === "main" && left.some((x) => x.parent === end.parent && x.axis === "side" && x.alive);
}

/** The part of a branch where it may be shortened, as places in its line. Not changed by the rule. */
const range = (many: number, trunk: boolean) => [Math.max(trunk ? 1 : 0, Math.ceil(many * (trunk ? 0.5 : 0.25)) - 1), Math.min(many - 2, Math.floor(many * 0.8) - 1)] as const;

const practice = (JSON.parse(readFileSync("bench/split.json", "utf8")) as { practice: { seed: number; shape: Shape; years: number }[] }).practice;
const TREES: [string, () => Tree][] = [
  ...TEN.map((t, i): [string, () => Tree] => [`tree ${i + 1} of /test`, () => grow(t.seed, t.shape, t.years)]),
  ...GOOD_ONES.map((seed): [string, () => Tree] => [`opening tree ${seed}`, () => engine.makeTree(seed)]),
  // Every other practice tree. The 240 test trees are never read here.
  ...practice.filter((_, i) => i % 2 === 0).map((t): [string, () => Tree] => [`practice tree ${t.shape} ${t.seed}`, () => grow(t.seed, t.shape, t.years)]),
];

describe("where Shorten cuts, on grown trees", () => {
  it("there are 55 of them", () => expect(TREES).toHaveLength(55));

  it.each(TREES)("%s: always a good spot, the nearest one, and the engine takes it", { timeout: 60_000 }, (_, make) => {
    const tree = make();
    const took = new Set<number>();
    let off = 0, on = 0;
    for (const first of [null, ...branches(tree).map((b) => b.first)]) {
      const line = chain(tree, first);
      const [from, to] = range(line.length, first === null);
      const spots = line.map((_, i) => i).filter((i) => i >= from && i <= to && fine(tree, line[i]!));
      line.forEach((tapped, i) => {
        const at = shortenPoint(tree, first, tapped);
        if (at === null) {
          off++;
          expect(spots).toEqual([]);
          return;
        }
        on++;
        expect(goodSpot(tree, at)).toBe(true);
        // Nearest first, and further out when two are as near.
        expect(line.indexOf(at)).toBe([...spots].sort((a, b) => Math.abs(a - i) - Math.abs(b - i) || b - a)[0]);
        took.add(at);
      });
    }
    expect(on).toBeGreaterThan(0);
    expect(off).toBeGreaterThan(0);
    for (const node of took) {
      const after = cut(tree, [{ node, kind: "head" }]);
      expect(after.nodes.length).toBeLessThan(tree.nodes.length);
      expect(after.nodes.some((n) => n.id === node)).toBe(true);
    }
  });
});

/** A trunk of two pieces, then a branch of eight from the first one. All of it is `old` wood but what `more` says. */
const old = { yearMade: 1 };
const trunk: Piece[] = [[0, [0, 0.1, 0], old], [1, [0, 0.2, 0], old]];
const limb = (more: (i: number) => object = () => ({})): Piece[] => Array.from({ length: 8 }, (_, i): Piece => [i === 0 ? 1 : i + 2, [0.1 * (i + 1), 0.1, 0], { ...old, ...more(i) }]);
/** Ids 3 to 10 are the branch. It may be shortened at the end of its second to sixth piece: 4 to 8. */
const by = (tree: Tree, tapped: number) => shortenPoint(tree, 3, tapped);

describe("each rule on a tree drawn by hand", () => {
  it("old wood: one piece above a live side branch, so the side branch stays", () => {
    const tree = handmade([...trunk, ...limb(), [6, [0.4, 0.2, 0]]], 5);
    expect(chain(tree, 3)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    for (const tapped of chain(tree, 3)) expect(by(tree, tapped)).toBe(7);
    const side = tree.nodes.find((n) => n.parent === 6 && n.axis === "side")!.id;
    expect(cut(tree, [{ node: 7, kind: "head" }]).nodes.some((n) => n.id === side)).toBe(true);
    // Cut where the side branch grows, and the engine takes the side branch too.
    expect(goodSpot(tree, 6)).toBe(false);
    expect(cut(tree, [{ node: 6, kind: "head" }]).nodes.some((n) => n.id === side)).toBe(false);
    // The same side branch, dead: no spot left.
    const dead = handmade([...trunk, ...limb(), [6, [0.4, 0.2, 0], { alive: false, bud: "dead" }]], 5);
    for (const tapped of chain(dead, 3)) expect(by(dead, tapped)).toBeNull();
  });

  it("two side branches just as near: the one further out", () => {
    const tree = handmade([...trunk, ...limb(), [4, [0.2, 0.2, 0]], [6, [0.4, 0.2, 0]]], 5);
    expect([3, 5, 6, 7, 10].map((t) => by(tree, t))).toEqual([5, 5, 7, 7, 7]);
  });

  it("last summer's wood: at a bud that isn't dead", () => {
    // The whole branch grew last summer, and the buds at 5 and 6 are dead.
    const tree = handmade([...trunk, ...limb((i) => ({ yearMade: 5, bud: i === 2 || i === 3 ? "dead" : "active" }))], 5);
    expect([3, 4, 5, 6, 7, 8, 10].map((t) => by(tree, t))).toEqual([4, 4, 4, 7, 7, 8, 8]);
    // One summer older, and a bud is no reason any more.
    const older = { ...tree, year: 6 };
    expect(by(older, 7)).toBeNull();
  });

  it("no spot: old wood with nothing on it, a dead branch, or nothing alive beyond", () => {
    expect(by(handmade([...trunk, ...limb()], 5), 6)).toBeNull();
    expect(by(handmade([...trunk, ...limb(() => ({ yearMade: 5, alive: false, bud: "dead" }))], 5), 6)).toBeNull();
    // Alive up to 6, dead from there on, all from last summer. 6 itself has nothing alive to take off.
    const tip = handmade([...trunk, ...limb((i) => (i > 3 ? { yearMade: 5, alive: false, bud: "dead" } : { yearMade: 5 }))], 5);
    expect(goodSpot(tip, 6)).toBe(false);
    expect(by(tip, 8)).toBe(5);
  });

  it("the trunk: the same rule, in its upper half", () => {
    const up: Piece[] = Array.from({ length: 9 }, (_, i): Piece => [i, [0, 0.1 * (i + 1), 0], old]);
    // Ten nodes, 0 to 9: it may be shortened at 4 to 7. The side branches grow at 2 and 6.
    const tree = handmade([...up, [2, [0.1, 0.2, 0], old], [6, [0.1, 0.6, 0], old]], 5);
    for (const tapped of chain(tree, null)) expect(shortenPoint(tree, null, tapped)).toBe(7);
    const low = handmade([...up, [2, [0.1, 0.2, 0], old]], 5);
    for (const tapped of chain(low, null)) expect(shortenPoint(low, null, tapped)).toBeNull();
  });
});

describe("the good answer's cuts", () => {
  const { seed, shape, years } = TEN[0]!;
  const tree = grow(seed, shape, years);

  it("a cut in the middle of old wood is marked, one at a side branch isn't, and a whole branch never is", () => {
    const heads = plan.cuts.filter((c) => c.kind === "head") as { node: number; kind: "head" }[];
    const bad = heads.filter((c) => badSpot(tree, c)), good = heads.filter((c) => !badSpot(tree, c));
    expect(bad.length).toBeGreaterThan(0);
    expect(good.length).toBeGreaterThan(0);
    expect(fine(tree, bad[0]!.node)).toBe(false);
    expect(fine(tree, good[0]!.node)).toBe(true);
    for (const c of plan.cuts) expect(badSpot(tree, { node: c.node, kind: "thin" })).toBe(false);
  });
});

describe("a save from before the rule", () => {
  it("opens with its cut where it was made, also where Shorten wouldn't cut now", () => {
    const { seed, shape, years } = TEN[0]!;
    const tree = grow(seed, shape, years);
    const { kids } = mapOf(tree);
    // A cut the old version made in the middle of a branch: of all such cuts, the one that takes the least off, so the summer comes.
    const wrong = branches(tree).flatMap((b) => chain(tree, b.first).slice(0, -1)).filter((id) => kids.has(id) && !goodSpot(tree, id));
    const left = (id: number) => cut(tree, [{ node: id, kind: "head" }]).nodes.length;
    const node = wrong.reduce((a, b) => (left(b) > left(a) ? b : a));
    for (const seen of [false, true]) {
      const text = JSON.stringify({ version: 3, done: [], cuts: [{ node, kind: "head" }], seen, opened: false });
      const game = new TenTrees(engine, { read: () => text, write: () => {} });
      expect(game.returning).toBe(true);
      const now = game.moments.at(-1)!;
      expect(now.phase).toBe(seen ? "summer" : "winter");
      expect(game.moments[1]!.tree.pastCuts.map(({ node, kind }) => ({ node, kind }))).toEqual([{ node, kind: "head" }]);
    }
  });
});
