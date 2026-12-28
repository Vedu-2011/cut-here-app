import type { Cut, Tree, Vec3 } from "../contract.ts";
import { isYoungWood, removedShare } from "../contract.ts";
import { GOOD_LIGHT } from "./engine-port.ts";
import type { ViewEngine } from "./engine-port.ts";
import { mapOf, withAllBeyond } from "./branches.ts";
import { simpleRules } from "./simple-rules.ts";
import { tellStory } from "./story.ts";
import type { Story } from "./story.ts";

/** Where wood was cut. `toward` = the way the lost branch pointed, or null when the end of a branch was cut. */
export interface Wound { at: number; toward: Vec3 | null; radius: number }
/** A piece that was cut off this winter and is lying under the tree. `tree` is the tree it was cut from. */
export interface Fallen { tree: Tree; first: number }

/** What the page is showing. Never changed in place, so undo is just going back to the one before. */
export interface Moment {
  phase: "winter" | "summer";
  tree: Tree;
  /** The same tree, never cut. */
  uncut: Tree;
  /** The tree at the start of this winter, before any of this winter's cuts. */
  winterStart: Tree;
  /** Light on this tree right now, with its leaves out. */
  light: Map<number, number>;
  fruit: number[];
  /** Light and fruit are last summer's until the next summer is grown. Only `cut` moves in winter. */
  score: Score;
  uncutScore: Score;
  wounds: Wound[];
  fallen: Fallen[];
  /** How many summers have been grown since this tree was opened. */
  summers: number;
  /** Only in summer. */
  story: Story | null;
  /** Only in summer: lit spots after a plain cut of the same size. null when no live wood was cut. */
  plainSpots?: number | null;
}

/** After this many summers the page offers a new tree. Old trees get so big that a phone would have to wait. */
export const MOST_SUMMERS = 5;

export interface Score {
  /** Share of 1 to 3 year old wood that gets good light, 0 to 1. */
  lit: number;
  /** How many pieces of that wood get good light. Cutting can raise the share and still lower this. */
  spots: number;
  fruit: number;
  /** Share of the tree cut off this winter, 0 to 1. */
  cut: number;
}

export function look(engine: ViewEngine, tree: Tree, cut: number) {
  const light = engine.light(tree);
  const fruit = engine.fruit(tree, light);
  const young = tree.nodes.filter((n) => isYoungWood(tree, n));
  const spots = young.filter((n) => (light.get(n.id) ?? 0) >= GOOD_LIGHT).length;
  return { light, fruit, score: { lit: spots / (young.length || 1), spots, fruit: fruit.length, cut } };
}

export const start = (engine: ViewEngine, seed: number): Moment => open(engine, engine.makeTree(seed));

/** A tree in winter, before anybody cut it. */
export function open(engine: ViewEngine, tree: Tree): Moment {
  const seen = look(engine, tree, 0);
  return { phase: "winter", tree, uncut: tree, winterStart: tree, ...seen, uncutScore: seen.score, wounds: [], fallen: [], summers: 0, story: null };
}

/** The tree as this winter began, before any of the visitor's cuts. */
export function startOfWinter({ now, past }: { now: Moment; past: readonly Moment[] }): Moment {
  const winter = now.phase === "winter" ? now : past.at(-1)!;
  return [...past, now].findLast((m) => m.phase === "winter" && m.tree === winter.winterStart)!;
}

/** What one cut takes off. */
export function lostTo(m: Moment, { node, kind }: Cut): Set<number> {
  const lost = withAllBeyond(m.tree, node);
  if (kind === "head") lost.delete(node);
  return lost;
}

export const makeCut = (engine: ViewEngine, m: Moment, cut: Cut): Moment => makeCuts(engine, m, [cut]);

/** Several cuts at once, all chosen on the tree as it stands. The light is worked out once, so twelve cuts cost a phone no more than one. */
export function makeCuts(engine: ViewEngine, m: Moment, cuts: readonly Cut[]): Moment {
  const tree = engine.cut(m.tree, cuts);
  const { byId, kids } = mapOf(m.tree);
  const wounds: Wound[] = [], fallen: Fallen[] = [];
  for (const { node, kind } of cuts) {
    const n = byId.get(node)!;
    wounds.push(kind === "thin" ? { at: n.parent!, toward: n.direction, radius: n.radius } : { at: n.id, toward: null, radius: n.radius });
    for (const lost of kind === "thin" ? [n] : (kids.get(n.id) ?? [])) fallen.push({ tree: m.tree, first: lost.id });
  }
  return {
    ...m, tree, light: engine.light(tree), fruit: [], score: { ...m.score, cut: removedShare(m.winterStart, tree) }, story: null,
    wounds: [...m.wounds, ...wounds], fallen: [...m.fallen, ...fallen],
  };
}

/**
 * The plain cut a person's cut is held against: about the same amount of wood, picked by the simple rules, one summer on.
 * null when no live wood was cut, or when the cut was too small for the rules to match.
 */
export function plainCut(engine: ViewEngine, before: Tree, cut: number): Score | null {
  if (cut <= 0) return null;
  const tree = engine.cut(before, simpleRules(engine, before, engine.light(before), cut));
  const took = removedShare(before, tree);
  return took > 0 ? look(engine, engine.grow(tree, 1), took).score : null;
}

export function nextSummer(engine: ViewEngine, m: Moment): Moment {
  const tree = engine.grow(m.tree, 1);
  const uncut = m.tree === m.uncut ? tree : engine.grow(m.uncut, 1);
  const seen = look(engine, tree, m.score.cut);
  const uncutSeen = uncut === tree ? seen : look(engine, uncut, 0);
  // "If you had left it alone this winter" is the fair comparison for one winter's cuts.
  const alone = m.tree === m.winterStart ? tree : m.winterStart === m.uncut ? uncut : engine.grow(m.winterStart, 1);
  const aloneSeen = alone === tree ? seen : alone === uncut ? uncutSeen : look(engine, alone, 0);
  const plainSpots = plainCut(engine, m.winterStart, m.score.cut)?.spots ?? null;
  const story = tellStory({
    tree, light: seen.light, lit: seen.score.lit, spots: seen.score.spots, cut: m.score.cut, start: m.winterStart, later: m.summers > 0,
    alone, aloneLight: aloneSeen.light, aloneLit: aloneSeen.score.lit, aloneSpots: aloneSeen.score.spots,
    plainSpots,
  });
  return { phase: "summer", tree, uncut, winterStart: tree, ...seen, uncutScore: uncutSeen.score, wounds: m.wounds, fallen: [], summers: m.summers + 1, story, plainSpots };
}

/** The leaves drop and the next winter's cutting starts. Same wood. */
export function backToWinter(m: Moment): Moment {
  return { ...m, phase: "winter", winterStart: m.tree, score: { ...m.score, cut: 0 }, story: null, plainSpots: null };
}
