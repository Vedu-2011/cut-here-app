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
  /** The last part of `text`: did it help, or what was traded. Empty when nothing was cut. */
  verdict: string;
  /** true when `verdict` starts with "That helped". */
  helped: boolean;
  labels: Label[];
}

interface Facts {
  /** Next summer's tree, with this winter's cuts. */
  tree: Tree;
  light: Map<number, number>;
  lit: number;
  /** How many spots get good light. */
  spots: number;
  /** Share cut off this winter. */
  cut: number;
  /** The tree before this winter's cuts. */
  start: Tree;
  /** Next summer's tree if nothing had been cut this winter. */
  alone: Tree;
  aloneLight: Map<number, number>;
  aloneLit: number;
  aloneSpots: number;
  /** Lit spots after a plain cut of about the same size, by the simple rules. null when no live wood was cut. */
  plainSpots: number | null;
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
export function lightAround(f: Pick<Facts, "tree" | "light" | "start" | "alone" | "aloneLight"> & Partial<Facts>, spot: Vec3): { now: number; alone: number } | null {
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
  const numbers = around ? `the wood around it gets ${sunShare(around.now)} of full sun, not ${sunShare(around.alone)}` : "";
  const spots = turnedWords(f);
  if (c.kind === "head") {
    const what = firstPiece(f.tree, c.at) === null ? "the trunk" : "this branch";
    const grew = shootsBelow(f.tree, c.at).length;
    const start = grew > 0 ? `You shortened ${what}, so ${shoots(grew)} grew below the cut.` : `You shortened ${what}, and nothing new grew below the cut.`;
    if (change <= -CLEAR) return `${start} It got darker there: ${numbers}.`;
    if (change >= CLEAR) return `${start} Even so, ${numbers}.`;
    return spots ? `${start} ${capital(spots)}.` : start;
  }
  if (change >= CLEAR) return `Taking that branch off let light in: ${numbers}.`;
  if (change <= -CLEAR) return `You took that branch off, but new growth filled the gap: ${numbers}.`;
  return `With that branch gone, ${spots || (around ? "the light around it is about the same" : "there is less tree to fill")}.`;
}

/** Old spots that get good light because of the cuts, and old spots that lost it. Beside the tree left alone. */
export function turned(f: Pick<Facts, "tree" | "light" | "start" | "alone" | "aloneLight">): { lit: number; dark: number } {
  const old = mapOf(f.alone).byId;
  const starting = mapOf(f.start).byId;
  let lit = 0;
  let dark = 0;
  for (const p of f.tree.nodes) {
    if (!starting.has(p.id) || !isYoungWood(f.tree, p) || !old.get(p.id)?.alive) continue;
    const now = (f.light.get(p.id) ?? 0) >= GOOD_LIGHT;
    const before = (f.aloneLight.get(p.id) ?? 0) >= GOOD_LIGHT;
    if (now && !before) lit++;
    if (before && !now) dark++;
  }
  return { lit, dark };
}

const spotCount = (n: number, kind = "") => `${n} ${kind}spot${n === 1 ? "" : "s"}`;
/** The same in words. Empty when no old spot crossed the line. */
function turnedWords(f: Facts): string {
  const { lit, dark } = turned(f);
  return [lit > 0 && `${spotCount(lit, "shady ")} got good light`, dark > 0 && `${spotCount(dark, "lit ")} went dark`].filter(Boolean).join(" and ");
}

/** "Too much" in one winter, by Purdue's guide. */
export const TOO_MUCH = 0.25;
/** A smaller change in the share than this, one point, is "about the same". */
const CLEAR_SHARE = 0.01;

type Judged = Pick<Facts, "cut" | "lit" | "spots" | "aloneLit" | "aloneSpots" | "plainSpots" | "later">;

/** The same three conditions as in `verdict`: a higher share, no fewer lit spots than the plain cut, and no more than a quarter off. */
export const helped = (f: Omit<Judged, "later">) =>
  f.lit - f.aloneLit >= CLEAR_SHARE && f.spots >= (f.plainSpots ?? f.aloneSpots) && f.cut <= TOO_MUCH;

/**
 * Was it a good cut? A higher share alone never makes it one, because the share also rises when shaded wood is simply gone.
 * It helped only when the share rose, the tree kept at least as many lit spots as a plain cut of the same size would,
 * and no more than a quarter came off. Otherwise this says what was traded.
 */
export function verdict(f: Judged): string {
  const alone = f.later ? "with no cuts last winter" : "with no cuts";
  const change = f.lit - f.aloneLit;
  // With nothing live cut, the plain cut is no cut at all.
  const bar = f.plainSpots ?? f.aloneSpots;
  const plain = f.plainSpots === null ? alone : "a plain cut this size";
  const kept = f.spots - bar;
  if (change >= CLEAR_SHARE) {
    // The share on the page can be lower than it was last winter, so always name the tree this is held against.
    const more = `A bigger share of what is left gets good light than ${alone}`;
    if (kept < 0) return `${more}, but ${f.plainSpots === null ? `${alone} it would keep` : `${plain} would keep`} ${spotCount(-kept, "more lit ")}.`;
    if (f.cut > TOO_MUCH) return `${more}, but it cost a lot of wood.`;
    // A plain cut can keep fewer lit spots than no cut at all. Then say that too.
    const held = f.plainSpots === null ? `${capital(alone)} it has ${bar}` : `${capital(plain)} keeps ${bar}${f.spots < f.aloneSpots ? `, and no cuts at all keeps ${f.aloneSpots}` : ""}`;
    return `That helped: ${more[0]!.toLowerCase()}${more.slice(1)}. The tree kept ${spotCount(f.spots, "lit ")}. ${held}.`;
  }
  const lost = f.aloneSpots - f.spots;
  const spots = lost > 0 ? `and you have ${spotCount(lost, "fewer lit ")}` : lost < 0 ? `but you have ${spotCount(-lost, "more lit ")}` : "and just as many lit spots";
  if (change > -CLEAR_SHARE) return `About the same share gets good light as ${alone}, ${spots}.`;
  return `That didn't help: a smaller share gets good light than ${alone}, ${spots}.`;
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
    return { text, verdict: "", helped: false, labels };
  }
  const judged = verdict(f);
  const good = helped(f);
  const lot = f.cut > TOO_MUCH ? "That was over 25%, more than Purdue's guide allows in one winter. " : "";
  if (cuts.length === 1) return { text: `${lot}${oneCut(f, cuts[0]!)} ${judged}`, verdict: judged, helped: good, labels };

  const changed = turnedWords(f) || "no old spot went light or dark";
  // One shoot can sit below two cuts on the same branch, so count each shoot once.
  const heads = onTree.filter((x) => x.c.kind === "head");
  const grew = new Set(heads.flatMap((x) => shootsBelow(f.tree, x.c.at).map((n) => n.id))).size;
  const more = grew > 0 ? ` ${capital(shoots(grew))} grew where you shortened.` : "";
  return { text: `${lot}After your ${count(cuts.length)} cuts, ${changed}.${more} ${judged}`, verdict: judged, helped: good, labels };
}
