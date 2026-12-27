import { BUD_STATES, FORMAT_VERSION, SHAPES } from "./contract.ts";
import type { CutsFile, GrowParams, Seed, Shape, Tree, TreeFile, TreeStamp, Vec3 } from "./contract.ts";

/** Checks for anything that comes from a file, the command line or a link. They throw a plain sentence. */

type Obj = Record<string, unknown>;

const SMALL = 1e-6;
/** Most years one command may grow, so a typo can't run forever. */
export const MAX_YEARS = 60;

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isWhole = (v: unknown, min = 0): v is number => Number.isSafeInteger(v) && (v as number) >= min;
const isNums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(isNum);

function onlyKeys(o: Obj, allowed: readonly string[], where: string) {
  for (const k of Object.keys(o)) need(allowed.includes(k), `${where}: unknown field "${k}"`);
}

export function checkSeed(v: unknown): Seed {
  need(isWhole(v) && v <= 0xffffffff, "seed must be a whole number from 0 to 4294967295");
  return v;
}

export function checkShape(v: unknown): Shape {
  need((SHAPES as readonly unknown[]).includes(v), `shape must be one of: ${SHAPES.join(", ")}`);
  return v as Shape;
}

export function checkYears(v: unknown): number {
  need(isWhole(v, 1) && v <= MAX_YEARS, `years must be a whole number from 1 to ${MAX_YEARS}`);
  return v;
}

/** Least and most of each growth number. Wide, but outside them the program can hang or run out of memory. */
const PARAM_LIMITS = {
  alpha: [0, 10], lambda: [0, 1], internodeLength: [0.02, 0.15], voxelSize: [0.05, 1], shadeStrength: [0, 10],
  shadeFalloff: [1, 20], shadeDepth: [0, 2], branchAngle: [0, 3.2], lightPull: [0, 5], upPull: [0, 5],
  twigRadius: [0.0005, 0.02], pipePower: [1, 6], shedBelow: [0, 10], rootShare: [0, 1],
} satisfies Record<keyof GrowParams, [number, number]>;
const PARAM_KEYS = Object.keys(PARAM_LIMITS);

export function checkSomeParams(v: unknown): Partial<GrowParams> {
  need(isObj(v), "params must be an object");
  onlyKeys(v, PARAM_KEYS, "params");
  for (const [k, [least, most]] of Object.entries(PARAM_LIMITS)) {
    const n = v[k];
    need(n === undefined || (isNum(n) && n >= least && n <= most), `params.${k} must be a number from ${least} to ${most}`);
  }
  return v as Partial<GrowParams>;
}

function checkEnvelope(v: unknown, format: string, body: string[]): Obj {
  need(isObj(v) && v.format === format, `not a ${format} file`);
  need(v.version === FORMAT_VERSION, `${format}: version must be ${FORMAT_VERSION}`);
  onlyKeys(v, ["format", "version", ...body], format);
  return v;
}

const STAMP_KEYS = ["engine", "seed", "shape", "year", "nextId"] as const satisfies (keyof TreeStamp)[];

/** Stops cuts chosen on one tree from landing on another. */
export function checkSameTree(stamp: TreeStamp, tree: Tree): void {
  for (const k of STAMP_KEYS) {
    need(stamp[k] === tree[k], `these cuts are for another tree: ${k} is ${stamp[k]}, but this tree has ${tree[k]}`);
  }
}

export function checkCutsFile(v: unknown): CutsFile {
  const file = checkEnvelope(v, "cut-here/cuts", ["for", "cuts"]);
  const stamp = file.for;
  need(isObj(stamp), "cuts: \"for\" must say which tree they are for");
  onlyKeys(stamp, STAMP_KEYS, "for");
  for (const k of STAMP_KEYS) need(k in stamp, `for: is missing ${k}`);
  need(Array.isArray(file.cuts), "cuts must be a list");
  file.cuts.forEach((c: unknown, i) => {
    need(isObj(c), `cut ${i}: must be an object`);
    onlyKeys(c, ["node", "kind"], `cut ${i}`);
    need(isWhole(c.node), `cut ${i}: node must be a node id`);
    need(c.kind === "thin" || c.kind === "head", `cut ${i}: kind must be thin or head`);
  });
  return v as CutsFile;
}

const TREE_KEYS = ["engine", "seed", "shape", "year", "params", "walls", "rootEnergy", "nextId", "pastCuts", "nodes"];
const NODE_KEYS = ["id", "parent", "position", "direction", "axis", "yearMade", "radius", "alive", "bud"];

export function checkTreeFile(v: unknown): TreeFile {
  const t = checkEnvelope(v, "cut-here/tree", ["tree"]).tree;
  need(isObj(t), "tree must be an object");
  onlyKeys(t, TREE_KEYS, "tree");
  need(typeof t.engine === "string" && t.engine, "tree.engine must be a name");
  checkSeed(t.seed);
  checkShape(t.shape);
  const year = t.year;
  need(isWhole(year, 1), "tree.year must be 1 or more");
  checkSomeParams(t.params);
  for (const k of PARAM_KEYS) need(k in (t.params as Obj), `tree.params is missing ${k}`);
  need(isNum(t.rootEnergy) && t.rootEnergy >= 0, "tree.rootEnergy must be 0 or more");
  const nextId = t.nextId;
  need(isWhole(nextId, 1), "tree.nextId must be 1 or more");

  need(Array.isArray(t.walls), "tree.walls must be a list");
  t.walls.forEach((w: unknown, i) => {
    need(isObj(w) && isNums(w.from, 2) && isNums(w.to, 2) && isNum(w.height) && w.height > 0, `wall ${i}: bad shape`);
    onlyKeys(w, ["from", "to", "height"], `wall ${i}`);
  });

  need(Array.isArray(t.nodes) && t.nodes.length > 0, "tree.nodes must be a list with at least one node");
  const seen = new Map<number, { position: Vec3; yearMade: number; alive: boolean }>();
  const hasMain = new Set<number>();
  t.nodes.forEach((n: unknown, i) => {
    need(isObj(n) && isWhole(n.id), `node at place ${i}: needs an id`);
    const at = `node ${n.id}`;
    onlyKeys(n, NODE_KEYS, at);
    need(!seen.has(n.id), `${at}: id used twice`);
    need(n.id < nextId, `${at}: id must be below nextId`);
    need(isNums(n.position, 3) && isNums(n.direction, 3), `${at}: position and direction must be [x, y, z]`);
    need(n.axis === "main" || n.axis === "side", `${at}: axis must be main or side`);
    need(isWhole(n.yearMade, 1) && n.yearMade <= year, `${at}: yearMade must be from 1 to the tree's year`);
    need(isNum(n.radius) && n.radius > 0, `${at}: radius must be above 0`);
    need(typeof n.alive === "boolean", `${at}: alive must be true or false`);
    need((BUD_STATES as readonly unknown[]).includes(n.bud), `${at}: bud must be one of: ${BUD_STATES.join(", ")}`);
    need(n.alive || n.bud === "spent" || n.bud === "dead", `${at}: dead wood can't have a live bud`);

    const position = n.position as Vec3;
    let expected: Vec3 = [0, 1, 0];
    if (i === 0) {
      need(n.parent === null && n.axis === "main", `${at}: the first node has no parent and is main`);
      need(position.every((x) => x === 0), `${at}: the first node must be at [0, 0, 0]`);
    } else {
      need(isWhole(n.parent), `${at}: only the first node can have no parent`);
      const parent = seen.get(n.parent);
      need(parent, `${at}: its parent ${n.parent} must come before it`);
      need(n.yearMade >= parent.yearMade, `${at}: older than its parent`);
      need(parent.alive || !n.alive, `${at}: alive but its parent is dead`);
      if (n.axis === "main") {
        need(!hasMain.has(n.parent), `node ${n.parent}: has two main children`);
        hasMain.add(n.parent);
      }
      const d = position.map((x, k) => x - parent.position[k]!) as Vec3;
      const length = Math.hypot(...d);
      need(length > SMALL, `${at}: has no length`);
      expected = d.map((x) => x / length) as Vec3;
    }
    const off = Math.hypot(...(n.direction as Vec3).map((x, k) => x - expected[k]!));
    need(off < SMALL, `${at}: direction doesn't match its position`);
    seen.set(n.id, { position, yearMade: n.yearMade, alive: n.alive });
  });

  need(Array.isArray(t.pastCuts), "tree.pastCuts must be a list");
  t.pastCuts.forEach((c: unknown, i) => {
    need(isObj(c), `past cut ${i}: must be an object`);
    onlyKeys(c, ["node", "kind", "at", "year", "radius", "length"], `past cut ${i}`);
    need(isNum(c.radius) && c.radius > 0 && isNum(c.length) && c.length >= 0, `past cut ${i}: bad radius or length`);
    need((c.kind === "thin" || c.kind === "head") && isWhole(c.year, 1) && c.year <= year, `past cut ${i}: bad kind or year`);
    need(isWhole(c.node) && c.node < nextId && isWhole(c.at) && c.at < nextId, `past cut ${i}: unknown node`);
  });
  return v as TreeFile;
}
