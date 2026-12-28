import type { Cut, Tree } from "../contract.ts";
import { marks } from "../engine/marks.ts";
import { randomFor } from "../engine/math.ts";
import { branchesOf, coverOf, cutsFor, woodLeft } from "./branches.ts";
import type { Branches } from "./branches.ts";
import { ahead, grown, shadeFrom, smallest, top } from "./plan.ts";
import type { Effort, Wood } from "./plan.ts";
import { look } from "./look.ts";

/**
 * The other ways to choose cuts. Same tree, same places to cut, same wood budget, same free dead branches as the solver.
 * None of them plans ahead.
 */

/** Down the list, taking every cut that fits. A usual cut is 1 to 10% of the wood, like in bench/baselines.py. */
function down(b: Branches, order: readonly number[], wood: Wood): number[] {
  const picked: number[] = [];
  let { adds, removed } = woodLeft(b, picked);
  const aim = (wood.least + wood.most) / 2;
  const take = (c: number) => {
    picked.push(c);
    ({ adds, removed } = woodLeft(b, picked));
  };
  for (const [low, high] of [[0.01, 0.1], [0, 1]] as const) {
    for (const c of order) {
      if (removed >= aim) return picked;
      if (b.choices[c]!.kind === "thin" && adds[c]! > 0 && adds[c]! >= low && adds[c]! <= high && removed + adds[c]! <= wood.most) take(c);
    }
  }
  if (removed < wood.least) {
    const c = b.choices.findIndex((_, i) => adds[i]! > 0 && removed + adds[i]! >= wood.least && removed + adds[i]! <= wood.most);
    if (c < 0) throw new Error("no way to stay inside the budget");
    take(c);
  }
  return picked;
}

const live = (b: Branches) => b.choices.flatMap((c, i) => (c.kind === "thin" ? [i] : []));

export function randomCuts(tree: Tree, wood: Wood): Cut[] {
  const b = branchesOf(tree, wood.most);
  const luck = randomFor(tree.seed, tree.year, -11);
  const order = live(b);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(luck() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return cutsFor(b, down(b, order, wood));
}

/** The order growers are taught: dead wood, then crossing branches, then those growing inward, then water sprouts. Then the most shaded. */
export function gardenerCuts(tree: Tree, wood: Wood): Cut[] {
  const b = branchesOf(tree, wood.most);
  const at = new Map(live(b).map((c) => [b.choices[c]!.node, c]));
  const { rubbing, inward, upright } = marks(tree);
  const l = look(tree, 32), cover = coverOf(b, tree);
  const sun = new Float64Array(b.choices.length), spots = new Float64Array(b.choices.length);
  for (let s = 0; s < l.spots.length; s++) {
    let sum = 0;
    for (let i = s * l.rays; i < (s + 1) * l.rays; i++) {
      let left = 1;
      for (let k = l.start[i]!; k < l.start[i + 1]!; k++) left *= l.through[k]!;
      sum += left / l.rays;
    }
    for (let c = cover[l.spots[s]!]!; c >= 0; c = b.choices[c]!.inside) {
      sun[c]! += sum;
      spots[c]!++;
    }
  }
  const mean = (c: number) => (spots[c] ? sun[c]! / spots[c]! : 0);
  const shaded = live(b).sort((x, y) => mean(x) - mean(y) || x - y);
  const order = new Set([rubbing, inward, upright].flatMap((ids) => ids.flatMap((id) => at.get(id) ?? [])));
  for (const c of shaded) order.add(c);
  return cutsFor(b, down(b, [...order], wood));
}

export interface Greedy {
  /** What it sees before each cut: the winter tree as it stands, or next summer, grown again after every cut. */
  sees: "winter" | "summer";
  /** The best cut is the one with the most light, or the one with the most light for its share of the wood. */
  by: "light" | "light for wood";
}

/** The best single cut, again and again, until the budget is full. */
export function greedyCuts(tree: Tree, wood: Wood, cuts: number, { sees, by }: Greedy, { rays, blur, floor }: Effort, seeds: readonly number[]): Cut[] {
  const b = branchesOf(tree, wood.most);
  const picked: number[] = [];
  let summers = [shadeFrom(b, tree, rays)];
  for (;;) {
    const { adds, removed } = woodLeft(b, picked);
    if (removed >= wood.least) return cutsFor(b, picked);
    if (sees === "summer") summers = grown(b, picked, seeds, rays);
    const small = smallest(cuts - picked.length, wood.least - removed);
    const { now, each } = ahead(b, summers, picked, blur);
    const best = top(Float64Array.from(adds, (add, c) =>
      add < small || removed + add > wood.most ? -Infinity : (each[c]! - now) / (by === "light" ? 1 : Math.max(add, floor))));
    if (best < 0) throw new Error("There is no way to cut this tree inside the budget.");
    picked.push(best);
  }
}
