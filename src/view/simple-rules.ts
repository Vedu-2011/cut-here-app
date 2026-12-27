import type { Cut, Tree } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { marks } from "../engine/marks.ts";
import type { ViewEngine } from "./engine-port.ts";
import { branches, mapOf, withAllBeyond, woodShare } from "./branches.ts";

/**
 * The simple rules on /test: a list a person could follow without a computer. test.html says them in words.
 * It is the page's own version of the rule in bench/baselines.py, in the same order. The two can pick different cuts,
 * so no number from here may be used as a test result.
 */

const AIM = 0.24;
export const MOST = 0.25;
/** Shares of the tree's wood in one ordinary cut. More than that is a main limb, less is a twig. Both wait. */
const USUAL = [0.01, 0.1] as const;

export function simpleRules(engine: ViewEngine, tree: Tree, light: ReadonlyMap<number, number>): Cut[] {
  const { byId } = mapOf(tree);
  const found = marks(tree);
  const sun = new Map(branches(tree).filter((b) => byId.get(b.first)!.alive).map(({ first }) => {
    const young = [...withAllBeyond(tree, first)].filter((id) => isYoungWood(tree, byId.get(id)!));
    return [first, young.reduce((sum, id) => sum + (light.get(id) ?? 0), 0) / (young.length || 1)];
  }));
  const darkest = [...sun.keys()].sort((a, b) => sun.get(a)! - sun.get(b)! || a - b);

  const cuts: Cut[] = found.dead.map((node) => ({ node, kind: "thin" }));
  const gone = new Set(cuts.flatMap((c) => [...withAllBeyond(tree, c.node)]));
  let off = 0;
  const steps = [
    ...found.upright.map((node) => ({ node, rubs: false })),
    ...found.rubbing.filter((id) => byId.get(id)!.alive).map((node) => ({ node, rubs: true })),
    ...darkest.map((node) => ({ node, rubs: false })),
  ];
  for (const [least, most] of [USUAL, [0, MOST]] as const) {
    for (const { node, rubs } of steps) {
      if (off >= AIM) return cuts;
      if (gone.has(node)) continue;
      const lost = [...withAllBeyond(tree, node)].filter((id) => !gone.has(id));
      const share = woodShare(tree, new Set(lost));
      if (share < least || share > most || off + share > MOST) continue;
      // The branch it rubbed on may be gone by now. Then there is no reason to cut this one.
      if (rubs && !marks(engine.cut(tree, cuts)).rubbing.includes(node)) continue;
      cuts.push({ node, kind: "thin" });
      for (const id of lost) gone.add(id);
      off += share;
    }
  }
  return cuts;
}
