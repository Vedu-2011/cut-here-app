/**
 * The shared types. Both lanes read this file; only the app lane (ckn1) changes it.
 *
 * Units and axes
 * - Every distance is in meters. Angles are in radians.
 * - x points east, y points UP, z points south. The ground is y = 0. The trunk starts at [0, 0, 0].
 *
 * Time
 * - A tree in a file is always a WINTER tree: no leaves, all growth finished. `year` counts finished seasons.
 * - One regrow year = one spring and summer, ending in the next winter.
 *
 * Same seed = same tree
 * - Same command, same inputs, same engine version: the same JSON, byte for byte.
 * - Numbers are never rounded, so a tree survives being saved and loaded. Don't round them in Python either.
 */

export const FORMAT_VERSION = 1;

/** Whole number from 0 to 4294967295. The only source of randomness. */
export type Seed = number;

export const SHAPES = ["open-center", "one-trunk", "neglected", "leaning"] as const;
export type Shape = (typeof SHAPES)[number];

/** [x, y, z] */
export type Vec3 = [number, number, number];

/**
 * What the one bud on a node is doing this winter.
 * - active: alive, and it grew or formed last season
 * - dormant: alive, but it did not grow last season. A cut can wake it
 * - spent: it already grew out into a shoot, so there is no bud here any more
 * - dead
 */
export const BUD_STATES = ["active", "dormant", "spent", "dead"] as const;
export type BudState = (typeof BUD_STATES)[number];

/**
 * A node is one short piece of wood: the straight piece from its parent's position to its own position.
 * The first node has no parent. It marks the foot of the trunk and has no length.
 */
export interface TreeNode {
  /** Whole number, 0 or more. Never changes and is never used again after the node is cut off. */
  id: number;
  /** Id of the node this one grows from. null only for the first node. */
  parent: number | null;
  /** Where this piece ends (the far end from the trunk). */
  position: Vec3;
  /** Which way this piece points, length 1. Same as (position - parent position), scaled to 1. First node: [0, 1, 0]. */
  direction: Vec3;
  /**
   * main: carries on the shoot it grows from. side: starts a new branch. First node: main.
   * A node has at most one main child.
   */
  axis: "main" | "side";
  /** The season this piece grew in, 1 or later. For age in years use woodAge(). */
  yearMade: number;
  /** Half the thickness of this piece. */
  radius: number;
  /** false = dead wood still on the tree. It still blocks light. Everything beyond dead wood is dead too. */
  alive: boolean;
  /** The bud at the end of this piece. At the tip of a shoot it carries the shoot on; anywhere else it is a side bud. Dead wood has a "spent" or "dead" one. */
  bud: BudState;
}

/** A flat, solid, upright rectangle that blocks light: the shade a "leaning" tree leans away from. */
export interface Wall {
  /** The two bottom corners on the ground, as [x, z]. */
  from: [number, number];
  to: [number, number];
  height: number;
}

/**
 * - thin: take off the whole branch. `node` must be the FIRST piece of a branch (axis "side"). That piece goes too.
 * - head: shorten a branch. `node` STAYS and becomes the new end. Everything beyond it goes, side branches included,
 *   so there must be something beyond it.
 *
 * All cuts in one list name nodes of the tree BEFORE any of them is made, so their order never matters.
 * One cut may sit inside another: the wood is only removed once.
 */
export interface Cut {
  node: number;
  kind: "thin" | "head";
}

/** A cut that was really made. The engine uses it for regrowth, the page uses it to paint the wound. */
export interface PastCut extends Cut {
  /** The node still on the tree where the wound was left. Head: `node` itself. Thin: the parent of `node`. */
  at: number;
  /** Winter it was made in: the tree's `year` at that time. */
  year: number;
}

/**
 * Every growth number. All plain numbers, so a test can loop over the keys and move each one up or down.
 * Names follow Palubicki et al. 2009 where there is one. The list and the values are open until the tag engine-v1.
 */
export interface GrowParams {
  /** Energy made per unit of light (the paper's alpha). */
  alpha: number;
  /** Who gets the energy: above 0.5 favors the main shoot, below favors side branches (the paper's lambda). */
  lambda: number;
  /** Length of one piece of wood. */
  internodeLength: number;
  /** Edge of one shade cube. */
  voxelSize: number;
  /** Shade a leaf drops just below it. */
  shadeStrength: number;
  /** Each layer further down gets this many times less shade. */
  shadeFalloff: number;
  /** How far down the shade reaches. */
  shadeDepth: number;
  /** Angle between a new side shoot and the shoot it grows from. */
  branchAngle: number;
  /** How hard shoots bend to light, next to 1 for carrying straight on. */
  lightPull: number;
  /** How hard shoots bend up, on the same scale. */
  upPull: number;
  /** Radius of a new twig. */
  twigRadius: number;
  /** Pipe rule: radius^p of a branch = sum of radius^p of what it carries. */
  pipePower: number;
  /** A branch that makes less than this much energy per piece dies. */
  shedBelow: number;
  /** Share of each year's energy put away in the roots. Hard pruning is followed by strong shoots because of it. */
  rootShare: number;
}

export interface Tree {
  /** Which engine made it. "stub" = fake wood for testing the plumbing. Never score a "stub" tree. */
  engine: string;
  /** The seed it was first grown from. */
  seed: Seed;
  shape: Shape;
  /** Finished seasons. */
  year: number;
  /** Every growth number used in its last season, filled in. */
  params: GrowParams;
  /** Solid shade next to the tree. A light test must block rays with these too. Empty for most shapes. */
  walls: Wall[];
  /** Energy stored in the roots. A plain number with no unit, 0 or more. */
  rootEnergy: number;
  /** The next new node gets this id. Always above every id used so far, cut ones included. */
  nextId: number;
  /** Cuts made so far, oldest first. Its wound (`at`) may be gone too, taken off by another cut. */
  pastCuts: PastCut[];
  /** A parent always comes before its children. */
  nodes: TreeNode[];
}

/** regrow: `years` more seasons. `params` changes only the numbers it names; the rest come from the tree. */
export interface RegrowOptions {
  seed: Seed;
  years: number;
  params?: Partial<GrowParams>;
}

/** What a tree looks like in a .json file, and what every engine command prints. */
export interface TreeFile {
  format: "cut-here/tree";
  version: typeof FORMAT_VERSION;
  tree: Tree;
}

/** What a list of cuts looks like in a .json file. */
export interface CutsFile {
  format: "cut-here/cuts";
  version: typeof FORMAT_VERSION;
  cuts: Cut[];
}

/** 1 = grew last season ("one-year wood"). "1 to 3 year old wood" is woodAge 1, 2 or 3. */
export function woodAge(tree: Pick<Tree, "year">, node: Pick<TreeNode, "yearMade">): number {
  return tree.year - node.yearMade + 1;
}
