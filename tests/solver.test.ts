import { readFileSync, readdirSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { isYoungWood, removedShare } from "../src/contract.ts";
import type { Cut, Tree } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { LEAF, light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { score } from "../src/engine/score.ts";
import { branchesOf, coverOf, cutsFor, woodLeft } from "../src/solver/branches.ts";
import { guess, lightNow, shadeOf } from "../src/solver/guess.ts";
import { BUDGET, EFFORTS, solve, solving } from "../src/solver/index.ts";
import type { Answer, Care, Progress } from "../src/solver/index.ts";
import { look, sunWithout } from "../src/solver/look.ts";
import { gardenerCuts, greedyCuts, randomCuts } from "../src/solver/rivals.ts";
import { reasonFor } from "../src/solver/words.ts";
import { mean, orchard } from "./trees.ts";

// The Mac these run on is often busy with other work.
vi.setConfig({ testTimeout: 60_000 });

const trees = orchard(8, 6, 500);
const SMALL: Care = { ...EFFORTS.quick, rounds: 3 };
/** What the summers after these cuts score, on luck the solver doesn't use. */
const worth = (tree: Tree, cuts: readonly Cut[]) => mean([7, 8, 9].map((seed) => score(regrow(cut(tree, cuts), { seed, years: 1 })).share30));

test("a look sees the same light as the engine, before and after a branch is gone", () => {
  for (const tree of trees.slice(0, 4)) {
    const l = look(tree, 64), sun = light(tree, LEAF, 64);
    const without = (gone: Uint8Array) => new Map([...sunWithout(l, gone)].map((s, i) => [tree.nodes[l.spots[i]!]!.id, s]));
    const before = without(new Uint8Array(tree.nodes.length));
    for (const [id, share] of sun) expect(before.get(id)).toBeCloseTo(share, 12);
    const b = branchesOf(tree, 0.25);
    const picked = [Math.floor(b.choices.length / 2)];
    const after = cut(tree, cutsFor({ ...b, dead: [] }, picked));
    const left = new Set(after.nodes.map((n) => n.id));
    const then = without(Uint8Array.from(tree.nodes, (n) => Number(!left.has(n.id))));
    for (const [id, share] of light(after, LEAF, 64)) expect(then.get(id)).toBeCloseTo(share, 12);
  }
});

test("the quick guess for every extra cut equals counting it out one by one", () => {
  for (const tree of trees.slice(0, 4)) {
    const b = branchesOf(tree, 0.25), cover = coverOf(b, tree);
    const shade = shadeOf(look(tree, 16), cover);
    const picked = [1];
    const all = guess(shade, b.choices, picked, 0.1);
    for (let c = 0; c < b.choices.length; c++) {
      const one = guess(shade, b.choices, [...picked, c], 0.1);
      expect(all.litWith[c]).toBeCloseTo(one.lit, 9);
      expect(all.spotsWith[c]).toBeCloseTo(one.spots, 9);
    }
    const none = guess(shade, b.choices, [], 0.1), now = lightNow(shade, 0.1);
    expect(none.lit).toBeCloseTo(now.lit, 9);
    expect(none.spots).toBe(tree.nodes.filter((n) => isYoungWood(tree, n)).length);
  }
});

test("the wood count is the engine's own, also for cuts inside each other", () => {
  for (const tree of trees) {
    const b = branchesOf(tree, 0.25);
    const inner = b.choices.findIndex((c) => c.inside >= 0);
    const picked = [inner, b.choices[inner]!.inside, 0];
    const { adds, removed } = woodLeft(b, picked);
    expect(removed).toBeCloseTo(removedShare(tree, cut(tree, cutsFor(b, picked))), 12);
    for (let c = 0; c < adds.length; c += 5) {
      expect(removed + adds[c]!).toBeCloseTo(removedShare(tree, cut(tree, cutsFor(b, [...picked, c]))), 12);
    }
  }
});

test("same tree and same budget: the same answer, down to the last digit", () => {
  for (const tree of trees.slice(0, 4)) {
    const first = solve(tree, BUDGET, SMALL);
    expect(solve(structuredClone(tree), BUDGET, SMALL)).toEqual(first);
    const { seed, shape, year } = tree;
    expect(solve(grow(seed, shape, year), BUDGET, SMALL)).toEqual(first);
  }
});

test("every method stays inside the budget and takes the dead wood", () => {
  for (const tree of orchard(8, 8, 520)) {
    const planned = solve(tree, BUDGET, SMALL);
    const ways = [planned.cuts, randomCuts(tree, BUDGET), gardenerCuts(tree, BUDGET), greedyCuts(tree, BUDGET, 12, { sees: "winter", by: "light" }, SMALL, [1, 2])];
    for (const cuts of ways) {
      const after = cut(tree, cuts);
      expect(removedShare(tree, after)).toBeGreaterThan(BUDGET.least - 1e-9);
      expect(removedShare(tree, after)).toBeLessThan(BUDGET.most + 1e-9);
      expect(after.nodes.filter((n) => !n.alive && n.axis === "side")).toEqual([]);
    }
    expect(planned.cuts.filter((c) => !c.dead).length).toBeLessThanOrEqual(BUDGET.cuts);
    expect(planned.removed).toBeCloseTo(removedShare(tree, cut(tree, planned.cuts)), 12);
  }
}, 60_000);

test("another budget works too", () => {
  const { cuts, removed } = solve(trees[1]!, { least: 0.09, most: 0.11, cuts: 3 }, SMALL);
  expect(cuts.filter((c) => !c.dead).length).toBeLessThanOrEqual(3);
  expect(removed).toBeGreaterThan(0.09 - 1e-9);
  expect(removed).toBeLessThan(0.11 + 1e-9);
});

test("cuts already made this winter count, so asking twice doesn't take twice the wood", () => {
  for (const tree of orchard(4, 8, 520)) {
    const half = cut(tree, solve(tree, { least: 0.09, most: 0.12, cuts: 4 }, SMALL).cuts);
    const rest = solve(half, BUDGET, SMALL);
    const done = cut(half, rest.cuts);
    expect(removedShare(tree, done)).toBeGreaterThan(BUDGET.least - 1e-9);
    expect(removedShare(tree, done)).toBeLessThan(BUDGET.most + 1e-9);
    const more = solve(done, BUDGET, SMALL);
    expect(more.cuts).toEqual([]);
    expect(more.planned).toEqual(more.uncut);
  }
}, 60_000);

test("a tree too small to cut says so in plain words", () => {
  expect(() => solve(grow(1, "one-trunk", 1), BUDGET, SMALL)).toThrow("There is no way to cut this tree inside the budget.");
});

test("planning beats random cuts and doing nothing on trees and summers it has not seen", () => {
  const some = orchard(12, 7, 540);
  const planned = mean(some.map((t) => worth(t, solve(t, BUDGET, SMALL).cuts)));
  expect(planned).toBeGreaterThan(mean(some.map((t) => worth(t, randomCuts(t, BUDGET)))) + 0.03);
  expect(planned).toBeGreaterThan(mean(some.map((t) => worth(t, []))) + 0.03);
}, 60_000);

test("the greedy rivals really take the best cut each time", () => {
  const some = orchard(12, 7, 540);
  const random = mean(some.map((t) => worth(t, randomCuts(t, BUDGET))));
  for (const how of [{ sees: "winter", by: "light" }, { sees: "summer", by: "light for wood" }] as const) {
    expect(mean(some.map((t) => worth(t, greedyCuts(t, BUDGET, 12, how, EFFORTS.full, [1, 2])))), how.sees).toBeGreaterThan(random + 0.01);
  }
  // The first cut, checked one by one: no other cut of the winter tree gives a larger share.
  const tree = trees[4]!, b = branchesOf(tree, BUDGET.most);
  const cuts = greedyCuts(tree, BUDGET, 12, { sees: "winter", by: "light" }, { ...SMALL, floor: 0.01 }, [1]);
  const shade = shadeOf(look(tree, SMALL.rays), coverOf(b, tree));
  const share = (c: number) => {
    const { lit, spots } = guess(shade, b.choices, [c], SMALL.blur);
    return lit / spots;
  };
  const { adds } = woodLeft(b, []);
  const could = b.choices.map((_, c) => c).filter((c) => adds[c]! >= 0.02 && adds[c]! <= BUDGET.most);
  const best = could.reduce((x, y) => (share(y) > share(x) + 1e-12 ? y : x));
  expect(cuts).toContainEqual({ node: b.choices[best]!.node, kind: b.choices[best]!.kind });
}, 60_000);

test("the gardener takes rubbing branches first, then inward, then upright ones", () => {
  let checked = 0;
  for (const tree of orchard(12, 8, 560)) {
    const { rubbing, inward, upright } = marks(tree);
    const b = branchesOf(tree, BUDGET.most);
    const list = [...new Set([...rubbing, ...inward, ...upright])].filter((id) => b.choices.some((c) => c.kind === "thin" && c.node === id && c.share >= 0.01 && c.share <= 0.1));
    if (!list.length) continue;
    checked++;
    // Room for just one cut of that size: it has to be the first on the list.
    const share = b.choices.find((c) => c.kind === "thin" && c.node === list[0])!.share;
    const dead = new Set(b.dead.map((c) => c.node));
    expect(gardenerCuts(tree, { least: 0.99 * share, most: 1.01 * share }).filter((c) => !dead.has(c.node))).toEqual([{ node: list[0], kind: "thin" }]);
  }
  expect(checked).toBeGreaterThan(5);
});

test("giving cuts back and planning them again makes the plan better", () => {
  const some = orchard(8, 7, 580);
  const value = (rounds: number) => mean(some.map((t) => worth(t, solve(t, BUDGET, { ...EFFORTS.quick, rounds }).cuts)));
  expect(value(20)).toBeGreaterThan(value(0));
}, 60_000);

test("told to wrap up at once, it makes one plan in a few tries", () => {
  const steps = solving(trees[2]!, BUDGET, EFFORTS.full);
  let step: IteratorResult<Progress, Answer> = steps.next(), done = 0;
  while (!step.done) {
    expect(step.value.done).toBeGreaterThanOrEqual(done);
    done = step.value.done;
    step = steps.next(true);
  }
  expect(step.value.finished).toBe(false);
  expect(step.value.tries).toBeLessThan(8);
  expect(step.value.removed).toBeGreaterThan(BUDGET.least - 1e-9);
  for (const c of step.value.cuts) expect(c.reason).not.toBe("");
});

test("the effect of a cut is the plan with it next to the plan without it", () => {
  const tree = trees[2]!;
  const { cuts, planned, uncut } = solve(tree, BUDGET, SMALL);
  const share = (list: typeof cuts) => {
    const sun = [...light(regrow(cut(tree, list), { seed: 2000, years: 1 }), LEAF, 32).values()];
    return sun.filter((s) => s >= 0.3).length / sun.length;
  };
  expect(planned.share).toBeCloseTo(share(cuts), 12);
  expect(uncut.share).toBeCloseTo(share([]), 12);
  for (const c of cuts) if (c.effect) expect(c.effect.share).toBeCloseTo(share(cuts) - share(cuts.filter((x) => x !== c)), 12);

  // The counts, once more, straight from the two trees.
  const summer = (list: typeof cuts) => {
    const next = regrow(cut(tree, list), { seed: 2000, years: 1 });
    return { next, sun: light(next, LEAF, 32), lit: [...light(next, LEAF, 32).values()].filter((s) => s >= 0.3).length };
  };
  const all = summer(cuts), stays = new Set(cut(tree, cuts).nodes.map((n) => n.id));
  const live = cuts.filter((c) => c.effect);
  expect(live.length).toBeGreaterThan(3);
  for (const c of live) {
    const { next, sun, lit } = summer(cuts.filter((x) => x !== c));
    const parent = new Map(next.nodes.map((n) => [n.id, n.parent]));
    const onIt = (id: number) => {
      for (let up: number | null | undefined = c.kind === "thin" ? id : parent.get(id); up !== null && up !== undefined; up = parent.get(up)) if (up === c.node) return true;
      return false;
    };
    const own = [...sun].filter(([id]) => onIt(id));
    expect(c.effect!.lit).toBeCloseTo(all.lit - lit, 9);
    expect(c.effect!.own).toBeCloseTo(own.length, 9);
    expect(c.effect!.ownDark).toBeCloseTo(own.filter(([, s]) => s < 0.3).length, 9);
    let opened = 0;
    for (const [id, s] of sun) if (!onIt(id) && stays.has(id) && all.sun.has(id)) opened += Number(all.sun.get(id)! >= 0.3) - Number(s >= 0.3);
    expect(c.effect!.opened).toBeCloseTo(opened, 9);
  }
});

test("reasons only say what the numbers say", () => {
  const plain = { node: 1, kind: "thin" as const, wood: 0.02, dead: false, crossing: false, inward: false, upright: false };
  const say = (effect: object, more: object = {}) => reasonFor({ ...plain, effect: { share: 0.004, lit: 0, opened: 0, own: 10, ownDark: 0, ...effect }, ...more });
  expect(say({ opened: 6 })).toBe("It lets light in: 6 more spots on the branches you keep get enough sun next summer.");
  expect(say({ opened: 1 })).toContain("1 more spot on the branches you keep gets enough sun");
  expect(say({ ownDark: 8 })).toBe("This branch sits in the shade: 8 of its own 10 spots would be too dark.");
  expect(say({ ownDark: 8 }, { crossing: true, upright: true })).toContain("The branch also rubs against another branch and shoots nearly straight up.");
  expect(say({ share: 0.012 })).toContain("goes up by 1.2 points");
  expect(say({ share: 0.043, lit: -5, opened: 6 })).toBe("It lets light in: 6 more spots on the branches you keep get enough sun next summer. Over the whole tree it still leaves 5 fewer lit spots.");
  expect(say({ share: 0.0001, opened: 6 })).toContain("no extra light by itself");
  expect(say({ share: -0.01, opened: 3 })).toBe("This cut costs a little light: the share of young wood in good light goes down by 1.0 points. It is here to reach the amount of wood the plan has to take off.");
  expect(reasonFor({ ...plain, dead: true })).toContain("dead");
});

test("the solver uses no clock, no Math.random and nothing from the harness", () => {
  const folder = new URL("../src/solver/", import.meta.url);
  for (const file of readdirSync(folder)) {
    const text = readFileSync(new URL(file, folder), "utf8");
    expect(text, file).not.toMatch(/Math\.random|Date\.|from "[^"]*bench|Math\.(sin|cos|exp|pow|hypot|log)\b/);
    if (file !== "run.ts") expect(text, file).not.toContain("performance.now");
  }
});
