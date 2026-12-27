import type { Cut, GrowParams, Shape, Tree, TreeNode, Wall } from "../contract.ts";
import { randomFor } from "./math.ts";

/** alpha and lambda start from Palubicki et al. 2009. The rest are our own, chosen by looking at the trees. */
export const DEFAULT_PARAMS: GrowParams = {
  alpha: 2, lambda: 0.52, internodeLength: 0.055, voxelSize: 0.1, shadeStrength: 0.1, shadeFalloff: 2, shadeDepth: 0.8,
  branchAngle: 1.05, lightPull: 0.15, upPull: 0.05, twigRadius: 0.0025, pipePower: 2.4, shedBelow: 0.35, rootShare: 0.5,
};

/** What each shape changes. */
export const SHAPE_PARAMS: Record<Shape, Partial<GrowParams>> = {
  "open-center": { lambda: 0.5, upPull: 0.03 },
  "one-trunk": { lambda: 0.54, branchAngle: 1.25, upPull: 0.03 },
  neglected: { alpha: 2.2, lambda: 0.47, upPull: 0.1 },
  leaning: { lambda: 0.52 },
};

/** The "leaning" tree has a wall on its south side, 1.5 m away. */
export const wallsOf = (shape: Shape): Wall[] => (shape === "leaning" ? [{ from: [-3, 1.5], to: [3, 1.5], height: 3 }] : []);

/** Seasons that end with a cut to shape the young tree. "neglected" never gets one. */
export const TRAINED_UNTIL = 5;

/** How a grower shapes a tree in its first winters. Never used after that, and never by regrow. */
export function training(tree: Tree): Cut[] {
  if (tree.shape === "neglected" || tree.shape === "leaning") return [];
  const { nodes, year, seed } = tree;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const mainOf = new Map(nodes.filter((n) => n.axis === "main" && n.parent !== null).map((n) => [n.parent!, n]));
  const trunk: TreeNode[] = [];
  for (let n: TreeNode | undefined = nodes[0]; n; n = mainOf.get(n.id)) trunk.push(n);
  const cuts: Cut[] = [];
  if (tree.shape === "one-trunk" && year > 3) return cuts;
  const onTrunk = nodes.filter((n) => n.axis === "side" && trunk.some((t) => t.id === n.parent));
  const heightOf = (n: TreeNode) => byId.get(n.parent!)!.position[1];
  // Keep the lowest half meter of the trunk clear.
  const low = onTrunk.filter((n) => heightOf(n) < 0.5);
  for (const n of low) cuts.push({ node: n.id, kind: "thin" });

  if (tree.shape === "open-center" && year === 1) {
    const stop = 0.65 + 0.2 * randomFor(seed, 0, 0)();
    const top = trunk.find((n) => n.position[1] >= stop);
    if (top && mainOf.has(top.id)) cuts.push({ node: top.id, kind: "head" });
  }
  if (tree.shape === "open-center" && year >= 2) {
    // The shoot in the middle goes as soon as three limbs below it can take over.
    const limbs = onTrunk.filter((n) => !low.includes(n)).sort((a, b) => heightOf(b) - heightOf(a));
    const top = limbs.length >= 4 ? byId.get(limbs[0]!.parent!) : undefined;
    if (top && mainOf.has(top.id)) cuts.push({ node: top.id, kind: "head" });
    // Upright shoots in the middle go too.
    for (const n of nodes) {
      const [x, , z] = n.position;
      if (n.axis === "side" && n.yearMade > 2 && n.direction[1] > 0.8 && x * x + z * z < 0.16) cuts.push({ node: n.id, kind: "thin" });
    }
  }
  return cuts;
}
