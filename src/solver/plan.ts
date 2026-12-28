import type { Tree } from "../contract.ts";
import { cut, regrow } from "../engine/index.ts";
import { randomFor } from "../engine/math.ts";
import { branchesOf, coverOf, cutsFor, SMALLEST, woodLeft } from "./branches.ts";
import type { Branches } from "./branches.ts";
import { guess, lightNow, shadeOf } from "./guess.ts";
import type { Shade } from "./guess.ts";
import { look } from "./look.ts";

/** Share of the live wood to take off: at least, and at most. */
export interface Wood {
  least: number;
  most: number;
}

/** How hard to look. All of it is counted in tries, never in seconds, so a slow computer finds the same plan as a fast one. */
export interface Effort {
  /** Summers each plan is grown for, each with its own luck. */
  summers: number;
  /** Rays per spot of light. */
  rays: number;
  /** Steps the budget is filled in, plans kept side by side, and ways to go on from each. */
  stages: number;
  wide: number;
  ways: number;
  /** Rounds of giving some cuts back and planning them again, and the largest share of the cuts that goes back. */
  rounds: number;
  drop: number;
  /** A spot counts for part when it is this close to the line of 30% sun. */
  blur: number;
  /** A cut that takes less than this share of the wood still pays for this much. */
  floor: number;
}

export interface Plan {
  /** Places in Branches.choices, in the order they were thought of. */
  picked: number[];
  removed: number;
  /** Share of the young wood with enough light next summer. A summer is really grown for it. */
  value: number;
  /** Those summers, if they are still at hand. */
  summers?: Shade[];
}

export interface Step {
  /** 0 to 1. */
  done: number;
  /** Plans grown for a summer so far. */
  tries: number;
  best?: Plan;
}

/** What the choices can change about the light on this tree. */
export function shadeFrom(b: Branches, tree: Tree, rays: number): Shade {
  const cover = coverOf(b, tree);
  return shadeOf(look(tree, rays, Uint8Array.from(cover, (c) => (c < 0 ? 1 : 0))), cover);
}

/** Make the cuts and grow next summer, once for each seed. */
export function grown(b: Branches, picked: readonly number[], seeds: readonly number[], rays: number): Shade[] {
  const after = cut(b.tree, cutsFor(b, picked));
  return seeds.map((seed) => shadeFrom(b, regrow(after, { seed, years: 1 }), rays));
}

/** One pass over what every extra cut would do, averaged over the summers. */
export function ahead(b: Branches, summers: readonly Shade[], picked: readonly number[], blur: number): { now: number; each: Float64Array } {
  const each = new Float64Array(b.choices.length);
  let now = 0;
  for (const s of summers) {
    const g = guess(s, b.choices, picked, blur);
    if (g.spots) now += g.lit / g.spots / summers.length;
    for (let c = 0; c < each.length; c++) if (g.spotsWith[c]! > 0) each[c]! += g.litWith[c]! / g.spotsWith[c]! / summers.length;
  }
  return { now, each };
}

export function valueOf(summers: readonly Shade[], blur: number): number {
  let sum = 0;
  for (const s of summers) {
    const { lit, spots } = lightNow(s, blur);
    if (spots) sum += lit / spots;
  }
  return sum / summers.length;
}

/** Place of the largest number, or -1 when all are -Infinity. */
export function top(a: Float64Array): number {
  let best = -1, most = -Infinity;
  for (let i = 0; i < a.length; i++) if (a[i]! > most) [best, most] = [i, a[i]!];
  return best;
}

/**
 * The smallest cut that still makes sense with `left` cuts to go. When few are left, small ones can't fill the budget any more.
 * A little under SMALLEST, because another cut may have taken some of the branch already.
 */
export function smallest(left: number, need: number): number {
  return left <= 1 ? need : Math.max(SMALLEST - 0.001, (0.4 * need) / left);
}

/**
 * Adds cuts until `level` of the wood is gone, each time the one that brings the most light for its wood. The first one is the
 * best but `skip`, so the same start leads to different bundles.
 */
function extend(b: Branches, summers: readonly Shade[], from: readonly number[], level: number, wood: Wood, cuts: number, e: Effort, skip: number, banned?: ReadonlySet<number>): { picked: number[]; removed: number } {
  const picked = [...from];
  for (;;) {
    const { adds, removed } = woodLeft(b, picked);
    if (removed >= level || picked.length >= cuts) return { picked, removed };
    const small = smallest(cuts - picked.length, wood.least - removed);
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
 * Looks several cuts and a summer ahead. It fills the budget in stages. In each stage it adds a few cuts to every plan in hand,
 * in several ways, grows a summer for each to see what the tree really does, and keeps the best plans. Then it goes back:
 * it returns some cuts of its best plan, grows that tree, and plans those cuts again.
 *
 * Gives a Step after every plan it grows. Stop asking at any time: the last step holds the best plan so far.
 */
export function* search(tree: Tree, wood: Wood, cuts: number, e: Effort, seeds: readonly number[]): Generator<Step, Plan> {
  const b = branchesOf(tree, wood.most);
  // -7: a draw no bud and no fruit uses.
  const luck = randomFor(tree.seed, tree.year, -7);
  const values = new Map<string, number>();
  const total = e.stages * e.ways * (1 + e.rounds / 4);
  let tries = 0, work = 0;
  let best: Plan | undefined;

  const make = (d: { picked: number[]; removed: number }): Plan => {
    const key = cutsFor(b, d.picked).map((c) => c.kind + c.node).join();
    const known = values.get(key);
    if (known !== undefined) return { ...d, value: known };
    const summers = grown(b, d.picked, seeds, e.rays);
    const value = valueOf(summers, e.blur);
    tries++;
    values.set(key, value);
    return { ...d, value, summers };
  };
  const step = (): Step => ({ done: Math.min(1, work / total), tries, best });
  const words = (p: Plan) => p.picked.join();
  const better = (x: Plan, y: Plan) => y.value - x.value || (words(x) < words(y) ? -1 : 1);

  /** From one plan to full ones, `wide` plans side by side. */
  const run = function* (from: Plan, wide: number, ways: number, stages: number, part: number, banned?: ReadonlySet<number>): Generator<Step, Plan | undefined> {
    let plans = [from];
    let first: Plan | undefined;
    for (let s = 1; s <= stages; s++) {
      const level = from.removed + ((wood.least - from.removed) * s) / stages;
      const next = new Map<string, Plan>();
      for (const p of plans) {
        p.summers ??= grown(b, p.picked, seeds, e.rays);
        for (let w = 0; w < ways; w++) {
          const q = make(extend(b, p.summers, p.picked, level, wood, cuts, e, w, banned));
          if (!next.has(words(q))) next.set(words(q), q);
          if (q.removed >= wood.least) {
            if (!best || q.value > best.value) best = q;
            if (!first || q.value > first.value) first = q;
          }
          work += part / (stages * ways * plans.length);
          yield step();
        }
      }
      plans = [...next.values()].sort(better).slice(0, wide);
    }
    return first;
  };

  const start = make({ picked: [], removed: woodLeft(b, []).removed });
  yield step();
  const big = total / (1 + e.rounds / 4), small = big / 4;
  let now = yield* run(start, e.wide, e.ways, e.stages, big);
  if (!now) {
    // Few choices, or few cuts allowed: every plan got stuck outside the band. One big cut each time always finds a way in, or there is none.
    now = yield* run(start, 1, 12, 1, 0);
    if (!now) throw new Error("There is no way to cut this tree inside the budget.");
  }
  for (let round = 0; round < e.rounds; round++) {
    const n: number = now.picked.length;
    const many = Math.min(n, 1 + Math.floor(luck() * e.drop * n));
    const back = new Set<number>();
    while (back.size < many) back.add(now.picked[Math.floor(luck() * n)]!);
    const keep: number[] = now.picked.filter((c) => !back.has(c));
    const partial = make({ picked: keep, removed: woodLeft(b, keep).removed });
    // A cut given back alone may not come straight back.
    const p: Plan | undefined = yield* run(partial, 1, 2, many > 3 ? 2 : 1, small, many === 1 ? back : undefined);
    if (p && p.value > now.value) now = p;
  }
  return best!;
}
