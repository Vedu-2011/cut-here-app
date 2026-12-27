import type { Cut, Tree } from "../contract.ts";
import { cut, regrow } from "../engine/index.ts";
import { randomFor } from "../engine/math.ts";
import { branchesOf, coverOf, cutsFor, woodLeft } from "./branches.ts";
import type { Branches } from "./branches.ts";
import { guess, lightNow, shadeOf } from "./guess.ts";
import type { Shade } from "./guess.ts";
import { look } from "./look.ts";

export interface Wood {
  least: number;
  most: number;
}

export interface Effort {
  /** Next summers to try each plan on, each with its own luck. */
  summers: number;
  /** Rays per spot of light. */
  rays: number;
  /** Rounds of taking some cuts back and planning them again. */
  rounds: number;
  /** Plans kept side by side while filling up the budget, ways to go on from each, and steps to fill it in. */
  wide: number;
  ways: number;
  stages: number;
  /** The largest share of the cuts that goes back in one round. */
  drop: number;
  /** A cut smaller than this share of the wood still pays for this much. */
  floor: number;
  /** Most cuts in a plan, dead branches not counted. */
  cuts: number;
  blur: number;
}

export interface Plan {
  picked: number[];
  removed: number;
  /** Share of young wood with enough light next summer, really regrown, with a soft line at 30%. */
  value: number;
  /** The tree those summers grew, a few times over. */
  summers: Shade[];
}

export interface Step {
  tries: number;
  best: Plan;
}

const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);

export function grown(b: Branches, picked: readonly number[], seeds: readonly number[], rays: number): Shade[] {
  const after = cut(b.tree, cutsFor(b, picked));
  return seeds.map((seed) => {
    const l = look(regrow(after, { seed, years: 1 }), rays);
    return shadeOf(l, coverOf(b, l));
  });
}

/** One pass over what every extra cut would do, averaged over the summers. */
export function ahead(b: Branches, summers: readonly Shade[], picked: readonly number[], blur: number): { now: number; each: Float64Array } {
  const each = new Float64Array(b.choices.length);
  let now = 0;
  for (const s of summers) {
    const g = guess(s, b.choices, picked, blur);
    now += g.lit / g.spots / summers.length;
    for (let c = 0; c < each.length; c++) if (g.spotsWith[c]! > 0) each[c]! += g.litWith[c]! / g.spotsWith[c]! / summers.length;
  }
  return { now, each };
}

export function valueOf(summers: readonly Shade[], blur: number): number {
  return sum(summers.map((s) => {
    const g = lightNow(s, blur);
    return g.lit / g.spots;
  })) / summers.length;
}

interface Draft {
  picked: number[];
  removed: number;
}

/** Place of the largest number, or -1 when all are -Infinity. */
function top(a: Float64Array): number {
  let best = -1;
  for (let i = 0; i < a.length; i++) if (a[i]! > (best < 0 ? -Infinity : a[best]!)) best = i;
  return best;
}

/**
 * Adds cuts until `level` of the wood is gone, each time the one that brings the most light for its wood. The first one is the
 * best but `skip`, so the same start leads to different bundles.
 */
function extend(b: Branches, summers: readonly Shade[], from: readonly number[], level: number, wood: Wood, e: Effort, skip: number, banned?: ReadonlySet<number>): Draft {
  const picked = [...from];
  for (;;) {
    const { adds, removed } = woodLeft(b, picked);
    if (removed >= level) return { picked, removed };
    // With few cuts left to make, small ones can't fill the budget any more.
    const left = Math.max(1, e.cuts - picked.length), need = wood.least - removed;
    const small = left === 1 ? need : Math.max(0.004, (0.4 * need) / left);
    const { now, each } = ahead(b, summers, picked, e.blur);
    const worth = Float64Array.from(adds, (add, c) =>
      add < small || removed + add > wood.most || banned?.has(c) ? -Infinity : (each[c]! - now) / Math.max(add, e.floor));
    let best = top(worth);
    if (picked.length === from.length) {
      for (let i = 0; i < skip && best >= 0; i++) {
        worth[best] = -Infinity;
        best = top(worth);
      }
    }
    if (best < 0) return { picked, removed };
    picked.push(best);
  }
}

/**
 * Looks ahead in stages. Each stage takes a few more cuts off every plan in hand, in several ways, grows a summer for each to
 * see what the tree really does, and keeps the best few. Then it goes back: it returns some cuts of the best plan and plans
 * those again.
 */
export function* search(tree: Tree, wood: Wood, e: Effort, seeds: readonly number[]): Generator<Step, Plan> {
  const b = branchesOf(tree, wood.most);
  const luck = randomFor(tree.seed, tree.year, -7);
  let tries = 0;
  const seen = new Map<string, Plan>();
  const make = (d: Draft): Plan => {
    const key = cutsFor(b, d.picked).map((c) => c.kind + c.node).join();
    const old = seen.get(key);
    if (old) return old;
    const summers = grown(b, d.picked, seeds, e.rays);
    const p = { picked: d.picked, removed: d.removed, value: valueOf(summers, e.blur), summers };
    tries++;
    seen.set(key, p);
    return p;
  };
  const better = (x: Plan, y: Plan) => y.value - x.value || (x.picked.join() < y.picked.join() ? -1 : 1);
  const full = (p: Plan) => p.removed >= wood.least;
  let best: Plan | undefined;
  /** From one plan to full ones, `wide` plans side by side. */
  const run = function* (from: Plan, wide: number, ways: number, stages: number, banned?: ReadonlySet<number>): Generator<Step, Plan | undefined> {
    let plans = [from];
    let first: Plan | undefined;
    for (let s = 1; s <= stages; s++) {
      const level = from.removed + ((wood.least - from.removed) * s) / stages;
      const next = new Set<Plan>();
      for (const p of plans) {
        for (let w = 0; w < ways; w++) {
          const q = make(extend(b, p.summers, p.picked, level, wood, e, w, banned));
          next.add(q);
          if (full(q) && (!best || q.value > best.value)) best = q;
          if (full(q) && (!first || q.value > first.value)) first = q;
          if (best) yield { tries, best };
        }
      }
      plans = [...next].sort(better).slice(0, wide);
    }
    return first;
  };
  const start = make({ picked: [], removed: woodLeft(b, []).removed });
  let now = yield* run(start, e.wide, e.ways, e.stages);
  if (!now) throw new Error("no way to stay inside the budget");
  for (let round = 0; round < e.rounds; round++) {
    const drop = new Set<number>();
    const n: number = now.picked.length;
    const many = Math.min(n, 1 + Math.floor(luck() * e.drop * n));
    while (drop.size < many) drop.add(now.picked[Math.floor(luck() * n)]!);
    const keep = now.picked.filter((c) => !drop.has(c));
    const partial = make({ picked: keep, removed: woodLeft(b, keep).removed });
    const p: Plan | undefined = yield* run(partial, 1, 2, many > 3 ? 2 : 1, many === 1 ? drop : undefined);
    if (p && p.value > now.value) now = p;
  }
  return best!;
}

export function cutsOf(tree: Tree, wood: Wood, p: Plan): Cut[] {
  return cutsFor(branchesOf(tree, wood.most), p.picked);
}
