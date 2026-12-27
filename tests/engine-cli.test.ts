import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkTreeFile } from "../src/check.ts";
import { liveLength, removedShare, SHAPES, woodAge } from "../src/contract.ts";
import type { Cut, Tree } from "../src/contract.ts";

const dir = mkdtempSync(join(tmpdir(), "cuthere-"));
let files = 0;
function save(data: unknown): string {
  const path = join(dir, `${files++}.json`);
  writeFileSync(path, JSON.stringify(data));
  return path;
}
function engine(args: string[], input?: string) {
  return spawnSync(process.execPath, ["cli/engine.ts", ...args], { encoding: "utf8", input, maxBuffer: 2 ** 28 });
}
/** Runs a command and checks what it printed against the contract. */
function tree(args: string[], input?: string): Tree {
  const r = engine(args, input);
  expect(r.stderr).toBe("");
  expect(r.status).toBe(0);
  return checkTreeFile(JSON.parse(r.stdout)).tree;
}
const fileOf = (t: Tree) => ({ format: "cut-here/tree", version: 1, tree: t });
const stamp = ({ engine, seed, shape, year, nextId }: Tree) => ({ engine, seed, shape, year, nextId });
const cutsOf = (t: Tree, cuts: Cut[]) => save({ format: "cut-here/cuts", version: 1, for: stamp(t), cuts });
const growArgs = ["grow", "--seed", "7", "--shape", "open-center", "--years", "6"];

/** Every id beyond `id`, worked out without the engine. */
function beyond(t: Tree, id: number): number[] {
  return t.nodes.filter((n) => n.parent === id).flatMap((n) => [n.id, ...beyond(t, n.id)]);
}

describe("each command prints a tree that matches the contract", () => {
  test.each(SHAPES)("grow %s", (shape) => {
    const t = tree(["grow", "--seed", "7", "--shape", shape, "--years", "5"]);
    expect(t).toMatchObject({ seed: 7, shape, year: 5 });
    expect(t.walls.length > 0).toBe(shape === "leaning");
    expect(Math.min(...t.nodes.map((n) => woodAge(t, n)))).toBe(1);
  });

  test("same seed, same bytes. Another seed, another tree", () => {
    expect(engine(growArgs).stdout).toBe(engine(growArgs).stdout);
    expect(engine(growArgs).stdout).not.toBe(engine(growArgs.map((a) => (a === "7" ? "8" : a))).stdout);
  });

  test("thin takes the whole branch, head keeps the node", () => {
    const before = tree(growArgs);
    const path = save(fileOf(before));
    const side = before.nodes.find((n) => n.axis === "side" && beyond(before, n.id).length > 2)!;
    const ids = before.nodes.map((n) => n.id);

    const thin = tree(["cut", "--tree", path, "--cuts", cutsOf(before, [{ node: side.id, kind: "thin" }])]);
    const thinGone = [side.id, ...beyond(before, side.id)];
    expect(thin.nodes.map((n) => n.id)).toEqual(ids.filter((i) => !thinGone.includes(i)));
    expect(thin.pastCuts).toEqual([{ node: side.id, kind: "thin", at: side.parent, year: 6, radius: side.radius, length: expect.any(Number) }]);
    expect(thin.pastCuts[0]!.length).toBeCloseTo(liveLength(before) - liveLength(thin), 9);

    const head = tree(["cut", "--tree", path, "--cuts", cutsOf(before, [{ node: side.id, kind: "head" }])]);
    expect(head.nodes.map((n) => n.id)).toEqual(ids.filter((i) => !beyond(before, side.id).includes(i)));
    expect(head.nextId).toBe(before.nextId);
  });

  test("the order of the cuts doesn't matter, even one inside another", () => {
    const before = tree(growArgs);
    const path = save(fileOf(before));
    const outer = before.nodes.find((n) => n.axis === "side" && beyond(before, n.id).length > 2)!;
    const inside = beyond(before, outer.id).find((i) => beyond(before, i).length > 0)!;
    const cuts: Cut[] = [{ node: outer.id, kind: "thin" }, { node: inside, kind: "head" }];
    const a = tree(["cut", "--tree", path, "--cuts", cutsOf(before, cuts)]);
    const b = tree(["cut", "--tree", path, "--cuts", cutsOf(before, cuts.toReversed())]);
    expect(a).toEqual(b);
  });

  test("regrow adds years, keeps old wood and changes only the numbers it was given", () => {
    const before = tree(growArgs);
    const args = ["regrow", "--tree", "-", "--seed", "11", "--years", "2", "--params", save({ alpha: 2.5 })];
    const after = tree(args, JSON.stringify(fileOf(before)));
    expect(after.year).toBe(8);
    expect(after.params).toEqual({ ...before.params, alpha: 2.5 });
    expect(after.nodes.length).toBeGreaterThan(before.nodes.length);
    expect(tree(args, JSON.stringify(fileOf(before)))).toEqual(after);
  });
});

test("live wood is still there one winter later", () => {
  const before = tree(growArgs);
  const after = tree(["regrow", "--tree", save(fileOf(before)), "--seed", "11", "--years", "1"]);
  const live = before.nodes.filter((n) => n.alive).map((n) => n.id);
  expect(after.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(live));
});

test("two years at once is the same as one year and then another", () => {
  const start = JSON.stringify(fileOf(tree(growArgs)));
  const step = (input: string, years: string) => engine(["regrow", "--tree", "-", "--seed", "11", "--years", years], input).stdout;
  expect(step(step(start, "1"), "1")).toBe(step(start, "2"));
});

test("grow takes growth numbers too", () => {
  const t = tree([...growArgs, "--params", save({ lambda: 0.46 })]);
  expect(t.params.lambda).toBe(0.46);
});

test("removed wood: live length only, dead wood is free", () => {
  const n = (id: number, parent: number | null, y: number, alive = true) =>
    ({ id, parent, position: [0, y, 0], direction: [0, 1, 0], axis: "main", yearMade: 1, radius: 1, alive, bud: "spent" }) as Tree["nodes"][number];
  const before = { nodes: [n(0, null, 0), n(1, 0, 3), n(2, 1, 4), n(3, 2, 9, false)] };
  expect(liveLength(before)).toBe(4);
  expect(removedShare(before, { nodes: before.nodes.slice(0, 3) })).toBe(0);
  expect(removedShare(before, { nodes: before.nodes.slice(0, 2) })).toBe(0.25);
});

describe("bad input gets a sentence, exit code 1 and no tree", () => {
  const good = tree(growArgs);
  const path = save(fileOf(good));
  const old = save(fileOf({ ...good, engine: "older" }));
  test.each([
    ["no command", []],
    ["unknown command", ["toString"]],
    ["seed too big", ["grow", "--seed", "4294967296", "--shape", "one-trunk", "--years", "3"]],
    ["seed not whole", ["grow", "--seed", "1.5", "--shape", "one-trunk", "--years", "3"]],
    ["unknown shape", ["grow", "--seed", "1", "--shape", "round", "--years", "3"]],
    ["no years", ["grow", "--seed", "1", "--shape", "one-trunk"]],
    ["years too big", ["grow", "--seed", "1", "--shape", "one-trunk", "--years", "61"]],
    ["missing file", ["cut", "--tree", join(dir, "none.json"), "--cuts", cutsOf(good, [])]],
    ["cut on no node", ["cut", "--tree", path, "--cuts", cutsOf(good, [{ node: 999999, kind: "thin" }])]],
    ["thin the trunk", ["cut", "--tree", path, "--cuts", cutsOf(good, [{ node: 0, kind: "thin" }])]],
    ["head the foot", ["cut", "--tree", path, "--cuts", cutsOf(good, [{ node: 0, kind: "head" }])]],
    ["cuts for another tree", ["cut", "--tree", path, "--cuts", cutsOf({ ...good, seed: 8 }, [])]],
    ["tree from another engine", ["regrow", "--tree", old, "--seed", "1", "--years", "1"]],
    ["shade cube of no size", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ voxelSize: 0 })]],
    ["shade cubes too small to finish", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ voxelSize: 0.0001 })]],
    ["shade that reaches too far", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ shadeDepth: 1e9 })]],
    ["pieces as long as a street", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ internodeLength: 100 })]],
    ["pipe rule near zero", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ pipePower: 0.001 })]],
    ["unknown growth number", ["regrow", "--tree", path, "--seed", "1", "--years", "1", "--params", save({ alfa: 2 })]],
  ])("%s", (_name, args) => {
    const r = engine(args);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr.trim()).not.toBe("");
    expect(r.stderr).not.toContain("    at ");
  });
});

describe("the checker catches a broken tree", () => {
  const good = tree(growArgs);
  const breaks: [string, (t: Tree) => void][] = [
    ["child before its parent", (t) => t.nodes.reverse()],
    ["id used twice", (t) => { t.nodes[2]!.id = t.nodes[1]!.id; }],
    ["nextId too low", (t) => { t.nextId = 3; }],
    ["direction is wrong", (t) => { t.nodes[3]!.direction = [1, 0, 0]; }],
    ["live wood on dead wood", (t) => { t.nodes[0]!.alive = false; t.nodes[0]!.bud = "dead"; }],
    ["wood from the future", (t) => { t.nodes.at(-1)!.yearMade = t.year + 1; }],
    ["two main shoots", (t) => { for (const n of t.nodes) n.axis = "main"; }],
    ["missing growth number", (t) => { delete (t.params as Partial<Tree["params"]>).alpha; }],
  ];
  test.each(breaks)("%s", (_name, spoil) => {
    const bad = structuredClone(good);
    spoil(bad);
    expect(() => checkTreeFile(fileOf(bad))).toThrow();
  });
});
