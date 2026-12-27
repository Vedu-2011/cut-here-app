import type { Cut, Shape } from "../contract.ts";
import { removedShare } from "../contract.ts";
import { grow } from "../engine/index.ts";
import type { ViewEngine } from "./engine-port.ts";
import { look, makeCut, nextSummer, open } from "./game.ts";
import type { Moment, Score } from "./game.ts";
import { encode } from "./result-code.ts";
import type { Played } from "./result-code.ts";
import { MOST, simpleRules } from "./simple-rules.ts";

/** The ten trees of /test, the same for everybody, least crowded first. Made by tools/pick-test-trees.ts, not picked by hand. */
export const TEN: readonly { seed: number; shape: Shape; years: number; group: "sparse" | "medium" | "dense" }[] = [
  { seed: 344699466, shape: "one-trunk", years: 7, group: "sparse" },
  { seed: 578294134, shape: "one-trunk", years: 8, group: "sparse" },
  { seed: 934386138, shape: "one-trunk", years: 8, group: "sparse" },
  { seed: 624919778, shape: "open-center", years: 8, group: "medium" },
  { seed: 9376394, shape: "open-center", years: 8, group: "medium" },
  { seed: 8351946, shape: "open-center", years: 8, group: "medium" },
  { seed: 552386684, shape: "open-center", years: 8, group: "medium" },
  { seed: 96958468, shape: "neglected", years: 7, group: "dense" },
  { seed: 738761880, shape: "neglected", years: 8, group: "dense" },
  { seed: 183154711, shape: "neglected", years: 8, group: "dense" },
];

/**
 * The first character of every result code. Raise it by one whenever a tree, the leaf size or the growth changes:
 * scores from before and after can't be compared. tests/test-mode.test.ts fails until you do.
 */
export const VERSION = 1;

/** The most a tester may cut from one tree. The simple rules stop at the same line, so the scores can be compared. */
export const LIMIT = MOST;

/** One finished tree. All scores are whole percent, just as the page shows them. */
export interface Finished extends Played { none: number; rules: number }

interface Saved { version: number; done: Finished[]; cuts: Cut[]; seen: boolean }

/** This tab's own storage. Some browsers refuse it: then the round still works, but a reload starts over. */
export interface Store { read(): string | null; write(text: string): void }

const whole = (x: number) => Math.round(x * 100);
const isWhole = (x: unknown, most: number) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= most;

export class TenTrees {
  done: Finished[] = [];
  /** The tree being played, from its first look on: what the page opens with, oldest first. */
  moments: Moment[] = [];
  private readonly engine: ViewEngine;
  private readonly store: Store;

  constructor(engine: ViewEngine, store: Store) {
    this.engine = engine;
    this.store = store;
    const saved = this.read();
    this.done = saved?.done ?? [];
    this.moments = [this.fresh()];
    try {
      for (const cut of saved?.cuts ?? []) this.moments.push(makeCut(engine, this.moments.at(-1)!, cut));
      if (saved?.seen) this.moments.push(nextSummer(engine, this.moments.at(-1)!));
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
  get code() { return encode({ version: VERSION, trees: this.done }); }

  private fresh(): Moment {
    const { seed, shape, years } = TEN[this.number - 1]!;
    return open(this.engine, grow(seed, shape, years));
  }

  /** Keeps what is on the page now, so a reload comes back to it. */
  keep(now: Moment) {
    const cuts = now.tree.pastCuts.map(({ node, kind }) => ({ node, kind }));
    this.write({ version: VERSION, done: this.done, cuts, seen: now.phase === "summer" });
  }

  /** What the simple rules make of the tree being played, one summer later. */
  rules(): Score {
    const { tree, light } = this.moments[0]!;
    const after = this.engine.cut(tree, simpleRules(this.engine, tree, light));
    return look(this.engine, this.engine.grow(after, 1), removedShare(tree, after)).score;
  }

  /** Closes this tree. Gives the next one, or null after the tenth. */
  next(summer: Moment, rules: Score): Moment | null {
    this.done.push({ score: whole(summer.score.lit), cuts: summer.wounds.length, none: whole(summer.uncutScore.lit), rules: whole(rules.lit) });
    if (this.finished) {
      this.keep(summer);
      return null;
    }
    this.write({ version: VERSION, done: this.done, cuts: [], seen: false });
    this.moments = [this.fresh()];
    return this.moments[0]!;
  }

  private write(saved: Saved) {
    this.store.write(JSON.stringify(saved));
  }

  private read(): Saved | null {
    try {
      const s = JSON.parse(this.store.read() ?? "null") as Saved | null;
      const good = s?.version === VERSION && Array.isArray(s.cuts) && Array.isArray(s.done) && s.done.length <= TEN.length
        && s.done.every((d) => [d.score, d.none, d.rules].every((x) => isWhole(x, 100)) && isWhole(d.cuts, 9999));
      return good ? s : null;
    } catch {
      return null;
    }
  }
}
