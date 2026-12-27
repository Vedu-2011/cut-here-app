import type { Cut, Tree } from "../contract.ts";
import { standIn } from "./mock/stand-in-engine.ts";

/** Everything the page needs from an engine. The page talks to trees only through this. */
export interface ViewEngine {
  /** true = the made-up engine in ./mock. The page then shows a "practice model" label. */
  standIn: boolean;
  makeTree(seed: number): Tree;
  cut(tree: Tree, cuts: readonly Cut[]): Tree;
  grow(tree: Tree, seasons: number): Tree;
  /** Share of full sun each piece gets, 0 to 1, with the leaves out. Pieces it says nothing about are missing. */
  light(tree: Tree): Map<number, number>;
  /** Pieces that carry fruit. */
  fruit(tree: Tree, light: Map<number, number>): number[];
}

/** Below this share of full sun a spot counts as too shady for good fruit (bench/FROZEN.md uses the same number). */
export const GOOD_LIGHT = 0.3;

export const engine: ViewEngine = standIn;
