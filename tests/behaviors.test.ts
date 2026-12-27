import { describe, expect, test } from "vitest";
import { isYoungWood, liveLength, removedShare, woodAge } from "../src/contract.ts";
import type { Tree, Vec3 } from "../src/contract.ts";
import { cut, grow, makeTree, regrow } from "../src/engine/index.ts";
import { marks } from "../src/engine/marks.ts";
import { rubbing } from "../src/engine/rub.ts";
import { RULES, stillOpen, takenOff } from "../src/engine/season.ts";
import { fruit, FRUIT, GOOD_LIGHT } from "../src/engine/score.ts";
import { beyond, handmade, mean, newBeyond, orchard, withChanged } from "./trees.ts";
import type { Piece } from "./trees.ts";

/**
 * One block per behavior in SOURCES.md. Each checks the behavior, then turns its rule off and checks that it is gone,
 * so a test here can't pass by luck once the rule is taken out.
 */

const nextSummer = (tree: Tree, seed = 9) => regrow(tree, { seed, years: 1 });
const trees = orchard(12, 7);

/** The node and the three below it on the same branch. */
function fourBelow(tree: Tree, id: number): number[] {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const ids = [id];
  for (let n = byId.get(id)!; ids.length < 4 && n.parent !== null; ids.push(n.id)) n = byId.get(n.parent)!;
  return ids;
}
/** Places in the middle of last summer's shoots: four pieces below, and more above. */
function middles(tree: Tree): number[] {
  const kids = new Set(tree.nodes.map((n) => n.parent));
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const fresh = (id: number) => byId.get(id)!.yearMade === tree.year;
  return tree.nodes.filter((n) => kids.has(n.id) && fourBelow(tree, n.id).every(fresh)).map((n) => n.id).filter((_, i) => i % 7 === 0).slice(0, 4);
}
const branchStarts = (tree: Tree) => tree.nodes.filter((n) => n.axis === "side" && n.alive).map((n) => n.id);

/** Thins branches in a mixed-up but fixed order until about this share of the live wood is gone. */
function thinTo(tree: Tree, share: number): Tree {
  let now = tree;
  for (const id of branchStarts(tree).sort((a, b) => ((a * 7919) % 1009) - ((b * 7919) % 1009))) {
    if (removedShare(tree, now) >= share - 0.02) break;
    if (!now.nodes.some((n) => n.id === id)) continue;
    const next = cut(now, id, "thin");
    if (removedShare(tree, next) <= share + 0.02) now = next;
  }
  expect(Math.abs(removedShare(tree, now) - share)).toBeLessThan(0.03);
  return now;
}

describe("1. heading wakes the buds just below the cut", () => {
  const shoots = () => trees.flatMap((t) => {
    const uncut = nextSummer(t);
    return middles(t).map((id) => {
      const below = fourBelow(t, id);
      const starts = (after: Tree) => after.nodes.filter((n) => n.id >= t.nextId && below.includes(n.parent!)).length;
      return { cut: starts(nextSummer(cut(t, id, "head"))), uncut: starts(uncut) };
    });
  });
  test("several new shoots there, far more than without the cut", () => {
    const all = shoots();
    expect(all.length).toBeGreaterThan(20);
    expect(mean(all.map((x) => x.cut))).toBeGreaterThan(2);
    expect(mean(all.map((x) => x.uncut))).toBeLessThan(1);
  });
  test("without the hold of the tip there is nothing to wake", () => {
    const [on, off] = [shoots(), withChanged(RULES, { tipHold: 0 }, shoots)];
    const extra = (all: typeof on) => mean(all.map((x) => x.cut - x.uncut));
    expect(extra(off)).toBeLessThan(extra(on) - 0.3);
  });
  test("a cut into older wood wakes fewer shoots than one into last summer's wood", () => {
    const perCut = (old: boolean) => mean(trees.flatMap((t) => {
      const kids = new Set(t.nodes.map((n) => n.parent));
      const spots = old ? t.nodes.filter((n) => kids.has(n.id) && woodAge(t, n) === 3 && removedShare(t, cut(t, n.id, "head")) < 0.1).map((n) => n.id).slice(0, 4) : middles(t);
      return spots.map((id) => {
        const near = fourBelow(t, id);
        return nextSummer(cut(t, id, "head")).nodes.filter((n) => n.id >= t.nextId && near.includes(n.parent!)).length;
      });
    }));
    expect(perCut(true)).toBeLessThan(perCut(false) - 1);
    // With older buds as wide awake as fresh ones, the difference is mostly gone.
    const gone = withChanged(RULES, { sleeping: 1 }, () => perCut(false) - perCut(true));
    expect(gone).toBeLessThan(perCut(false) - perCut(true) - 0.3);
  });
});

test("2. thinning takes the whole branch and wakes no cluster of shoots there", () => {
  const thinned: number[] = [], headed: number[] = [];
  for (const t of trees) {
    const starts = (after: Tree, near: number[]) => after.nodes.filter((n) => n.id >= t.nextId && near.includes(n.parent!)).length;
    for (const id of branchStarts(t).filter((_, i) => i % 9 === 0).slice(0, 4)) {
      const after = cut(t, id, "thin");
      expect(after.nodes.some((n) => n.id === id)).toBe(false);
      expect(beyond(after, [id])).toEqual([]);
      thinned.push(starts(nextSummer(after), fourBelow(t, after.pastCuts[0]!.at)));
    }
    for (const id of middles(t)) headed.push(starts(nextSummer(cut(t, id, "head")), fourBelow(t, id)));
  }
  expect(thinned.length).toBeGreaterThan(20);
  expect(Math.max(...thinned)).toBeLessThanOrEqual(1);
  expect(mean(headed)).toBeGreaterThan(mean(thinned) + 1.5);
});

describe("3. too much off in one winter brings water sprouts", () => {
  /** New upright shoots from wood that was more than a year old. */
  const sprouts = (share: number) => mean(trees.map((t) => {
    const after = nextSummer(thinTo(t, share));
    const old = new Set(t.nodes.filter((n) => woodAge(t, n) > 1).map((n) => n.id));
    return after.nodes.filter((n) => n.id >= t.nextId && n.axis === "side" && old.has(n.parent!) && n.direction[1] > 0.8).length;
  }));
  test("none at 20%, a few at 35%, more at 50%", () => {
    const [mild, hard, harder] = [sprouts(0.2), sprouts(0.35), sprouts(0.5)];
    expect(mild).toBeLessThan(0.3);
    expect(hard).toBeGreaterThan(1);
    expect(harder).toBeGreaterThan(hard);
    expect(withChanged(RULES, { sproutChance: 0 }, () => sprouts(0.5))).toBeLessThan(0.3);
  });
  test("the mark is a quarter of the live wood, counted over all cuts of one winter", () => {
    expect(RULES.tooMuch).toBe(0.25);
    const t = trees[1]!;
    const after = thinTo(t, 0.35);
    expect(takenOff(after)).toBeCloseTo(removedShare(t, after), 9);
    expect(takenOff(nextSummer(after))).toBe(0);
  });
});

describe("4. upright wood grows, flat wood fruits", () => {
  /** A trunk with two arms that are twins, except that one points up more. */
  const arm = (side: 1 | -1, up: number): Vec3[] => {
    const flat = Math.sqrt(1 - up * up);
    return Array.from({ length: 6 }, (_, k): Vec3 => [side * flat * 0.055 * (k + 1), 0.8 + up * 0.055 * (k + 1), 0]);
  };
  const twins = (left: number, right: number) => {
    const trunk: Piece[] = [[0, [0, 0.4, 0], { bud: "spent" }], [1, [0, 0.8, 0], { bud: "spent", radius: 0.01 }]];
    const rows: Piece[] = [...trunk];
    for (const points of [arm(-1, left), arm(1, right)]) points.forEach((p, k) => rows.push([k ? rows.length : 2, p, k ? { axis: "main" } : { axis: "side" }]));
    return handmade(rows);
  };
  const lead = (left: number, right: number) => {
    const t = twins(left, right);
    return mean(Array.from({ length: 30 }, (_, seed) => {
      const after = nextSummer(t, seed);
      return newBeyond(after, [14]) - newBeyond(after, [8]);
    }));
  };
  test("the steeper of two twins makes longer shoots", () => {
    expect(Math.abs(lead(0.5, 0.5))).toBeLessThan(0.8);
    expect(lead(0.1, 0.95)).toBeGreaterThan(1.5);
    expect(lead(0.95, 0.1)).toBeLessThan(-1.5);
    expect(withChanged(RULES, { upright: 0, tipHold: 0 }, () => lead(0.1, 0.95))).toBeLessThan(0.8);
  });
  test("the top bud takes more than any bud under it", () => {
    const share = () => mean(trees.map((t) => {
      const kids = new Set(t.nodes.map((n) => n.parent));
      const after = nextSummer(t);
      const by = (tip: boolean) => {
        const ids = t.nodes.filter((n) => n.alive && n.yearMade === t.year && !kids.has(n.id) === tip && n.bud === "active").map((n) => n.id);
        return ids.length ? newBeyond(after, ids) / ids.length : 0;
      };
      return by(true) - by(false);
    }));
    expect(share()).toBeGreaterThan(1);
    expect(withChanged(RULES, { tipHold: 0, lessPerPiece: 1, upright: 0 }, share)).toBeLessThan(share());
  });
  test("flat wood carries fruit more often than upright wood in the same light", () => {
    const rate = (flat: boolean) => {
      let all = 0, some = 0;
      // Ten draws of luck per tree: the gap in the source is small (30.4% against 24.3%), so it takes many pieces to see it.
      for (const t of trees.flatMap((t) => Array.from({ length: 10 }, (_, k) => ({ ...t, seed: t.seed + 1000 * k })))) {
        const has = new Set(fruit(t, new Map(t.nodes.map((n) => [n.id, 0.6]))));
        for (const n of t.nodes) {
          if (!isYoungWood(t, n) || woodAge(t, n) < 2 || (flat ? n.direction[1] > 0.3 : n.direction[1] < 0.8)) continue;
          all++;
          if (has.has(n.id)) some++;
        }
      }
      expect(all).toBeGreaterThan(1000);
      return some / all;
    };
    expect(rate(true)).toBeGreaterThan(1.12 * rate(false));
    expect(withChanged(FRUIT, { onUpright: FRUIT.onFlat }, () => rate(true) / rate(false))).toBeLessThan(1.08);
  });
});

describe("5. fruit needs light", () => {
  test("a spot under 30% of full sun carries none", () => {
    expect(GOOD_LIGHT).toBe(0.3);
    const t = trees[2]!;
    expect(fruit(t, new Map(t.nodes.map((n) => [n.id, 0.299])))).toEqual([]);
    expect(fruit(t, new Map(t.nodes.map((n) => [n.id, 0.3]))).length).toBeGreaterThan(10);
  });
  test("branches in deep shade die, and only when that rule is on", () => {
    const dead = (shedBelow?: number) => mean(Array.from({ length: 6 }, (_, i) =>
      grow(200 + i, "neglected", 10, shedBelow === undefined ? {} : { shedBelow }).nodes.filter((n) => !n.alive).length));
    expect(dead()).toBeGreaterThan(3);
    expect(dead(0)).toBe(0);
  });
});

describe("6. branches that rub, die, or grow inward", () => {
  /** Two limbs from one trunk, in short pieces. The second bends around and passes `under` meters below the first. */
  const cross = (under: number): Tree => {
    const rows: Piece[] = [[0, [0, 0.5, 0], { radius: 0.02, bud: "spent" }], [1, [0, 1, 0], { radius: 0.02, bud: "spent" }]];
    const limb = (from: number, points: Vec3[], radius: number) => points.forEach((p, k) =>
      rows.push([k ? rows.length : from, p, { axis: k ? "main" : "side", radius, bud: k === points.length - 1 ? "active" : "spent" }]));
    limb(2, [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((x): Vec3 => [x, 1, 0]), 0.01);
    const y = 1 - under;
    limb(1, [[0.1, 0.6, 0.1], [0.2, 0.7, 0.2], [0.3, 0.8, 0.25], [0.45, 0.9, 0.2], [0.55, y, 0.1], [0.55, y, -0.1], [0.55, y, -0.2]], 0.008);
    return handmade(rows, 4);
  };
  test("the thinner of two rubbing branches is marked and grows less", () => {
    expect([...rubbing(cross(0.02))]).toEqual([16]);
    expect(marks(cross(0.02)).rubbing).toEqual([11]);
    expect(rubbing(cross(0.1)).size).toBe(0);
    // Little energy to go around, so a branch that gets less really makes shorter shoots.
    const poor = { ...cross(0.02), rootEnergy: 2 };
    poor.params = { ...poor.params, alpha: 0.8 };
    const shoots = () => mean(Array.from({ length: 20 }, (_, seed) => newBeyond(nextSummer(poor, seed), [16])));
    expect(withChanged(RULES, { rubLoss: 0 }, shoots)).toBeGreaterThan(shoots() + 0.5);
  });
  test("a crossing branch shades the one it crosses", async () => {
    const { light } = await import("../src/engine/light.ts");
    const t = cross(-0.06); // it now passes over the first limb
    const without = cut(t, 11, "thin");
    expect(light(without).get(8)!).toBeGreaterThan(light(t).get(8)! + 0.02);
  });
  test("inward, upright and dead branches are marked by the piece to cut", () => {
    const t = handmade([
      [0, [0, 1, 0], { radius: 0.02 }], [1, [0, 2, 0]],
      [1, [0.6, 1.1, 0], { axis: "side", radius: 0.01 }], [3, [1, 1.2, 0]],
      [3, [0.2, 1.3, 0.1], { axis: "side" }], // back to the trunk
      [3, [0.62, 1.6, 0], { axis: "side" }], // straight up
      [1, [-0.5, 1.1, 0], { axis: "side", alive: false, bud: "dead" }], [7, [-0.8, 1.1, 0], { alive: false, bud: "dead" }],
    ], 4);
    expect(marks(t)).toEqual({ rubbing: [], dead: [7], inward: [5], upright: [6] });
    for (const id of [5, 6, 7]) expect(() => cut(t, id, "thin")).not.toThrow();
  });
});

describe("7. a cut leaves a wound", () => {
  /** What the wood past a wound of this size on the trunk still grows. */
  const grows = (radius: number, year = 0) => mean([1, 5, 9].map((i) => {
    const t = trees[i]!;
    const at = t.nodes.find((n) => n.position[1] > 0.5)!.id;
    const hurt: Tree = radius ? { ...t, pastCuts: [{ node: 99999, kind: "thin", at, year: t.year - year, radius, length: 0 }] } : t;
    return mean([1, 2, 3, 4, 5].map((seed) => newBeyond(nextSummer(hurt, seed), [at])));
  }));
  test("a big trunk wound costs more than a small one", () => {
    const [none, small, big] = [grows(0), grows(0.006), grows(0.03)];
    expect(small).toBeLessThanOrEqual(none);
    expect(big).toBeLessThan(small * 0.95);
    expect(withChanged(RULES, { woundLoss: 0 }, () => grows(0.03))).toBe(none);
  });
  test("a wound closes from its rim, a small one first", () => {
    const wound = (radius: number) => ({ node: 5, kind: "thin" as const, at: 1, year: 3, radius, length: 0 });
    expect(stillOpen(wound(0.03), 3)).toBe(1);
    expect(stillOpen(wound(0.006), 5)).toBe(0);
    expect(stillOpen(wound(0.03), 5)).toBeGreaterThan(0.5);
    expect(grows(0.03, 4)).toBeGreaterThan(grows(0.03));
  });
  test("the wound is as wide as the wood that was cut", () => {
    const t = trees[0]!;
    const id = branchStarts(t)[0]!;
    expect(cut(t, id, "thin").pastCuts[0]!.radius).toBe(t.nodes.find((n) => n.id === id)!.radius);
  });
});

describe("8. hard pruning is answered from the roots, but the tree ends up smaller", () => {
  const after = (years: number, share: number) => mean(trees.map((t) => {
    const start = share ? thinTo(t, share) : t;
    return liveLength(regrow(start, { seed: 4, years })) / (years === 1 ? liveLength(start) : liveLength(t));
  }));
  test("each meter that is left grows more in the first summer", () => {
    expect(after(1, 0.4)).toBeGreaterThan(after(1, 0) + 0.03);
  });
  test("three summers later the harder pruned tree is still the smaller one", () => {
    const [none, some, much] = [after(3, 0), after(3, 0.2), after(3, 0.4)];
    expect(some).toBeLessThan(none);
    expect(much).toBeLessThan(some);
  });
});

describe("makeTree", () => {
  test("a one-trunk tree of 3 to 6 years, the same every time", () => {
    const ages = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const t = makeTree(seed);
      ages.add(t.year);
      expect(t.shape).toBe("one-trunk");
      expect(JSON.stringify(makeTree(seed))).toBe(JSON.stringify(t));
    }
    expect([...ages].sort()).toEqual([3, 4, 5, 6]);
  });
  test("cut and grow leave the tree they were given alone", () => {
    const t = trees[3]!;
    const before = JSON.stringify(t);
    grow(cut(t, branchStarts(t)[2]!, "thin"), 2);
    expect(JSON.stringify(t)).toBe(before);
  });
  test("two seasons at once equal one and then one", () => {
    const t = cut(trees[4]!, branchStarts(trees[4]!)[1]!, "thin");
    expect(JSON.stringify(grow(t, 2))).toBe(JSON.stringify(grow(grow(t, 1), 1)));
  });
});
