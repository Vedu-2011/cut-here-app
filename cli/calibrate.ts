/**
 * Measures the tree against published numbers and saves what it finds in docs/calibration/.
 *   node cli/calibrate.ts leaf         how much leaf fits the published light zones (80 uncut practice trees)
 *   node cli/calibrate.ts tree         size, leaf area and light inside, on 200 other uncut trees
 *   node cli/calibrate.ts rules        seven published pruning rules, 200 pairs each
 *   node cli/calibrate.ts sensitivity  four fixed ways to prune, with every number moved across its range
 *   node cli/calibrate.ts cuts         what one good cut, one bad cut and no cut do to the light
 *   node cli/calibrate.ts write        puts the saved numbers into docs/CALIBRATION.md
 * It never opens the 240 test trees: it reads only the practice list, and its own seeds start at 10000 and 20000.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { isYoungWood, liveLength, removedShare, SHAPES, woodAge } from "../src/contract.ts";
import type { Shape, Tree, TreeNode, Vec3 } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { LEAF, light } from "../src/engine/light.ts";
import type { Leaf } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { minus, size } from "../src/engine/math.ts";
import { GOOD_LIGHT } from "../src/engine/score.ts";
import { RULES } from "../src/engine/season.ts";
import { branchLight, childrenOf, headEveryShoot, mean, randomCuts, simpleRule } from "./plans.ts";
import { writeTables } from "./calibration-tables.ts";

const WORKERS = 4;
const FOLDER = new URL("../docs/calibration/", import.meta.url);
/** The same number of rays as the judge in bench/score.py. */
const FINE = 256;
/** Vermont's middle zone starts here, and "dark" is under GOOD_LIGHT. */
const BRIGHT = 0.6;

type Seeded = { seed: number; shape: Shape; years: number };
/** 200 trees of our own, 6 to 10 years old like the practice trees, all four shapes. */
const own = (from: number, many = 200): Seeded[] =>
  Array.from({ length: many }, (_, i) => ({ seed: from + i, shape: SHAPES[i % 4]!, years: 6 + (Math.floor(i / 4) % 5) }));
const practice = (): Seeded[] => JSON.parse(readFileSync(new URL("../bench/split.json", import.meta.url), "utf8")).practice;
const plant = (t: Seeded) => grow(t.seed, t.shape, t.years);

/** Share of the leaves in bright (over 60%), middle and dark (under 30%) light. Leaves sit evenly on young wood, so pieces stand for leaves. */
function zones(tree: Tree, leaf: Leaf, rays = FINE): [number, number, number] {
  const sun = [...light(tree, leaf, rays).values()];
  const share = (is: (x: number) => boolean) => sun.filter(is).length / sun.length;
  return [share((x) => x > BRIGHT), share((x) => x <= BRIGHT && x >= GOOD_LIGHT), share((x) => x < GOOD_LIGHT)];
}

// ---------------------------------------------------------------- leaf

const LEAF_STEPS = Array.from({ length: 18 }, (_, i) => Math.round((0.05 + 0.025 * i) * 1000) / 1000);
const leafJob = (t: Seeded) => {
  const tree = plant(t);
  return { shape: t.shape, zones: LEAF_STEPS.map((leafAreaPerMeter) => zones(tree, { ...LEAF, leafAreaPerMeter })) };
};

// ---------------------------------------------------------------- tree

/** Light at any points in the air: each gets a 1 mm live twig of its own, on a foot too thin to block anything. */
function lightAt(tree: Tree, points: Vec3[]): number[] {
  const extra: TreeNode[] = [];
  points.forEach((p, i) => {
    const blank = { direction: [0, 1, 0] as Vec3, yearMade: tree.year, radius: 0, bud: "dead" as const };
    extra.push({ ...blank, id: tree.nextId + 2 * i, parent: 0, position: [p[0], p[1] - 0.001, p[2]], axis: "side", alive: false });
    extra.push({ ...blank, id: tree.nextId + 2 * i + 1, parent: tree.nextId + 2 * i, position: p, axis: "main", alive: true });
  });
  const sun = light({ ...tree, nodes: [...tree.nodes, ...extra] }, LEAF, FINE);
  return points.map((_, i) => sun.get(tree.nextId + 2 * i + 1)!);
}

/** Area of the outline around these points on the ground. */
function footprint(points: [number, number][]): number {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (a: number[], b: number[], c: number[]) => (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  const edge = [...half(p), ...half([...p].reverse())];
  return Math.abs(edge.reduce((sum, a, i) => sum + a[0] * edge[(i + 1) % edge.length]![1] - edge[(i + 1) % edge.length]![0] * a[1], 0)) / 2;
}

const FEET = 0.3048;
const treeJob = (t: Seeded) => {
  const tree = plant(t);
  const at = new Map(tree.nodes.map((n) => [n.id, n]));
  const young = [0, 0, 0];
  let shoots = 0;
  for (const n of tree.nodes) {
    if (!isYoungWood(tree, n) || n.parent === null) continue;
    young[woodAge(tree, n) - 1]! += size(minus(n.position, at.get(n.parent)!.position));
    if (n.yearMade === tree.year && !(at.get(n.parent)!.yearMade === tree.year && n.axis === "main")) shoots++;
  }
  const live = tree.nodes.filter((n) => n.alive);
  const height = Math.max(...live.map((n) => n.position[1]));
  const leaves = LEAF.leafAreaPerMeter * (young[0]! + young[1]! + young[2]!);
  const ground = footprint(live.map((n) => [n.position[0], n.position[2]]));
  // How bright it is 2 and 4 feet in from the edge, from 8 sides, a third of the way up.
  const middle = [mean(live.map((n) => n.position[0])), mean(live.map((n) => n.position[2]))] as const;
  const level = height / 3;
  const band = live.filter((n) => Math.abs(n.position[1] - level) < 0.3);
  const inside = (feet: number) => {
    const points: Vec3[] = [];
    for (let k = 0; k < 8; k++) {
      const way = [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as const;
      const out = Math.max(0, ...band.map((n) => {
        const x = n.position[0] - middle[0], z = n.position[2] - middle[1];
        const along = x * way[0] + z * way[1];
        return Math.abs(x * way[1] - z * way[0]) < 0.41 * along ? along : 0;
      }));
      const r = out - feet * FEET;
      if (r >= 0) points.push([middle[0] + way[0] * r, level, middle[1] + way[1] * r]);
    }
    return points.length ? mean(lightAt(tree, points)) : null;
  };
  const sun = light(tree, LEAF, FINE);
  const lowest = live.filter((n) => sun.has(n.id)).sort((a, b) => a.position[1] - b.position[1]);
  const [bright, half, dark] = zones(tree, LEAF);
  return {
    shape: t.shape, years: t.years, height, spread: 2 * Math.sqrt(ground / Math.PI), leaves, ground, lai: leaves / ground,
    newShoot: (100 * young[0]!) / shoots, olderLeaf: (young[1]! + young[2]!) / (young[0]! + young[1]! + young[2]!),
    bright, half, dark, in2: inside(2), in4: inside(4),
    center: mean(lightAt(tree, [[middle[0] + 0.15, height / 2, middle[1]], [middle[0] - 0.15, height / 2, middle[1]], [middle[0], height / 2, middle[1] + 0.15], [middle[0], height / 2, middle[1] - 0.15]])),
    low: mean(lowest.slice(0, Math.ceil(lowest.length / 5)).map((n) => sun.get(n.id)!)),
  };
};

// ---------------------------------------------------------------- rules

/** 1 when both lists rise together, -1 when one rises as the other falls. Ties share a place. */
function together(a: number[], b: number[]): number {
  const places = (list: number[]) => {
    const order = list.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
    const out = Array<number>(list.length);
    for (let i = 0; i < order.length; ) {
      let j = i;
      while (j < order.length && order[j]![0] === order[i]![0]) j++;
      for (let k = i; k < j; k++) out[order[k]![1]] = (i + j) / 2;
      i = j;
    }
    return out;
  };
  const x = places(a), y = places(b), mx = mean(x), my = mean(y);
  let xy = 0, xx = 0, yy = 0;
  x.forEach((v, i) => { xy += (v - mx) * (y[i]! - my); xx += (v - mx) ** 2; yy += (y[i]! - my) ** 2; });
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}

/** How two lists go together once what both share with a third is taken out. */
function apart(a: number[], b: number[], held: number[]): number {
  const ab = together(a, b), ah = together(a, held), bh = together(b, held);
  return (ab - ah * bh) / Math.sqrt((1 - ah * ah) * (1 - bh * bh));
}

/** A shoot this long, in cm, counts as strong. The mean long shoot in Stephan 2007 is 15 to 21 cm. */
const STRONG = 15;
const ruleJob = (t: Seeded) => {
  const tree = plant(t);
  const at = new Map(tree.nodes.map((n) => [n.id, n]));
  const kids = childrenOf(tree);
  const next = (x: Tree, years = 1) => regrow(x, { seed: 9, years });
  const uncut = next(tree);
  const four = (id: number) => {
    const ids = [id];
    for (let n = at.get(id)!; ids.length < 4 && n.parent !== null; ids.push(n.id)) n = at.get(n.parent)!;
    return ids;
  };
  /** New shoots that start on these pieces, how many of them are strong, and all the new wood they made, in cm. */
  const from = (after: Tree, ids: number[]) => {
    const place = new Map(after.nodes.map((n) => [n.id, n]));
    const mine = new Set(ids), grown = new Set<number>();
    /** How long the shoot is up to this piece, without its side shoots (new shoots have none). */
    const long = new Map<number, number>();
    let shoots = 0, strong = 0, cm = 0;
    for (const n of after.nodes) {
      if (n.id < tree.nextId || n.parent === null || !(mine.has(n.parent) || grown.has(n.parent))) continue;
      if (mine.has(n.parent)) shoots++;
      grown.add(n.id);
      const piece = 100 * size(minus(n.position, place.get(n.parent)!.position));
      const before = long.get(n.parent) ?? 0;
      long.set(n.id, before + piece);
      if (before < STRONG && before + piece >= STRONG) strong++;
      cm += piece;
    }
    return { shoots, strong, cm };
  };
  /** Every piece of the same summer's shoot, from here down. */
  const down = (id: number) => {
    const ids = [id];
    for (let n = at.get(id)!; n.axis === "main" && at.get(n.parent!)!.yearMade === tree.year; ids.push(n.id)) n = at.get(n.parent!)!;
    return ids;
  };
  // Headed: high on a long shoot from last summer, six or more of its pieces left below the cut. Thinned: branches that start on young wood, so both cuts sit among fresh buds.
  const middles = tree.nodes.filter((n) => n.yearMade === tree.year && n.parent !== null && kids.has(n.id) && down(n.id).length === 6).slice(0, 5).map((n) => n.id);
  const sides = tree.nodes.filter((n) => n.axis === "side" && n.alive);
  const thinned = sides.filter((n) => isYoungWood(tree, at.get(n.parent!)!)).filter((_, i) => i % 7 === 0).slice(0, 5);
  const headed = middles.map((id) => ({ after: from(next(cut(tree, id, "head")), down(id)), before: from(uncut, down(id)) }));
  const off = thinned.map((n) => ({ after: from(next(cut(tree, n.id, "thin")), four(n.parent!)), before: from(uncut, four(n.parent!)) }));

  const tips = tree.nodes.filter((n) => n.alive && !kids.has(n.id) && n.bud !== "dead");
  const grew = tips.map((n) => from(uncut, [n.id]).cm);
  const beyond = sides.map((n) => {
    const all = new Set([n.id]);
    for (const m of tree.nodes) if (m.parent !== null && all.has(m.parent)) all.add(m.id);
    return from(uncut, [...all]).cm;
  });
  const up = tips.map((n) => n.direction[1]), height = tips.map((n) => n.position[1]), close = tips.map((n) => -Math.hypot(n.position[0], n.position[2]));
  const radius = sides.map((n) => n.radius), isTip = new Set(tips.map((n) => n.id));
  const ends = sides.map((n) => {
    let count = 0;
    const todo = [n.id];
    for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
      if (isTip.has(id)) count++;
      todo.push(...(kids.get(id) ?? []));
    }
    return count;
  });
  const hard = liveLength(next(randomCuts(tree, 31), 3)) / liveLength(next(tree, 3));
  return {
    headShoots: headed.length ? mean(headed.map((x) => x.after.shoots)) : null, uncutShoots: headed.length ? mean(headed.map((x) => x.before.shoots)) : null,
    headStrong: headed.length ? mean(headed.map((x) => x.after.strong)) : null, uncutStrong: headed.length ? mean(headed.map((x) => x.before.strong)) : null,
    headCm: headed.length ? mean(headed.map((x) => x.after.cm)) : null, uncutHeadCm: headed.length ? mean(headed.map((x) => x.before.cm)) : null,
    thinCm: off.length ? mean(off.map((x) => x.after.cm)) : null, uncutThinCm: off.length ? mean(off.map((x) => x.before.cm)) : null,
    steep: together(up, grew), high: together(height, grew), near: together(close, grew), thick: together(radius, beyond), hard,
    // The same with one other thing held equal: height for steepness, steepness for the next two, the number of tips for thickness.
    steepOnly: apart(up, grew, height), highOnly: apart(height, grew, up), nearOnly: apart(close, grew, up), thickOnly: apart(radius, beyond, ends),
  };
};

// ---------------------------------------------------------------- sensitivity

type Change = { name: string; leaf?: Partial<Leaf>; rules?: Partial<typeof RULES>; good?: number };
/** Leaves on 1 year old wood against 2 and 3 year old wood, so that the older wood carries this share of them (it is about half of the young wood). */
const older = (share: number): Leaf["byAge"] => [2 * (1 - share), 2 * share, 2 * share];
/** Each number at both ends of its published range. The guesses are halved and doubled. */
export const CHANGES: Change[] = [
  { name: "as set" },
  { name: "leaf area per meter: 0.09", leaf: { leafAreaPerMeter: 0.09 } },
  { name: "leaf area per meter: 0.13 (canopy k 0.25)", leaf: { leafAreaPerMeter: 0.13 } },
  { name: "leaf area per meter: 0.2", leaf: { leafAreaPerMeter: 0.2 } },
  { name: "leaf area per meter: 0.35 (canopy k 0.68)", leaf: { leafAreaPerMeter: 0.35 } },
  { name: "leaf area per meter: 0.5 (canopy k 0.95)", leaf: { leafAreaPerMeter: 0.5 } },
  { name: "older wood carries 30% of the leaves", leaf: { byAge: older(0.3) } },
  { name: "older wood carries 60% of the leaves", leaf: { byAge: older(0.6) } },
  { name: "leaves reach 4 cm", leaf: { leafReach: 0.04 } },
  { name: "leaves reach 14 cm", leaf: { leafReach: 0.14 } },
  { name: "light mark 20%", good: 0.2 },
  { name: "upright pull 0.56 (Tromp 1968, 1966 with fruit)", rules: { upright: 0.56 } },
  { name: "upright pull 1.67 (Tromp 1968, 1966 without fruit)", rules: { upright: 1.67 } },
  { name: "wounds close 9 mm a year", rules: { woundCloses: 0.009 } },
  { name: "water sprouts from 30% off", rules: { tooMuch: 0.3 } },
  { name: "water sprouts from 20% off", rules: { tooMuch: 0.2 } },
  { name: "a heading cut gives about 3 strong shoots, not 4 (lessPerPiece 0.7)", rules: { lessPerPiece: 0.7 } },
  ...(["tipHold", "sleeping", "sproutChance", "sproutPull", "woundLoss", "rubLoss", "deadFalls"] as const).flatMap((key) => [0.5, 2].map((times) => {
    const value = key === "sproutPull" ? RULES[key] * times : Math.min(1, RULES[key] * times); // the others are shares
    return { name: `guess ${key}: ${value}`, rules: { [key]: value } };
  })),
];
export const PLANS = ["none", "random", "simple", "headAll"] as const;
/** The guesses are only tried on this many trees, to keep the run short. */
const FEWER = 80;
const sensitivityJob = (t: Seeded, i: number) => {
  const tree = plant(t);
  // The cuts are picked once, on the tree as set. Only what comes after moves.
  const cutTrees = { none: tree, random: randomCuts(tree, 5), simple: simpleRule(tree, light(tree)), headAll: cut(tree, headEveryShoot(tree)) };
  const asSet = PLANS.map((plan) => regrow(cutTrees[plan], { seed: 77, years: 1 }));
  const as = (change: Change, years: number) => {
    const before = { ...RULES };
    Object.assign(RULES, change.rules);
    const out = PLANS.map((plan, i) => {
      const grown = change.rules || years > 1 ? regrow(cutTrees[plan], { seed: 77, years }) : asSet[i]!;
      const sun = [...light(grown, { ...LEAF, ...change.leaf }).values()];
      const lit = sun.filter((x) => x >= (change.good ?? GOOD_LIGHT)).length;
      return [lit / sun.length, lit];
    });
    Object.assign(RULES, before);
    return out;
  };
  return { next: CHANGES.map((c) => (i >= FEWER && c.name.startsWith("guess") ? null : as(c, 1))), third: as(CHANGES[0]!, 3), off: PLANS.map((p) => removedShare(tree, cutTrees[p])) };
};

// ---------------------------------------------------------------- cuts

/** Vermont's page 6 has much less shade in small trees. This leaf amount gives about that (docs/CALIBRATION.md). */
export const FEWER_LEAVES = 0.15;
/** The trees on the page, then 45 more of the same shape and age. */
const DENSE: Seeded[] = [48, 31, 49, 57, 3, ...Array.from({ length: 45 }, (_, i) => 10_000 + i)].map((seed) => ({ seed, shape: "neglected", years: 9 }));
const cutJob = (t: Seeded) => {
  const tree = plant(t);
  const at = new Map(tree.nodes.map((n) => [n.id, n]));
  const kids = childrenOf(tree);
  const m = marks(tree);
  const dark = branchLight(tree, light(tree));
  const off = (id: number) => removedShare(tree, cut(tree, id, "thin"));
  const marked = [...new Set([...m.rubbing, ...m.inward, ...m.upright])];
  // Good: the biggest marked branch that is less than a quarter of the tree. Small: the darkest marked one.
  const good = marked.filter((id) => off(id) <= RULES.tooMuch).sort((a, b) => off(b) - off(a) || a - b)[0];
  const small = [...marked].sort((a, b) => dark(a) - dark(b) || a - b)[0];
  // Bad: the thickest side branch, cut off halfway along, which leaves a stub.
  const thick = tree.nodes.filter((n) => n.axis === "side" && n.alive).sort((a, b) => b.radius - a.radius || a.id - b.id)[0]!;
  const line = [thick.id];
  for (let id: number | undefined = thick.id; id !== undefined; ) {
    id = kids.get(id)?.find((k) => at.get(k)!.axis === "main" && at.get(k)!.alive);
    if (id !== undefined) line.push(id);
  }
  const bad = line[Math.floor((line.length - 1) / 2)]!;
  const look = (x: Tree, leaf: Leaf) => {
    const all = [1, 2, 3, 4, 5].map((k) => [...light(regrow(x, { seed: 500 + k, years: 1 }), leaf, FINE).values()]);
    return {
      light: mean(all.map(mean)), share: mean(all.map((s) => s.filter((v) => v >= GOOD_LIGHT).length / s.length)),
      lit: mean(all.map((s) => s.filter((v) => v >= GOOD_LIGHT).length)),
    };
  };
  const now = (x: Tree) => {
    const s = [...light(x, LEAF, FINE).values()];
    return { light: mean(s), share: s.filter((v) => v >= GOOD_LIGHT).length / s.length, lit: s.filter((v) => v >= GOOD_LIGHT).length };
  };
  const one = (x: Tree) => ({ off: removedShare(tree, x), now: now(x), next: look(x, LEAF), fewer: look(x, { ...LEAF, leafAreaPerMeter: FEWER_LEAVES }) });
  return {
    seed: t.seed, none: one(tree), good: good === undefined ? null : one(cut(tree, good, "thin")),
    small: small === undefined ? null : one(cut(tree, small, "thin")), bad: one(cut(tree, bad, "head")),
  };
};

// ---------------------------------------------------------------- running it

const JOBS = {
  leaf: { trees: practice, run: leafJob },
  tree: { trees: () => own(10_000), run: treeJob },
  rules: { trees: () => own(20_000), run: ruleJob },
  sensitivity: { trees: () => own(10_000), run: sensitivityJob },
  cuts: { trees: () => DENSE, run: cutJob },
};
export type Results = { [K in keyof typeof JOBS]: ReturnType<(typeof JOBS)[K]["run"]>[] };
const isJob = (name: string | undefined): name is keyof typeof JOBS => name !== undefined && name in JOBS;

if (!isMainThread && isJob(workerData?.job)) {
  const { trees, run } = JOBS[workerData.job as keyof typeof JOBS];
  parentPort!.postMessage(trees().map((t, i) => (i % WORKERS === workerData.w ? [i, run(t, i)] : null)).filter((x) => x !== null));
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const job = process.argv[2];
  if (job === "write") writeTables();
  else if (isJob(job)) {
    const parts = await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise<[number, unknown][]>((done, fail) => {
      new Worker(fileURLToPath(import.meta.url), { workerData: { w, job } }).on("message", done).on("error", fail);
    })));
    const rows = parts.flat().sort((a, b) => a[0] - b[0]).map(([, row]) => row);
    const short = (_: string, v: unknown) => (typeof v === "number" ? Math.round(v * 1e5) / 1e5 : v);
    mkdirSync(FOLDER, { recursive: true });
    const head = { job, leaf: LEAF, rules: RULES, ...(job === "leaf" ? { steps: LEAF_STEPS } : {}), ...(job === "sensitivity" ? { plans: PLANS, changes: CHANGES.map((c) => c.name) } : {}) };
    writeFileSync(new URL(`${job}.json`, FOLDER), `{"about": ${JSON.stringify(head)},\n"rows": [\n${rows.map((r) => JSON.stringify(r, short)).join(",\n")}\n]}\n`);
    console.log(`${rows.length} trees saved in docs/calibration/${job}.json`);
  } else console.log("Say which one: leaf, tree, rules, sensitivity, cuts or write.");
}
