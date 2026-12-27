import { isYoungWood, woodAge } from "../contract.ts";
import type { Tree } from "../contract.ts";
import { light } from "./light.ts";
import { randomFor } from "./math.ts";

/** Share of full sun a spot needs. SOURCES.md has the links: 30% for good fruit and flower buds, 20% for flower buds at all. */
export const GOOD_LIGHT = 0.3;
export const FAIR_LIGHT = 0.2;

/** Same names and meaning as what `score` in bench/score.py gives back. */
export interface Score {
  /** Share of the young wood that gets at least 30% of full sun, and at least 20%. */
  share30: number;
  share20: number;
  /** The same, as a count of spots. */
  lit30: number;
  lit20: number;
  /** All spots: live pieces aged 1 to 3. */
  spots: number;
}

export function score(tree: Tree, sun: ReadonlyMap<number, number> = light(tree)): Score {
  let lit30 = 0, lit20 = 0;
  for (const share of sun.values()) {
    if (share >= GOOD_LIGHT) lit30++;
    if (share >= FAIR_LIGHT) lit20++;
  }
  const spots = sun.size;
  return { share30: spots ? lit30 / spots : 0, share20: spots ? lit20 / spots : 0, lit30, lit20, spots };
}

/** Chance that a well lit piece on flat wood carries fruit. Wood that points straight up carries a quarter of that. */
const FRUIT_ON_FLAT = 0.4;
const FRUIT_ON_UPRIGHT = 0.1;

/**
 * Pieces that carry fruit: 2 or 3 years old, at least 30% of full sun, and more often on flat wood than on upright wood.
 * For the picture and the page. The harness doesn't score fruit.
 */
export function fruit(tree: Tree, sun: ReadonlyMap<number, number> = light(tree)): number[] {
  const ids: number[] = [];
  for (const n of tree.nodes) {
    if (!isYoungWood(tree, n) || woodAge(tree, n) < 2 || (sun.get(n.id) ?? 0) < GOOD_LIGHT) continue;
    const upright = Math.max(0, n.direction[1]);
    const chance = FRUIT_ON_FLAT + (FRUIT_ON_UPRIGHT - FRUIT_ON_FLAT) * upright;
    // -id, so this luck is never the same draw as the luck the buds get.
    if (randomFor(tree.seed, tree.year, -n.id)() < chance) ids.push(n.id);
  }
  return ids;
}
