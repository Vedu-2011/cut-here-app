import type { PastCut, Tree, TreeNode, Vec3 } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { GOOD_LIGHT } from "./engine-port.ts";
import { mapOf } from "./branches.ts";

/** Turns what the engine did into one or two plain sentences and a few labels. Every "so" is measured, never assumed. */

export interface Label {
  at: Vec3;
  text: string;
  kind: "shoots" | "shade" | "light";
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
  /** Share cut off this winter. */
  cut: number;
  /** The tree before this winter's cuts. */
  start: Tree;
  /** Next summer's tree if nothing had been cut this winter. */
  alone: Tree;
  aloneLight: Map<number, number>;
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

/** First pieces of the shoots that started this summer. Tips that only carried on don't count as new shoots. */
function newSideShoots(tree: Tree): TreeNode[] {
  const { byId } = mapOf(tree);
  return tree.nodes.filter((n) => n.yearMade === tree.year && n.parent !== null && byId.get(n.parent)!.yearMade < tree.year);
}

/** New shoots that came out of the last few pieces below a shortened end. */
export function shootsBelow(tree: Tree, at: number, pieces = 9): TreeNode[] {
  const { byId } = mapOf(tree);
  const below = new Set<number>();
  for (let n = byId.get(at); n && below.size < pieces; n = n.parent === null ? undefined : byId.get(n.parent)) below.add(n.id);
  return newSideShoots(tree).filter((n) => below.has(n.parent!));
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

function oneCut(f: Facts, c: PastCut, at: TreeNode): string {
  const around = lightAround(f, at.position);
  const change = around ? around.now - around.alone : 0;
  const numbers = around ? `${percent(around.alone)} to ${percent(around.now)} of full sun` : "";
  if (c.kind === "head") {
    const grew = shootsBelow(f.tree, c.at).length;
    const start = grew > 0 ? `You shortened this branch, so ${shoots(grew)} grew just below the cut` : "You shortened this branch, and nothing new grew below the cut";
    if (change <= -CLEAR) return `${start} and shaded the wood around ${grew === 1 ? "it" : "them"}, from ${numbers}.`;
    if (change >= CLEAR) return `${start}. The wood around it still got more light, from ${numbers}.`;
    return `${start}. The light around it stayed about the same.`;
  }
  if (change >= CLEAR) return `You took the whole branch off, so more light got in. The wood around that spot went from ${numbers}.`;
  if (change <= -CLEAR) return `You took the whole branch off, but new growth filled the gap. The wood around that spot went from ${numbers}.`;
  return "You took the whole branch off. The light around that spot stayed about the same.";
}

export function tellStory(f: Facts): Story {
  const { byId } = mapOf(f.tree);
  const cuts = f.tree.pastCuts
    .filter((c) => c.year === f.tree.year - 1 && byId.has(c.at))
    .map((c) => ({ c, at: byId.get(c.at)!, grew: c.kind === "head" ? shootsBelow(f.tree, c.at).length : 0 }));
  const labels: Label[] = [];
  for (const x of [...cuts].sort((a, b) => b.grew - a.grew).slice(0, 2)) {
    if (x.grew > 0) labels.push({ at: x.at.position, text: shoots(x.grew).replace(/^./, (a) => a.toUpperCase()), kind: "shoots" });
    else if (x.c.kind === "thin") {
      const around = lightAround(f, x.at.position);
      if (around && around.now - around.alone >= CLEAR) labels.push({ at: x.at.position, text: `Light here: ${percent(around.alone)} to ${percent(around.now)}`, kind: "light" });
    }
  }
  const dark = shadiest(f);
  if (dark) labels.push({ at: dark, text: "Too shady for fruit", kind: "shade" });

  if (cuts.length === 0) {
    const grew = newSideShoots(f.tree).length;
    const text = f.lit < 0.995
      ? `You left it alone. It put out ${shoots(grew)}, and ${percent(1 - f.lit)} of its fruit wood is too shady for good fruit.`
      : `You left it alone. It put out ${shoots(grew)}, and light still reaches all of its fruit wood.`;
    return { text, labels };
  }
  if (cuts.length === 1) return { text: oneCut(f, cuts[0]!.c, cuts[0]!.at), labels };

  const young = f.alone.nodes.filter((n) => isYoungWood(f.alone, n));
  const litAlone = young.filter((n) => (f.aloneLight.get(n.id) ?? 0) >= GOOD_LIGHT).length / (young.length || 1);
  const change = f.lit - litAlone;
  const heads = cuts.filter((x) => x.c.kind === "head");
  const grew = heads.reduce((sum, x) => sum + x.grew, 0);
  const first = Math.abs(change) < 0.01
    ? `Your ${count(cuts.length)} cuts left the light about the same.`
    : `Your ${count(cuts.length)} cuts let ${change > 0 ? "more" : "less"} light in: good light reaches ${percent(f.lit)} of the fruit wood. Left alone, it would be ${percent(litAlone)}.`;
  const second = grew > 0 ? ` ${shoots(grew).replace(/^./, (a) => a.toUpperCase())} grew just below the ${heads.length === 1 ? "branch" : "branches"} you shortened.` : "";
  return { text: first + second, labels };
}
