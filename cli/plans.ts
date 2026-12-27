/** Ways to prune that the checks in this folder compare. None of them looks ahead, and none is the solver. */
import { removedShare } from "../src/contract.ts";
import type { Cut, Tree } from "../src/contract.ts";
import { cut } from "../src/engine/index.ts";
import { marks } from "../src/engine/marks.ts";
import { randomFor } from "../src/engine/math.ts";

export const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

export function childrenOf(tree: Tree): Map<number, number[]> {
  const kids = new Map<number, number[]>();
  for (const n of tree.nodes) if (n.parent !== null) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  return kids;
}

/** Mean light on the young wood of one branch and all it carries. */
export function branchLight(tree: Tree, sun: ReadonlyMap<number, number>): (first: number) => number {
  const kids = childrenOf(tree);
  return (first) => {
    const seen: number[] = [], todo = [first];
    for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
      const share = sun.get(id);
      if (share !== undefined) seen.push(share);
      todo.push(...(kids.get(id) ?? []));
    }
    return seen.length ? mean(seen) : 1;
  };
}

/** A heading cut in the middle of every shoot that grew last summer. */
export function headEveryShoot(tree: Tree): Cut[] {
  const kids = childrenOf(tree);
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const cuts: Cut[] = [];
  for (const n of tree.nodes) {
    const parent = n.parent === null ? undefined : byId.get(n.parent);
    if (!parent || n.yearMade !== tree.year || (parent.yearMade === tree.year && n.axis === "main")) continue;
    const shoot = [n.id];
    for (let next: number | undefined = n.id; next !== undefined; ) {
      next = kids.get(next)?.find((id) => byId.get(id)!.axis === "main");
      if (next !== undefined) shoot.push(next);
    }
    if (shoot.length > 1) cuts.push({ node: shoot[Math.ceil(shoot.length / 2) - 1]!, kind: "head" });
  }
  return cuts;
}

/** A rule a person could follow: thin the dead, rubbing, inward and upright branches, then the darkest ones, and stop before a quarter is off. */
export function simpleRule(tree: Tree, sun: ReadonlyMap<number, number>): Tree {
  const m = marks(tree);
  const dark = branchLight(tree, sun);
  const rest = tree.nodes.filter((n) => n.axis === "side" && n.alive).map((n) => ({ id: n.id, sun: dark(n.id) })).sort((a, b) => a.sun - b.sun);
  return thinInOrder(tree, [...m.dead, ...m.rubbing, ...m.inward, ...m.upright, ...rest.map((x) => x.id)]);
}

/** Thins branches in a mixed-up order until about a quarter is off. The order comes from the branch ids and `mix`. */
export function randomCuts(tree: Tree, mix: number): Tree {
  const order = (id: number) => randomFor(mix, 0, id)();
  return thinInOrder(tree, tree.nodes.filter((n) => n.axis === "side" && n.alive).map((n) => n.id).sort((a, b) => order(a) - order(b)));
}

function thinInOrder(tree: Tree, ids: number[]): Tree {
  let now = tree;
  for (const id of ids) {
    if (!now.nodes.some((n) => n.id === id)) continue;
    const next = cut(now, id, "thin");
    if (removedShare(tree, next) <= 0.25) now = next;
    if (removedShare(tree, now) > 0.23) break;
  }
  return now;
}
