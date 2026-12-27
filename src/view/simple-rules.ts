import type { Cut, Tree } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { marks } from "../engine/marks.ts";
import type { ViewEngine } from "./engine-port.ts";
import { branches, mapOf, withAllBeyond, woodShare } from "./branches.ts";

/**
 * The simple rules: a list a person could follow without a computer. test.html says them in words.
 * Dead, rubbing, inward and upright branches first, then the darkest ones, like the simple rule in docs/CALIBRATION.md.
 * The rule in bench/baselines.py is written separately and can pick other cuts, so no number from here may be used as a test result.
 */

export const MOST = 0.25;
/** Shares of the tree's wood in one ordinary cut. More than that is a main limb, less is a twig. Both wait. */
const USUAL = [0.01, 0.1] as const;

/** `most` = where to stop, as a share of the tree. With somebody's own amount, this is the plain cut of the same size. */
export function simpleRules(engine: ViewEngine, tree: Tree, light: ReadonlyMap<number, number>, most = MOST): Cut[] {
  /** Close enough to stop: within a point, or within a twentieth when only a little may go. */
  const enough = most - Math.min(0.01, most / 20);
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
    ...found.rubbing.map((node) => ({ node, rubs: true })),
    ...[...found.inward, ...found.upright].map((node) => ({ node, rubs: false })),
    ...darkest.map((node) => ({ node, rubs: false })),
  ].filter((s) => byId.get(s.node)!.alive);
  for (const [least, biggest] of [USUAL, [0, most]] as const) {
    for (const { node, rubs } of steps) {
      if (off >= enough) return cuts;
      if (gone.has(node)) continue;
      const lost = [...withAllBeyond(tree, node)].filter((id) => !gone.has(id));
      const share = woodShare(tree, new Set(lost));
      if (share < least || share > biggest || off + share > most) continue;
      // The branch it rubbed on may be gone by now. Then there is no reason to cut this one.
      if (rubs && !marks(engine.cut(tree, cuts)).rubbing.includes(node)) continue;
      cuts.push({ node, kind: "thin" });
      for (const id of lost) gone.add(id);
      off += share;
    }
  }
  return cuts;
}
