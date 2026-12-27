import type { PastCut, Tree, TreeNode, Vec3 } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { GOOD_LIGHT } from "./engine-port.ts";
import { firstPiece, mapOf } from "./branches.ts";

/** Turns what the engine did into one or two plain sentences and a few labels. Every "so" is measured, never assumed. */

export interface Label {
  at: Vec3;
  text: string;
  kind: "shoots" | "shade" | "light" | "plain";
}

export interface Story {
  text: string;
  labels: Label[];
}

interface Facts {
  /** Next summer's tree, with this winter's cuts. */
  tree: Tree;
  light: Map<number, number>;
  lit: number;
  fruit: number;
  /** Share cut off this winter. */
  cut: number;
  /** The tree before this winter's cuts. */
  start: Tree;
  /** Next summer's tree if nothing had been cut this winter. */
  alone: Tree;
  aloneLight: Map<number, number>;
  aloneLit: number;
  aloneFruit: number;
  /** true from the second winter on. Then "with no cuts" has to say which winter. */
  later: boolean;
}

/** How far around a cut counts as "around it", in meters. */
const NEAR = 0.6;
/** Smaller changes in light than this are called "about the same". */
const CLEAR = 0.02;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export const count = (n: number) => WORDS[n] ?? String(n);
export const percent = (x: number) => `${Math.round(x * 100)}%`;
/** For amounts of wood: a small cut is never called 0%. */
export const amount = (x: number) => (x > 0 && x < 0.01 ? "under 1%" : percent(x));
const shoots = (n: number) => `${count(n)} new shoot${n === 1 ? "" : "s"}`;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Whether 0.297 is "30%" matters when 30% is the line: a share just under it says so. */
export const sunShare = (x: number) => (x < GOOD_LIGHT && percent(x) === percent(GOOD_LIGHT) ? `just under ${percent(GOOD_LIGHT)}` : percent(x));

/** First pieces of everything that grew out of older wood this summer, tips that carried on included. */
function newGrowth(tree: Tree): TreeNode[] {
  const { byId } = mapOf(tree);
  return tree.nodes.filter((n) => n.yearMade === tree.year && n.parent !== null && byId.get(n.parent)!.yearMade < tree.year);
}

/** New shoots that came out of the last few pieces below a shortened end. Stops where that branch begins. */
export function shootsBelow(tree: Tree, at: number, pieces = 9): TreeNode[] {
  const { byId } = mapOf(tree);
  const below = new Set<number>();
  for (let n = byId.get(at); n && below.size < pieces; n = n.axis === "side" || n.parent === null ? undefined : byId.get(n.parent)) below.add(n.id);
  return newGrowth(tree).filter((n) => below.has(n.parent!));
}

/** Average light on the same young pieces around a spot: with the cuts, and without them. */
export function lightAround(f: Facts, spot: Vec3): { now: number; alone: number } | null {
  const old = mapOf(f.alone).byId;
  const starting = mapOf(f.start).byId;
  let now = 0;
  let alone = 0;
  let n = 0;
  for (const p of f.tree.nodes) {
    // Ids given out this summer can mean different pieces in the two trees, so only wood from before counts.
    if (!starting.has(p.id) || !isYoungWood(f.tree, p) || distance(p.position, spot) > NEAR) continue;
    const twin = old.get(p.id);
    if (!twin?.alive) continue;
    now += f.light.get(p.id) ?? 0;
    alone += f.aloneLight.get(p.id) ?? 0;
    n++;
  }
  return n < 3 ? null : { now: now / n, alone: alone / n };
}

/** The spot with the most shaded young wood close together. */
function shadiest(f: Facts): Vec3 | null {
  const dark = f.tree.nodes.filter((n) => isYoungWood(f.tree, n) && (f.light.get(n.id) ?? 1) < GOOD_LIGHT);
  let best: Vec3 | null = null;
  let most = 5;
  // Every third one is plenty to find the crowd.
  for (let i = 0; i < dark.length; i += 3) {
    const around = dark.filter((d) => distance(d.position, dark[i]!.position) < 0.3).length;
    if (around > most) {
      most = around;
      best = dark[i]!.position;
    }
  }
  return best;
}

export const capital = (text: string) => text.replace(/^./, (a) => a.toUpperCase());

/** What one cut did to the branch and to the light on the wood around it. Says nothing about light it couldn't measure. */
function oneCut(f: Facts, c: PastCut): string {
  const at = mapOf(f.tree).byId.get(c.at);
  if (!at) return "What was left of that branch had died, and it fell off.";
  const around = lightAround(f, at.position);
  const change = around ? around.now - around.alone : 0;
  // Beside the tree left alone, not beside last summer: wood can get darker with a cut and darker still without one.
  const numbers = around ? `gets ${sunShare(around.now)} of full sun, instead of ${sunShare(around.alone)} with no cuts` : "";
  const same = around ? " The light around it is about the same as with no cuts." : "";
  if (c.kind === "head") {
    const what = firstPiece(f.tree, c.at) === null ? "the trunk" : "this branch";
    const grew = shootsBelow(f.tree, c.at).length;
    const start = grew > 0 ? `You shortened ${what}, so ${shoots(grew)} grew just below the cut` : `You shortened ${what}, and nothing new grew below the cut`;
    if (change <= -CLEAR) return grew > 0 ? `${start} and shaded the wood around ${grew === 1 ? "it" : "them"}. That wood ${numbers}.` : `${start}. The wood around it ${numbers}.`;
    if (change >= CLEAR) return `${start}. Even so, the wood around it ${numbers}.`;
    return `${start}.${same}`;
  }
  if (change >= CLEAR) return `You took the whole branch off, which lets light in. The wood around that spot ${numbers}.`;
  if (change <= -CLEAR) return `You took the whole branch off, but new growth filled the gap. The wood around that spot ${numbers}.`;
  return `You took the whole branch off.${same}`;
}

/** Fruit beside the same tree with no cuts last winter. */
function fruitWords(f: Facts): string {
  const change = f.fruit - f.aloneFruit;
  const than = f.later ? "with no cuts last winter" : "with no cuts";
  if (change === 0) return `it grew as much fruit as ${than}`;
  return `it grew ${Math.abs(change)} ${change > 0 ? "more" : "fewer"} fruit than ${than}`;
}

export function tellStory(f: Facts): Story {
  const { byId } = mapOf(f.tree);
  const cuts = f.tree.pastCuts.filter((c) => c.year === f.tree.year - 1);
  const labels: Label[] = [];
  const onTree = cuts.flatMap((c) => {
    const at = byId.get(c.at);
    return at ? [{ c, at, grew: c.kind === "head" ? shootsBelow(f.tree, c.at).length : 0 }] : [];
  });
  for (const x of onTree.sort((a, b) => b.grew - a.grew).slice(0, 2)) {
    if (x.grew > 0) labels.push({ at: x.at.position, text: capital(shoots(x.grew)), kind: "shoots" });
    else if (x.c.kind === "thin") {
      const around = lightAround(f, x.at.position);
      // Yellow means "enough for fruit", so a spot that is still too dark gets a plain tag.
      if (around && around.now - around.alone >= CLEAR) labels.push({ at: x.at.position, text: `Light here: ${percent(around.now)}, not ${percent(around.alone)}`, kind: around.now >= GOOD_LIGHT ? "light" : "plain" });
    }
  }
  const dark = shadiest(f);
  if (dark) labels.push({ at: dark, text: "Too shady for fruit", kind: "shade" });

  if (cuts.length === 0) {
    // A tip that only carried on is not a new shoot.
    const grew = newGrowth(f.tree).filter((n) => n.axis === "side").length;
    const text = f.lit < 0.995
      ? `You left it alone. It put out ${shoots(grew)}, and ${percent(1 - f.lit)} of its fruit wood is too shady for good fruit.`
      : `You left it alone. It put out ${shoots(grew)}, and light reaches all of its fruit wood.`;
    return { text, labels };
  }
  const lot = f.cut > 0.25 ? "That was a lot to cut in one winter. " : "";
  if (cuts.length === 1) return { text: `${lot}${oneCut(f, cuts[0]!)} ${capital(fruitWords(f))}.`, labels };

  const [lit, litAlone] = [percent(f.lit), percent(f.aloneLit)];
  const joined = (f.lit - f.aloneLit) * (f.fruit - f.aloneFruit) < 0 && lit !== litAlone ? "but" : "and";
  const reach = lit === litAlone ? `good light reaches ${lit} of its fruit wood, the same as with no cuts` : `good light reaches ${lit} of its fruit wood instead of ${litAlone}`;
  // One shoot can sit below two cuts on the same branch, so count each shoot once.
  const heads = onTree.filter((x) => x.c.kind === "head");
  const grew = new Set(heads.flatMap((x) => shootsBelow(f.tree, x.c.at).map((n) => n.id))).size;
  const more = grew > 0 ? ` ${capital(shoots(grew))} grew just below where you shortened.` : "";
  return { text: `${lot}After your ${count(cuts.length)} cuts, ${reach}, ${joined} ${fruitWords(f)}.${more}`, labels };
}
