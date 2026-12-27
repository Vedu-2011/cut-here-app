import type { Cut, GrowParams, PastCut, RegrowOptions, Seed, Shape, Tree, TreeNode, Vec3 } from "../contract.ts";

/**
 * The engine's three doors. The page and the command line both come through here.
 * grow and regrow are STUBS: they draw fake sticks so the other lane can build against real files. Job 020 replaces them.
 * cut is real: it follows the rules written on `Cut` in contract.ts.
 */

const ENGINE = "stub";

/** Placeholders. alpha and lambda are the paper's; every other value is a guess until job 020 sets it. */
export const DEFAULT_PARAMS: GrowParams = {
  alpha: 2, lambda: 0.5, internodeLength: 0.1, voxelSize: 0.1, shadeStrength: 0.2, shadeFalloff: 2, shadeDepth: 0.8,
  branchAngle: 0.8, lightPull: 0.6, upPull: 0.2, twigRadius: 0.003, pipePower: 2.5, shedBelow: 0.1, rootShare: 0.1,
};

/** Random numbers from 0 up to 1 (mulberry32) for one node in one year, so other branches never change its luck. */
function randomFor(seed: Seed, year: number, node: number): () => number {
  let a = (Math.imul(seed ^ Math.imul(year, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(node + 1, 0xc2b2ae35)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function unit(v: Vec3): Vec3 {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** STUB season: every live tip gets one piece longer, and some get a side shoot. */
function fakeSeason(tree: Tree, seed: Seed): Tree {
  const year = tree.year + 1;
  const nodes = tree.nodes.map((n) => ({ ...n }));
  const parents = new Set(nodes.map((n) => n.parent));
  const tips = nodes.filter((n) => n.alive && !parents.has(n.id));
  let nextId = tree.nextId;
  const add = (from: TreeNode, direction: Vec3, axis: TreeNode["axis"]) => {
    const step = tree.params.internodeLength * 3;
    const position = from.position.map((x, k) => x + direction[k]! * step) as Vec3;
    nodes.push({
      id: nextId++, parent: from.id, position, direction, axis, yearMade: year,
      radius: tree.params.twigRadius, alive: true, bud: "active",
    });
    from.bud = "spent";
  };
  for (const tip of tips) {
    const random = randomFor(seed, year, tip.id);
    const turn = random() * 2 * Math.PI;
    if (random() < 0.6) add(tip, unit([Math.cos(turn), 0.6, Math.sin(turn)]), "side");
    add(tip, unit([tip.direction[0], tip.direction[1] + 0.1, tip.direction[2]]), "main");
  }
  return { ...tree, year, nextId, nodes };
}

export function grow(seed: Seed, shape: Shape, years: number, params?: Partial<GrowParams>): Tree {
  const all = { ...DEFAULT_PARAMS, ...params };
  let tree: Tree = {
    engine: ENGINE, seed, shape, year: 0, params: all,
    walls: shape === "leaning" ? [{ from: [-3, 1.5], to: [3, 1.5], height: 3 }] : [],
    rootEnergy: 0, nextId: 1, pastCuts: [],
    nodes: [{
      id: 0, parent: null, position: [0, 0, 0], direction: [0, 1, 0], axis: "main", yearMade: 1,
      radius: all.twigRadius, alive: true, bud: "active",
    }],
  };
  for (let i = 0; i < years; i++) tree = fakeSeason(tree, seed);
  return tree;
}

export function cut(tree: Tree, cuts: readonly Cut[]): Tree {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const parents = new Set(tree.nodes.map((n) => n.parent));
  const thinned = new Set<number>();
  const headed = new Set<number>();
  const made: PastCut[] = [];
  for (const { node: id, kind } of cuts) {
    const node = byId.get(id);
    if (!node) throw new Error(`cut: there is no node ${id} on this tree`);
    if (kind === "thin") {
      if (node.axis !== "side" || node.parent === null) {
        throw new Error(`cut: node ${id} isn't the first piece of a branch, so it can't be thinned`);
      }
      if (thinned.has(id)) continue;
      thinned.add(id);
      made.push({ node: id, kind, at: node.parent, year: tree.year });
    } else {
      if (node.parent === null) throw new Error("cut: the foot of the trunk can't be headed");
      if (!parents.has(id)) throw new Error(`cut: there is nothing beyond node ${id} to head`);
      if (headed.has(id)) continue;
      headed.add(id);
      made.push({ node: id, kind, at: id, year: tree.year });
    }
  }
  // Sorted, so the same cuts in another order give the same file.
  made.sort((a, b) => a.node - b.node || (a.kind < b.kind ? -1 : 1));
  // Parents come first, so one pass is enough.
  const gone = new Set<number>();
  for (const n of tree.nodes) {
    if (thinned.has(n.id) || (n.parent !== null && (gone.has(n.parent) || headed.has(n.parent)))) gone.add(n.id);
  }
  return { ...tree, pastCuts: [...tree.pastCuts, ...made], nodes: tree.nodes.filter((n) => !gone.has(n.id)) };
}

export function regrow(tree: Tree, { seed, years, params }: RegrowOptions): Tree {
  if (tree.engine !== ENGINE) throw new Error(`regrow: this tree is from engine "${tree.engine}", this one is "${ENGINE}"`);
  let next: Tree = { ...tree, params: { ...tree.params, ...params } };
  for (let i = 0; i < years; i++) next = fakeSeason(next, seed);
  return next;
}
