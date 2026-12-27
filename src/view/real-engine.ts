import { cut, grow } from "../engine/index.ts";
import { light } from "../engine/light.ts";
import { fruit } from "../engine/score.ts";
import type { ViewEngine } from "./engine-port.ts";

/** How long nobody has pruned the tree when you find it. Older trees get too big for a phone to answer quickly. */
const YEARS = 9;

/** The real engine, opened on a tree that nobody has pruned: the kind that needs a person with a saw. */
export const real: ViewEngine = {
  standIn: false,
  makeTree: (seed) => grow(seed, "neglected", YEARS),
  cut,
  grow: (tree, seasons) => grow(tree, seasons),
  light: (tree) => light(tree),
  fruit,
};
