import type { Cut, GrowParams, Tree, TreeNode, Vec3 } from "../../contract.ts";
import { isYoungWood, removedShare, woodAge } from "../../contract.ts";
import { cut as makeCuts } from "../../engine/index.ts";
import type { ViewEngine } from "../engine-port.ts";

/**
 * NOT THE REAL ENGINE. A quick stand-in so the page can be built while ckn1 writes the real one.
 * It looks like a fruit tree and it answers cuts in the right direction. Its numbers mean nothing, so never score it.
 */

const YEARS = 7;
const STEP = 0.085;
const TURN = 2.39996; // 137.5 degrees: each bud sits that far around from the last one
const PARAMS: GrowParams = {
  alpha: 0, lambda: 0, internodeLength: STEP, voxelSize: 0.2, shadeStrength: 0, shadeFalloff: 1, shadeDepth: 0,
  branchAngle: 1, lightPull: 0, upPull: 0.1, twigRadius: 0.0042, pipePower: 2.35, shedBelow: 0.04, rootShare: 0,
};

/** Numbers from 0 to 1 that depend only on seed, year and piece. */
function luck(seed: number, year: number, id: number): () => number {
  let a = (Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(year + 7, 0x85ebca6b) ^ Math.imul(id + 3, 0xc2b2ae35)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Turns `d` away from itself by `angle`, toward the side given by `around`. */
function bend(d: Vec3, angle: number, around: number): Vec3 {
  const helper: Vec3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const a = unit([d[1] * helper[2] - d[2] * helper[1], d[2] * helper[0] - d[0] * helper[2], d[0] * helper[1] - d[1] * helper[0]]);
  const b: Vec3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const c = Math.cos(around) * Math.sin(angle);
  const s = Math.sin(around) * Math.sin(angle);
  const k = Math.cos(angle);
  return unit([d[0] * k + a[0] * c + b[0] * s, d[1] * k + a[1] * c + b[1] * s, d[2] * k + a[2] * c + b[2] * s]);
}

const CELL = 0.2;
/** How much light one leafy piece takes from a ray that passes its cube. */
const SHADE = 0.42;
const RAYS: Vec3[] = Array.from({ length: 24 }, (_, i) => {
  const up = Math.sqrt((i + 0.5) / 24);
  const flat = Math.sqrt(1 - up * up);
  return [Math.cos(i * TURN) * flat, up, Math.sin(i * TURN) * flat];
});

function light(tree: Tree): Map<number, number> {
  const leaves = new Map<number, number>();
  const key = (x: number, y: number, z: number) =>
    (Math.floor(x / CELL) + 128) * 65536 + (Math.floor(y / CELL) + 16) * 256 + Math.floor(z / CELL) + 128;
  for (const n of tree.nodes) {
    if (isYoungWood(tree, n)) leaves.set(key(...n.position), (leaves.get(key(...n.position)) ?? 0) + 1);
  }
  const out = new Map<number, number>();
  for (const n of tree.nodes) {
    let sum = 0;
    for (const r of RAYS) {
      let shade = 0;
      for (let t = CELL * 0.9; t < 2.6; t += CELL) {
        shade += leaves.get(key(n.position[0] + r[0] * t, n.position[1] + r[1] * t, n.position[2] + r[2] * t)) ?? 0;
      }
      sum += Math.exp(-SHADE * shade);
    }
    out.set(n.id, sum / RAYS.length);
  }
  return out;
}

function season(before: Tree): Tree {
  const year = before.year + 1;
  const nodes = before.nodes.map((n) => ({ ...n }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sun = light(before);
  const order = new Map<number, number>();
  const kids = new Map<number, number>();
  for (const n of nodes) {
    order.set(n.id, n.parent === null ? 0 : order.get(n.parent)! + (n.axis === "side" ? 1 : 0));
    if (n.parent !== null) kids.set(n.parent, (kids.get(n.parent) ?? 0) + 1);
  }
  let nextId = before.nextId;

  const shoot = (from: TreeNode, first: Vec3, axis: TreeNode["axis"], pieces: number, up: number, random: () => number) => {
    from.bud = "spent";
    let parent = from;
    let d = first;
    for (let i = 0; i < pieces; i++) {
      if (i > 0) d = unit([d[0] + (random() - 0.5) * 0.2, d[1] + up + (random() - 0.5) * 0.12, d[2] + (random() - 0.5) * 0.2]);
      const node: TreeNode = {
        id: nextId++, parent: parent.id, position: parent.position.map((x, k) => x + d[k]! * STEP) as Vec3, direction: d,
        axis: i === 0 ? axis : "main", yearMade: year, radius: PARAMS.twigRadius, alive: true, bud: "active",
      };
      nodes.push(node);
      parent = node;
    }
  };

  // Buds woken by shortening a branch last winter: the three or four just below the cut.
  const woken = new Set<number>();
  for (const c of before.pastCuts) {
    if (c.kind !== "head" || c.year !== before.year) continue;
    let at = byId.get(c.at);
    for (let found = 0, looked = 0; at && found < 4 && looked < 9; looked++) {
      if (at.alive && at.bud !== "spent" && at.bud !== "dead") {
        woken.add(at.id);
        found++;
      }
      at = at.parent === null ? undefined : byId.get(at.parent);
    }
  }
  const tooMuch = Math.max(0, before.rootEnergy - 0.25);

  for (const n of nodes.slice()) {
    if (!n.alive || n.bud === "spent" || n.bud === "dead") continue;
    const random = luck(before.seed, year, n.id);
    const s = sun.get(n.id)!;
    const rank = order.get(n.id)!;
    const tip = !kids.has(n.id);
    const around = n.id * TURN + random();
    if (woken.has(n.id)) {
      shoot(n, tip ? bend(n.direction, 0.3, around) : bend(n.direction, 0.75, around), tip ? "main" : "side", 6 + Math.floor(random() * 4), 0.16, random);
    } else if (tip) {
      if (s < 0.05 && year > 3) {
        n.bud = "dead";
        continue;
      }
      const lead = [5.2, 5.4, 3.4, 1.8, 1][Math.min(rank, 4)]!;
      const slow = rank === 0 ? Math.max(0.25, 1.3 - year * 0.14) : Math.max(0.3, 1.1 - woodAge(before, n) * 0.1 - year * 0.05);
      const pieces = Math.round(lead * slow * (0.45 + 0.4 * n.direction[1] + 0.5 * s) * (0.8 + random() * 0.5));
      if (pieces > 0) shoot(n, unit([n.direction[0], n.direction[1] + (rank === 0 ? 0.5 : 0.07), n.direction[2]]), "main", pieces, rank === 0 ? 0.12 : 0.045, random);
    } else if (woodAge(before, n) === 1 && n.position[1] > 0.62) {
      const wakes = [0.62, 0.36, 0.2, 0.05, 0][Math.min(rank, 4)]! * (0.35 + 0.9 * s);
      if (random() < wakes) {
        const pieces = Math.max(1, Math.round(([5.5, 3, 1.6, 1][Math.min(rank, 3)]!) * (0.5 + 0.6 * s) * (0.7 + random() * 0.6)));
        shoot(n, bend(n.direction, rank === 0 ? 0.95 : 0.8, around), "side", pieces, 0.05, random);
      } else n.bud = "dormant";
    } else {
      n.bud = "dormant";
      // Too much taken off at once: old wood throws straight-up shoots.
      if (tooMuch > 0 && rank <= 2 && random() < Math.min(0.12, tooMuch * 0.5)) {
        shoot(n, unit([n.direction[0] * 0.3, 1, n.direction[2] * 0.3]), "side", 7 + Math.floor(random() * 5), 0.3, random);
      }
    }
  }

  // Thickness: a branch is as thick as all it carries, put together.
  const load = new Map<number, number>();
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]!;
    const own = Math.max(load.get(n.id) ?? 0, PARAMS.twigRadius ** PARAMS.pipePower);
    n.radius = Math.max(n.radius, own ** (1 / PARAMS.pipePower));
    if (n.parent !== null) load.set(n.parent, (load.get(n.parent) ?? 0) + own + (n.axis === "main" ? 2e-7 : 0));
  }
  return { ...before, year, nextId, rootEnergy: 0, nodes };
}

export const standIn: ViewEngine = {
  standIn: true,
  makeTree(seed) {
    let tree: Tree = {
      engine: "stand-in", seed, shape: "one-trunk", year: 0, params: PARAMS, walls: [], rootEnergy: 0, nextId: 1, pastCuts: [],
      nodes: [{
        id: 0, parent: null, position: [0, 0, 0], direction: [0, 1, 0], axis: "main", yearMade: 1,
        radius: PARAMS.twigRadius, alive: true, bud: "active",
      }],
    };
    for (let i = 0; i < YEARS; i++) tree = season(tree);
    return tree;
  },
  cut(tree, cuts: readonly Cut[]) {
    const after = makeCuts(tree, cuts);
    return { ...after, rootEnergy: tree.rootEnergy + removedShare(tree, after) };
  },
  grow(tree, seasons) {
    for (let i = 0; i < seasons; i++) tree = season(tree);
    return tree;
  },
  light,
  fruit(tree, sun) {
    return tree.nodes
      .filter((n) => isYoungWood(tree, n) && woodAge(tree, n) >= 2 && (sun.get(n.id) ?? 0) >= 0.3 && luck(tree.seed, 0, n.id)() < 0.3)
      .map((n) => n.id);
  },
};
