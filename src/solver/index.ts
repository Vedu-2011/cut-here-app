import type { Cut, Tree } from "../contract.ts";
import { cut, regrow } from "../engine/index.ts";
import { LEAF, light } from "../engine/light.ts";
import { marks } from "../engine/marks.ts";
import { GOOD_LIGHT } from "../engine/score.ts";
import { takenOff } from "../engine/season.ts";
import { branchesOf, coverOf, cutsFor } from "./branches.ts";
import type { Branches } from "./branches.ts";
import { search } from "./plan.ts";
import type { Effort, Plan, Wood } from "./plan.ts";
import { reasonFor } from "./words.ts";

/**
 * The solver's door: solve(tree, budget) plans which branches to cut so that the young wood gets the most light next summer.
 * The page should call askSolver in client.ts, which does this in a worker.
 *
 * It only knows the engine: it regrows the tree for every plan it tries. It never sees the harness's light judge.
 */

/**
 * How much to cut: share of the live wood, and how many cuts. Dead branches come off for free and don't count.
 * Wood that already came off this winter counts, so asking again after some cuts plans only what is left.
 */
export interface Budget extends Wood {
  cuts: number;
}

/** The same wood as bench/FROZEN.md. 12 cuts, because the harness's simple rule needs 11 or fewer on 9 of 10 trees. */
export const BUDGET: Budget = { least: 0.23, most: 0.25, cuts: 12 };

export const EFFORTS = {
  /** For a laptop, and what the reports use. */
  full: { summers: 2, rays: 16, stages: 12, wide: 2, ways: 4, rounds: 90, drop: 0.6, blur: 0.1, floor: 0.01, shown: 3 },
  /** For a phone. */
  quick: { summers: 2, rays: 16, stages: 4, wide: 1, ways: 1, rounds: 10, drop: 0.4, blur: 0.1, floor: 0.01, shown: 1 },
} satisfies Record<string, Care>;

/** `shown`: summers the numbers and reasons of the answer are averaged over. */
export interface Care extends Effort {
  shown: number;
}

/** Summers a plan is tried on, and other ones it is described with. So the numbers on the page aren't the lucky ones it was picked by. */
const seeds = (from: number, many: number) => Array.from({ length: many }, (_, i) => from + i);
const TRY = 1000, SHOW = 2000;

/** Next summer, averaged over a few summers with other luck. */
export interface Outlook {
  /** Share of the young wood with at least 30% of full sun, and that as a count, out of all spots. */
  share: number;
  lit: number;
  spots: number;
}

/** What the simulation showed for one cut: next summer with the whole plan, next to the plan without this one cut. */
export interface Effect {
  /** What this cut adds to `share`, and to the count of lit spots. The count often goes down: the branch had lit spots too. */
  share: number;
  lit: number;
  /** Spots on the branches you keep that get enough light because of it. Below 0 when more get dark. */
  opened: number;
  /** Young spots there would be on the branch if it stayed, and how many of them would be too dark. */
  own: number;
  ownDark: number;
}

export interface PlannedCut extends Cut {
  /** Share of the live wood it takes off. 0 for dead branches. */
  wood: number;
  dead: boolean;
  crossing: boolean;
  inward: boolean;
  upright: boolean;
  /** Not there for dead branches: those were not tried one by one. */
  effect?: Effect;
  /** One or two plain sentences, made from the numbers above. */
  reason: string;
}

export interface Answer {
  /** In the order to make them: dead branches, then the cut that helps most first. */
  cuts: PlannedCut[];
  /** Share of the live wood they take off together, of the tree that was passed in. */
  removed: number;
  /** Next summer when nothing is cut, and with this plan. */
  uncut: Outlook;
  planned: Outlook;
  /** Plans it grew a summer for. */
  tries: number;
  /** false when it was told to hurry: a better plan may exist. */
  finished: boolean;
}

export interface Progress {
  /** 0 to 1. */
  done: number;
  tries: number;
  /** Work still to do after "wrap up now", counted in tries. */
  left: number;
  /** The best plan so far, ready to use. Not there for the first few tries. */
  best?: { cuts: Cut[]; removed: number };
}

/**
 * Solves in small steps. Each step gives a Progress. Answer it with `true` to say "wrap up now".
 * Same tree, budget and effort: same answer, as long as nobody hurries it. Hurried before there is any plan, it makes one in a few tries.
 */
export function* solving(tree: Tree, budget: Budget = BUDGET, effort: Care = EFFORTS.full): Generator<Progress, Answer, boolean | undefined> {
  const wood = woodToGo(tree, budget);
  const b = branchesOf(tree, wood.most);
  // Enough is off already. Only dead branches are left to take.
  if (wood.least === 0) return { ...(yield* explain(tree, b, { picked: [], removed: 0, value: 0 }, 0, effort.shown)), tries: 0, finished: true };
  let run = search(tree, wood, budget.cuts, effort, seeds(TRY, effort.summers));
  let plan: Plan | undefined, shown: Progress["best"], tries = 0, before = 0, done = 0, finished = true;
  for (;;) {
    const step = run.next();
    if (step.done) {
      plan = step.value;
      break;
    }
    const { best } = step.value;
    tries = before + step.value.tries;
    done = Math.max(done, 0.9 * step.value.done);
    if (best && best !== plan) shown = { cuts: cutsFor(b, best.picked), removed: best.removed };
    plan = best;
    const hurry = yield { done, tries, left: 0.8 * effort.shown * (2 + budget.cuts), best: shown };
    if (!hurry && finished) continue;
    if (plan) {
      finished = false;
      break;
    }
    if (finished) {
      finished = false;
      before = tries;
      run = search(tree, wood, budget.cuts, { ...effort, ...RUSHED }, seeds(TRY, RUSHED.summers));
    }
  }
  return { ...(yield* explain(tree, b, plan, tries, effort.shown)), tries, finished };
}

/** The shortest way to one whole plan. */
const RUSHED = { summers: 1, stages: 3, wide: 1, ways: 1, rounds: 0 };

/** The budget for the tree as it is now, when part of this winter's wood is already off. */
function woodToGo(tree: Tree, { least, most }: Wood): Wood {
  const off = takenOff(tree);
  if (!off) return { least, most };
  const left = (share: number) => Math.max(0, (share - off) / (1 - off));
  return { least: left(least), most: left(most) };
}

export function solve(tree: Tree, budget: Budget = BUDGET, effort: Care = EFFORTS.full): Answer {
  const steps = solving(tree, budget, effort);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** One summer after these cuts: how much sun each spot gets, and which choice each piece belongs to. */
interface Summer {
  sun: Map<number, number>;
  owner: Map<number, number>;
  outlook: Outlook;
}

function summerAfter(tree: Tree, b: Branches, cuts: readonly Cut[], seed: number): Summer {
  const next = regrow(cut(tree, cuts), { seed, years: 1 });
  const sun = light(next, LEAF, 32);
  const cover = coverOf(b, next);
  let lit = 0;
  for (const s of sun.values()) if (s >= GOOD_LIGHT) lit++;
  return { sun, owner: new Map(next.nodes.map((n, i) => [n.id, cover[i]!])), outlook: { share: sun.size ? lit / sun.size : 0, lit, spots: sun.size } };
}

const mean = (all: readonly Outlook[]): Outlook => {
  const of = (key: keyof Outlook) => all.reduce((sum, o) => sum + o[key], 0) / all.length;
  return { share: of("share"), lit: of("lit"), spots: of("spots") };
};

function* explain(tree: Tree, b: Branches, plan: Plan, tries: number, shown: number): Generator<Progress, Pick<Answer, "cuts" | "removed" | "uncut" | "planned">> {
  const all = cutsFor(b, plan.picked);
  const best = { cuts: all, removed: plan.removed };
  const dead = new Set(b.dead.map((c) => c.node));
  const live = all.filter((c) => !dead.has(c.node));
  const show = seeds(SHOW, shown);
  const cuts: PlannedCut[] = [];
  const planned: Summer[] = [], uncut: Summer[] = [];
  const step = (): Progress => {
    const done = (planned.length + uncut.length + cuts.length * shown) / (shown * (2 + live.length));
    return { done: 0.9 + 0.1 * done, tries, left: 0.8 * shown * (2 + live.length) * (1 - done), best };
  };
  for (const seed of show) {
    yield step();
    planned.push(summerAfter(tree, b, all, seed));
    uncut.push(summerAfter(tree, b, [], seed));
  }
  const { rubbing, inward, upright } = marks(tree);
  for (const c of live) {
    yield step();
    const me = b.choices.findIndex((x) => x.node === c.node && x.kind === c.kind);
    const effect: Effect = { share: 0, lit: 0, opened: 0, own: 0, ownDark: 0 };
    show.forEach((seed, k) => {
      const without = summerAfter(tree, b, all.filter((x) => x !== c), seed);
      const withIt = planned[k]!;
      effect.share += (withIt.outlook.share - without.outlook.share) / shown;
      effect.lit += (withIt.outlook.lit - without.outlook.lit) / shown;
      for (const [id, sun] of without.sun) {
        if (belongs(b, without.owner.get(id)!, me)) {
          effect.own += 1 / shown;
          if (sun < GOOD_LIGHT) effect.ownDark += 1 / shown;
        } else if (id < tree.nextId && withIt.sun.has(id)) {
          // Only wood that is there today. New shoots differ from summer to summer, so they can't be told apart one by one.
          effect.opened += (Number(withIt.sun.get(id)! >= GOOD_LIGHT) - Number(sun >= GOOD_LIGHT)) / shown;
        }
      }
    });
    const thin = c.kind === "thin";
    const facts = {
      ...c, wood: b.choices[me]!.share, dead: false,
      crossing: thin && rubbing.includes(c.node), inward: thin && inward.includes(c.node), upright: thin && upright.includes(c.node), effect,
    };
    cuts.push({ ...facts, reason: reasonFor(facts) });
  }
  cuts.sort((x, y) => y.effect!.share - x.effect!.share || x.node - y.node);
  const free = all.filter((c) => dead.has(c.node)).map((c) => {
    const facts = { ...c, wood: 0, dead: true, crossing: rubbing.includes(c.node), inward: false, upright: false };
    return { ...facts, reason: reasonFor(facts) };
  });
  return { cuts: [...free, ...cuts], removed: plan.removed, uncut: mean(uncut.map((s) => s.outlook)), planned: mean(planned.map((s) => s.outlook)) };
}

/** Whether choice `me` takes off what choice `c` takes off. */
function belongs(b: Branches, c: number, me: number): boolean {
  for (; c >= 0; c = b.choices[c]!.inside) if (c === me) return true;
  return false;
}
