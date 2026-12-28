import type { Vec3 } from "../contract.ts";
import { isYoungWood, removedShare } from "../contract.ts";
import { branches, firstPiece, mapOf, middle, nameOf, withAllBeyond } from "./branches.ts";
import { GOOD_LIGHT } from "./engine-port.ts";
import type { ViewEngine } from "./engine-port.ts";
import { look, plainCut } from "./game.ts";
import type { Moment } from "./game.ts";
import { TOO_MUCH, count, helped, lightAround, percent, shootsBelow } from "./story.ts";

/**
 * What /test says after each tree: which of the two numbers went up or down and by how much, and one thing to try next.
 * The words never decide anything. "That helped" comes from story.ts, and every hint was played out by the engine first.
 */

export interface Hint {
  text: string;
  /** The branch the hint is about, with a tag. null when it is about no single branch. */
  pin: { at: Vec3; text: string; branch: Set<number> | null } | null;
}

/** Numbers as the table shows them, so the difference adds up for somebody who checks. */
const points = (x: number) => Math.round(x * 100);
const step = (n: number, unit = "") => (n === 0 ? "the same" : `${n > 0 ? "up" : "down"} ${Math.abs(n)}${unit && ` ${unit}${Math.abs(n) === 1 ? "" : "s"}`}`);

/** The result in one or two sentences, beside the same tree with no cuts. Only for a first summer: that is all /test has. */
export function resultWords(summer: Moment): string {
  const { score, uncutScore: none, story, plainSpots } = summer;
  if (!story || story.verdict === "") return "You cut nothing, so both numbers are the same as with no cuts.";
  const light = points(score.lit) - points(none.lit);
  const spots = score.spots - none.spots;
  const clear = score.lit - none.lit >= 0.01;
  const numbers = `Compared with no cuts, good light is ${!clear && light > 0 ? "up less than a point" : step(light, "point")} and lit spots are ${step(spots)}.`;
  // The rule is held against a plain cut, so name its number: nobody can see it anywhere else.
  const plain = `A plain cut this size keeps ${plainSpots}`;
  if (story.helped) return spots < 0 ? `${numbers} ${plain}${plainSpots === score.spots ? " too, so yours counts" : `, yours ${score.spots}, so it counts`}.` : numbers;
  if (!clear) return `${numbers} To count, good light has to go up a point or more.`;
  return plainSpots === null || plainSpots === undefined ? `${numbers} To count, no lit spots may go.` : `${numbers} ${plain}, yours ${score.spots}, so not yet.`;
}

/** A branch has to be this much of the tree to be worth a hint. */
const WORTH = 0.015;
/** How many more cuts the computer plays out before it gives up. Each costs a slow phone about a tenth of a second. */
const TRIES = 5;
/** Smaller than this and it is not a change anybody sees. */
const CLEAR = 0.01;

/** One more cut that would have helped: the ones with the least light on them, and the ones with the most shaded wood under them, go first. */
function* oneMore(engine: ViewEngine, winter: Moment, summer: Moment) {
  const { tree } = winter;
  const { byId } = mapOf(tree);
  const sun = (id: number) => summer.light.get(id) ?? 0;
  const young = tree.nodes.filter((n) => isYoungWood(tree, n));
  const could = branches(tree).filter((b) => byId.get(b.first)!.alive && b.share >= WORTH && winter.score.cut + b.share * (1 - winter.score.cut) <= TOO_MUCH).map(({ first }) => {
    const branch = withAllBeyond(tree, first);
    const mine = [...branch].filter((id) => isYoungWood(tree, byId.get(id)!));
    const wood = [...branch].map((id) => byId.get(id)!.position);
    const under = young.filter((n) => !branch.has(n.id) && sun(n.id) < GOOD_LIGHT && sun(n.id) > GOOD_LIGHT * 0.6
      && wood.some((p) => p[1] > n.position[1] - 0.05 && Math.hypot(p[0] - n.position[0], p[2] - n.position[2]) < 0.35)).length;
    return { first, branch, lit: mine.filter((id) => sun(id) >= GOOD_LIGHT).length / (mine.length || 1), under };
  });
  const byLight = [...could].sort((a, b) => a.lit - b.lit || a.first - b.first);
  const byShade = [...could].sort((a, b) => b.under - a.under || a.first - b.first);
  const row = [...new Set(byLight.flatMap((b, i) => [b, byShade[i]!]))].slice(0, TRIES);
  const better = [];
  for (const b of row) {
    yield;
    const after = engine.cut(tree, [{ node: b.first, kind: "thin" }]);
    const cut = removedShare(winter.winterStart, after);
    const grown = engine.grow(after, 1);
    const seen = look(engine, grown, cut);
    if (seen.score.lit >= summer.score.lit + CLEAR && seen.score.lit >= summer.uncutScore.lit + CLEAR) better.push({ ...b, cut, grown, ...seen });
  }
  // Only a cut that passes the page's own test is worth telling somebody about.
  for (const b of better.sort((a, c) => c.score.lit - a.score.lit)) {
    yield;
    if (helped({
      cut: b.cut, lit: b.score.lit, spots: b.score.spots, aloneLit: summer.uncutScore.lit, aloneSpots: summer.uncutScore.spots,
      plainSpots: plainCut(engine, winter.winterStart, b.cut)?.spots ?? null,
    })) return { found: b, tried: row.length };
  }
  return { found: null, tried: row.length };
}

const again = (n: number) => { const word = count(n); return word[0]!.toUpperCase() + word.slice(1); };

/**
 * `turn` is how far the tree is turned on the screen, so "on the left" is what they see.
 * It stops after every tree it plays out, so a phone can draw in between.
 */
export function* tryNext(engine: ViewEngine, winter: Moment, summer: Moment, turn = 0): Generator<undefined, Hint> {
  const bare = winter.wounds.length === 0;
  const won = summer.story!.helped;
  const instead = won ? null : removeInstead(engine, winter, summer);
  if (instead) return { text: `Try next: Remove instead of Shorten. ${again(instead.shoots)} new shoots grew where you shortened. With the whole branch gone, good light would be ${instead.lit}, not ${percent(summer.score.lit)}.`, pin: null };
  const { found, tried } = yield* oneMore(engine, winter, summer);
  if (found) {
    const { tree } = winter;
    const { byId } = mapOf(tree);
    const around = lightAround({ tree: found.grown, light: found.light, start: tree, alone: summer.tree, aloneLight: summer.light }, byId.get(byId.get(found.first)!.parent!)!.position);
    const shades = around !== null && around.now - around.alone >= 0.02;
    const name = nameOf(tree, found.first, turn).toLowerCase();
    const does = shades ? ", shading the wood around it" : found.lit < 0.5 ? ", mostly in the shade" : "";
    return {
      text: `The ${name} is ${bare ? "" : "still "}there${does}. With it gone${bare ? "" : " too"}, good light would be ${percent(found.score.lit)}, not ${percent(summer.score.lit)}. Try one like it next.`,
      pin: { at: middle(tree, found.first).position, text: "Try one like this", branch: found.branch },
    };
  }
  if (won) {
    const why = tried === 0 ? "Any other branch of some size would go over the 25% limit on this tree."
      : tried === 1 ? "I tried one more cut on this tree, and it didn't help more."
      : `I tried ${count(tried)} more cuts on this tree, and none of them helped more.`;
    return { text: `Try next: the same again. ${why}`, pin: null };
  }
  const less = yield* oneLess(engine, winter, summer, turn);
  if (less) return less;
  const { lost, most, on } = litOn(engine, winter);
  if (lost > 9) {
    const where = on !== null && most < lost ? `, ${most} of them on the ${nameOf(winter.winterStart, on, turn).toLowerCase()}` : "";
    return { text: `Try next: keep the branches that get sun. You cut off ${lost} lit spots${where}. Light view shows the dark ones.`, pin: null };
  }
  return { text: "Try next: open Light view before you cut, and take off a branch with dark colors.", pin: null };
}

/** The same winter with every shortened branch taken off instead. null when nothing grew there, or when that doesn't pass the page's own test. */
function removeInstead(engine: ViewEngine, winter: Moment, summer: Moment): { shoots: number; lit: string } | null {
  const heads = summer.tree.pastCuts.filter((c) => c.year === summer.tree.year - 1 && c.kind === "head");
  const shoots = new Set(heads.flatMap((c) => shootsBelow(summer.tree, c.at).map((n) => n.id))).size;
  if (shoots < 2) return null;
  let after = winter.tree;
  for (const c of heads) {
    const { byId } = mapOf(after);
    const first = byId.has(c.at) ? firstPiece(after, c.at) : null;
    if (first !== null) after = engine.cut(after, [{ node: first, kind: "thin" }]);
  }
  const cut = removedShare(winter.winterStart, after);
  if (after === winter.tree || cut > TOO_MUCH) return null;
  const { lit, spots } = look(engine, engine.grow(after, 1), cut).score;
  if (lit < summer.score.lit + CLEAR) return null;
  const { lit: aloneLit, spots: aloneSpots } = summer.uncutScore;
  return helped({ cut, lit, spots, aloneLit, aloneSpots, plainSpots: plainCut(engine, winter.winterStart, cut)?.spots ?? null }) ? { shoots, lit: percent(lit) } : null;
}

/** The cuts of this winter, in order. */
const cutsOf = ({ tree }: Moment) => tree.pastCuts.filter((c) => c.year === tree.year);

/** The same winter without one of its cuts: the one that would have made it count, with the most lit spots. null when there is none. */
function* oneLess(engine: ViewEngine, winter: Moment, summer: Moment, turn: number): Generator<undefined, Hint | null> {
  const cuts = cutsOf(winter);
  if (cuts.length < 2) return null;
  const { winterStart: start } = winter;
  const { lit: aloneLit, spots: aloneSpots } = summer.uncutScore;
  let best: { node: number; score: Moment["score"] } | null = null;
  for (const { node } of cuts.slice(-TRIES)) {
    yield;
    const others = cuts.filter((c) => c.node !== node);
    // One after the other, as they were made: a later cut can take the place of an earlier one.
    const after = others.reduce((t, c) => (mapOf(t).byId.has(c.node) ? engine.cut(t, [{ node: c.node, kind: c.kind }]) : t), start);
    const cut = removedShare(start, after);
    const { score } = look(engine, engine.grow(after, 1), cut);
    if (best && score.spots <= best.score.spots) continue;
    if (helped({ cut, lit: score.lit, spots: score.spots, aloneLit, aloneSpots, plainSpots: plainCut(engine, start, cut)?.spots ?? null })) best = { node, score };
  }
  if (!best) return null;
  const name = nameOf(start, firstPiece(start, best.node), turn).toLowerCase();
  const { parent } = mapOf(start).byId.get(best.node)!;
  const at = mapOf(summer.tree).byId.get(best.node) ?? mapOf(summer.tree).byId.get(parent!);
  return {
    text: `Try next: one cut less. Without the cut on the ${name}, this would have helped: ${percent(best.score.lit)} in good light and ${best.score.spots} lit spots.`,
    pin: at ? { at: at.position, text: "One cut too many", branch: null } : null,
  };
}

/** Lit spots on the wood that came off this winter, in the light before any cut, and the one cut that took the most of them. */
function litOn(engine: ViewEngine, winter: Moment): { lost: number; most: number; on: number | null } {
  const { tree, winterStart } = winter;
  const left = mapOf(tree).byId;
  const light = engine.light(winterStart);
  const gone = new Set(winterStart.nodes.filter((n) => !left.has(n.id) && isYoungWood(winterStart, n) && (light.get(n.id) ?? 0) >= GOOD_LIGHT).map((n) => n.id));
  let most = 0, on: number | null = null;
  for (const { node } of cutsOf(winter)) {
    const mine = [...withAllBeyond(winterStart, node)].filter((id) => gone.has(id)).length;
    if (mine > most) [most, on] = [mine, firstPiece(winterStart, node)];
  }
  return { lost: gone.size, most, on };
}
