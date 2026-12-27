import type { Cut, GrowParams, PastCut, RegrowOptions, Seed, Shape, Tree } from "../contract.ts";
import { randomFor, size, minus } from "./math.ts";
import { season } from "./season.ts";
import { DEFAULT_PARAMS, SHAPE_PARAMS, training, TRAINED_UNTIL, wallsOf } from "./shapes.ts";

/**
 * The engine's doors. The page, the solver and the command line all come through here.
 * light() is in light.ts and score() in score.ts.
 */

export const ENGINE = "cut-here-1";
/** The harness's own plumbing tests relabel trees "stub". Those still grow, but they stay "stub", so they can never be scored. */
const PLUMBING = "stub";

export { DEFAULT_PARAMS };

/** Energy the young tree brings along from the nursery. */
const NURSERY = 11;

/** A young apple tree on one trunk, 3 to 6 years old. The seed picks everything, its age too. */
export function makeTree(seed: Seed): Tree {
  return grow(seed, "one-trunk", 3 + Math.floor(4 * randomFor(seed, 0, 1)()));
}

/** grow(seed, shape, years) grows a new tree. grow(tree, seasons) moves a tree you have forward in time. */
export function grow(tree: Tree, seasons: number): Tree;
export function grow(seed: Seed, shape: Shape, years: number, params?: Partial<GrowParams>): Tree;
export function grow(from: Tree | Seed, how: number | Shape, years = 0, params?: Partial<GrowParams>): Tree {
  if (typeof from !== "number") return regrow(from, { seed: from.seed, years: how as number });
  const shape = how as Shape;
  const all = { ...DEFAULT_PARAMS, ...SHAPE_PARAMS[shape], ...params };
  let tree: Tree = {
    engine: ENGINE, seed: from, shape, year: 0, params: all, walls: wallsOf(shape),
    rootEnergy: NURSERY, nextId: 1, pastCuts: [],
    nodes: [{
      id: 0, parent: null, position: [0, 0, 0], direction: [0, 1, 0], axis: "main", yearMade: 1,
      radius: all.twigRadius, alive: true, bud: "active",
    }],
  };
  for (let i = 0; i < years; i++) {
    if (i > 0 && i <= TRAINED_UNTIL) tree = cut(tree, training(tree));
    tree = season(tree, from);
  }
  return { ...tree, pastCuts: [] };
}

/** cut(tree, cuts) makes a list of cuts. cut(tree, branch, kind) makes one. Gives back a new tree and leaves the old one alone. */
export function cut(tree: Tree, cuts: readonly Cut[]): Tree;
export function cut(tree: Tree, branch: number, kind: Cut["kind"]): Tree;
export function cut(tree: Tree, what: readonly Cut[] | number, how?: Cut["kind"]): Tree {
  const cuts: readonly Cut[] = typeof what === "number" ? [{ node: what, kind: how! }] : what;
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  /** The thickest piece beyond each node: the face a heading cut leaves. */
  const face = new Map<number, number>();
  for (const n of tree.nodes) if (n.parent !== null) face.set(n.parent, Math.max(face.get(n.parent) ?? 0, n.radius));
  const thinned = new Map<number, PastCut>();
  const headed = new Map<number, PastCut>();
  for (const { node: id, kind } of cuts) {
    const node = byId.get(id);
    if (!node) throw new Error(`cut: there is no node ${id} on this tree`);
    if (kind === "thin") {
      if (node.axis !== "side" || node.parent === null) {
        throw new Error(`cut: node ${id} isn't the first piece of a branch, so it can't be thinned`);
      }
      thinned.set(id, { node: id, kind, at: node.parent, year: tree.year, radius: node.radius, length: 0 });
    } else {
      if (node.parent === null) throw new Error("cut: the foot of the trunk can't be headed");
      const radius = face.get(id);
      if (radius === undefined) throw new Error(`cut: there is nothing beyond node ${id} to head`);
      headed.set(id, { node: id, kind, at: id, year: tree.year, radius, length: 0 });
    }
  }
  // Parents come first, so one pass finds everything that goes, and which cut took it.
  const gone = new Map<number, PastCut>();
  for (const n of tree.nodes) {
    const by = (n.parent !== null && (gone.get(n.parent) ?? headed.get(n.parent))) || thinned.get(n.id);
    if (!by) continue;
    gone.set(n.id, by);
    if (n.alive) by.length += size(minus(n.position, byId.get(n.parent!)!.position));
  }
  // Sorted, so the same cuts in another order give the same file.
  const made = [...thinned.values(), ...headed.values()].sort((a, b) => a.node - b.node || (a.kind < b.kind ? -1 : 1));
  return { ...tree, pastCuts: [...tree.pastCuts, ...made], nodes: tree.nodes.filter((n) => !gone.has(n.id)) };
}

export function regrow(tree: Tree, { seed, years, params }: RegrowOptions): Tree {
  if (tree.engine !== ENGINE && tree.engine !== PLUMBING) {
    throw new Error(`regrow: this tree is from engine "${tree.engine}", this one is "${ENGINE}"`);
  }
  let next: Tree = { ...tree, params: { ...tree.params, ...params } };
  for (let i = 0; i < years; i++) next = season(next, seed);
  return next;
}
