import { SHAPES } from "../src/contract.ts";
import type { Tree, TreeNode, Vec3 } from "../src/contract.ts";
import { DEFAULT_PARAMS, ENGINE, grow } from "../src/engine/index.ts";
import { minus, unit } from "../src/engine/math.ts";

/** Helpers for the engine tests. Every seed here is below 1,000,000,000, so none is a practice or test tree. */

export const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

/** `many` grown trees, all four shapes in turn. */
export const orchard = (many: number, years: number, seed = 100): Tree[] =>
  Array.from({ length: many }, (_, i) => grow(seed + i, SHAPES[i % 4]!, years));

export type Piece = [parent: number, end: Vec3, more?: Partial<TreeNode>];

/** A tree drawn by hand. Piece 1 is the first in the list. Every piece grew last summer unless it says so. */
export function handmade(pieces: Piece[], year = 1): Tree {
  const nodes: TreeNode[] = [{
    id: 0, parent: null, position: [0, 0, 0], direction: [0, 1, 0], axis: "main", yearMade: 1, radius: 0.0025, alive: true, bud: "spent",
  }];
  const main = new Set<number>();
  for (const [parent, position, more] of pieces) {
    nodes.push({
      id: nodes.length, parent, position, direction: unit(minus(position, nodes[parent]!.position)), axis: main.has(parent) ? "side" : "main",
      yearMade: year, radius: 0.0025, alive: true, bud: "active", ...more,
    });
    main.add(parent);
  }
  return {
    engine: ENGINE, seed: 1, shape: "one-trunk", year, params: { ...DEFAULT_PARAMS }, walls: [], rootEnergy: 10,
    nextId: nodes.length, pastCuts: [], nodes,
  };
}

/** Everything that grows from these nodes, without the nodes themselves. */
export function beyond(tree: Tree, from: readonly number[]): TreeNode[] {
  const inside = new Set(from);
  return tree.nodes.filter((n) => n.parent !== null && inside.has(n.parent) && inside.add(n.id));
}

/** Pieces last season added beyond these nodes. */
export const newBeyond = (tree: Tree, from: readonly number[]): number => beyond(tree, from).filter((n) => n.yearMade === tree.year).length;

/** Runs `what` with some numbers changed, then puts them back. Setting a rule to 0 is how a test shows it needs that rule. */
export function withChanged<T extends object, R>(rules: T, change: Partial<T>, what: () => R): R {
  const before = { ...rules };
  Object.assign(rules, change);
  try {
    return what();
  } finally {
    Object.assign(rules, before);
  }
}
