import type { Cut, Shape } from "../contract.ts";
import { removedShare } from "../contract.ts";
import { grow } from "../engine/index.ts";
import type { ViewEngine } from "./engine-port.ts";
import { look, makeCut, nextSummer, open } from "./game.ts";
import type { Moment, Score } from "./game.ts";
import { encode } from "./result-code.ts";
import type { Played } from "./result-code.ts";
import { MOST, simpleRules } from "./simple-rules.ts";

/** The ten trees of /test, the same for everybody: the easiest first, then least crowded first. Made by tools/pick-test-trees.ts, not picked by hand. */
export const TEN: readonly { seed: number; shape: Shape; years: number; group: "sparse" | "medium" | "dense" }[] = [
  { seed: 577366762, shape: "neglected", years: 7, group: "medium" },
  { seed: 2034726, shape: "open-center", years: 9, group: "sparse" },
  { seed: 440402242, shape: "open-center", years: 9, group: "sparse" },
  { seed: 371936215, shape: "open-center", years: 8, group: "medium" },
  { seed: 180619794, shape: "neglected", years: 8, group: "medium" },
  { seed: 96958468, shape: "neglected", years: 7, group: "medium" },
  { seed: 849399503, shape: "neglected", years: 8, group: "medium" },
  { seed: 182441331, shape: "neglected", years: 8, group: "dense" },
  { seed: 464214268, shape: "neglected", years: 7, group: "dense" },
  { seed: 729005598, shape: "neglected", years: 7, group: "dense" },
];

/**
 * The first character of every result code. Raise it by one whenever a tree, the leaf size or the growth changes:
 * scores from before and after can't be compared. tests/test-mode.test.ts fails until you do.
 * 3: tree 1 is another tree, picked to be the easiest. Trees 2 to 10 are the same as in version 2.
 */
export const VERSION = 3;

/** The most a tester may cut from one tree. The simple rules stop at the same line, so the scores can be compared. */
export const LIMIT = MOST;

/** The two numbers of one tree, as the page shows them: good light in whole percent, and lit spots. */
export interface Pair { score: number; spots: number }
/** One finished tree: the player's numbers, beside the same tree with no cuts and with the simple rules. */
export interface Finished extends Played {
  none: Pair;
  rules: Pair;
  /** The good answer was opened, after the player's own summer. It never changes the numbers. */
  opened: boolean;
  /** Their summer passed the page's own "That helped". */
  helped: boolean;
}

interface Saved { version: number; done: Finished[]; cuts: Cut[]; seen: boolean; opened: boolean; first?: Cut[] }

/** This browser's own storage. Some browsers refuse it: then the round still works, but a reload starts over. */
export interface Store { read(): string | null; write(text: string): void }

const whole = (x: number) => Math.round(x * 100);
const pair = (s: Score): Pair => ({ score: whole(s.lit), spots: s.spots });
const isWhole = (x: unknown, most: number) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= most;

/** Saved cuts, piece and kind only. null when one of them is no cut at all. */
const savedCuts = (list: Cut[]): Cut[] | null =>
  list.every((c) => Number.isInteger(c?.node) && (c.kind === "thin" || c.kind === "head")) ? list.map(({ node, kind }) => ({ node, kind })) : null;

const cutsOf = (m: Moment): Cut[] => m.tree.pastCuts.map(({ node, kind }) => ({ node, kind }));

export class TenTrees {
  done: Finished[] = [];
  /** The tree being played, from its first look on: what the page opens with, oldest first. */
  moments: Moment[] = [];
  /** The good answer for the tree being played was opened. */
  opened = false;
  /** What was cut on tree 1, to show it again at the end. */
  private first: Cut[] = [];
  /** Somebody was here before and did something. */
  readonly returning: boolean;
  private readonly engine: ViewEngine;
  private readonly store: Store;

  constructor(engine: ViewEngine, store: Store) {
    this.engine = engine;
    this.store = store;
    const saved = this.read();
    // Field by field, like the cuts in read(), so nothing else that was in a damaged save is kept or saved again.
    const numbers = ({ score, spots }: Pair): Pair => ({ score, spots });
    this.done = (saved?.done ?? []).map((d) => ({ ...numbers(d), cut: d.cut, cuts: d.cuts, none: numbers(d.none), rules: numbers(d.rules), opened: d.opened === true, helped: d.helped === true }));
    this.first = saved?.first ?? [];
    this.returning = saved !== null && (saved.done.length > 0 || saved.cuts.length > 0 || saved.seen);
    this.opened = saved?.opened === true;
    this.moments = [this.fresh()];
    try {
      for (const cut of saved?.cuts ?? []) this.moments.push(makeCut(engine, this.moments.at(-1)!, cut));
      // Past the limit the page offers no summer, so a save that has one was changed by hand. It opens in winter, where Undo works.
      if (saved?.seen && this.moments.at(-1)!.score.cut <= LIMIT) this.moments.push(nextSummer(engine, this.moments.at(-1)!));
    } catch {
      // Cuts that don't fit this tree: open it uncut.
      this.moments = [this.fresh()];
    }
    // Behind the code stands the last tree, in leaf.
    if (this.finished && this.moments.at(-1)!.phase === "winter") this.moments.push(nextSummer(engine, this.moments.at(-1)!));
  }

  get finished() { return this.done.length === TEN.length; }
  /** 1 to 10. */
  get number() { return Math.min(this.done.length + 1, TEN.length); }
  /** On how many finished trees the cuts helped. */
  get helped() { return this.done.filter((d) => d.helped).length; }
  get code() { return encode({ version: VERSION, trees: this.done, opened: this.done.map((d) => d.opened) }); }

  private fresh(number = this.number): Moment {
    const { seed, shape, years } = TEN[number - 1]!;
    return open(this.engine, grow(seed, shape, years));
  }

  /** Tree 1 once more after the round, with the cuts they made on it, one summer later. */
  firstAgain(): Moment[] {
    const winter = this.fresh(1);
    let cut = winter;
    try {
      for (const c of this.first) cut = makeCut(this.engine, cut, c);
    } catch {
      cut = winter;
    }
    return [...(cut === winter ? [] : [winter]), cut, nextSummer(this.engine, cut)];
  }

  /** Keeps what is on the page now, so a reload comes back to it. */
  keep(now: Moment) {
    this.write({ version: VERSION, done: this.done, cuts: cutsOf(now), seen: now.phase === "summer", opened: this.opened, first: this.first });
  }

  /** What the simple rules make of a tree, one summer later. */
  rules({ tree, light } = this.moments[0]!): Score {
    const after = this.engine.cut(tree, simpleRules(this.engine, tree, light));
    return look(this.engine, this.engine.grow(after, 1), removedShare(tree, after)).score;
  }

  /** Closes this tree. Gives the next one, or null after the tenth. */
  next(summer: Moment, rules: Score): Moment | null {
    this.done.push({ ...pair(summer.score), cut: whole(summer.score.cut), cuts: summer.wounds.length, none: pair(summer.uncutScore), rules: pair(rules), opened: this.opened, helped: summer.story!.helped });
    if (this.done.length === 1) this.first = cutsOf(summer);
    if (this.finished) {
      this.keep(summer);
      return null;
    }
    this.write({ version: VERSION, done: this.done, cuts: [], seen: false, opened: false, first: this.first });
    this.opened = false;
    this.moments = [this.fresh()];
    return this.moments[0]!;
  }

  /** Forgets every tree and opens the first one again. */
  restart() {
    this.done = [];
    this.first = [];
    this.opened = false;
    this.moments = [this.fresh()];
    this.keep(this.moments[0]!);
  }

  private write(saved: Saved) {
    this.store.write(JSON.stringify(saved));
  }

  private read(): Saved | null {
    try {
      const s = JSON.parse(this.store.read() ?? "null") as Saved | null;
      const good = s?.version === VERSION && Array.isArray(s.cuts) && (s.first === undefined || Array.isArray(s.first)) && Array.isArray(s.done) && s.done.length <= TEN.length
        && s.done.every((d) => [d, d.none, d.rules].every((x) => isWhole(x.score, 100) && isWhole(x.spots, 9999)) && isWhole(d.cut, whole(LIMIT)) && isWhole(d.cuts, 9999));
      if (!good) return null;
      // A tree with broken cuts opens uncut, in winter.
      const cuts = savedCuts(s.cuts);
      return { ...s, cuts: cuts ?? [], seen: cuts !== null && s.seen === true, first: savedCuts(s.first ?? []) ?? [] };
    } catch {
      return null;
    }
  }
}
