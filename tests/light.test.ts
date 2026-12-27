import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { isYoungWood } from "../src/contract.ts";
import { cut, regrow } from "../src/engine/index.ts";
import { LEAF, light, RAYS } from "../src/engine/light.ts";
import { exp } from "../src/engine/math.ts";
import { score } from "../src/engine/score.ts";
import { handmade, mean, orchard } from "./trees.ts";
import type { Piece } from "./trees.ts";

const BARE = { leafAreaPerMeter: 0, leafReach: 0.08 };
const old = { yearMade: 1 };

/** A 2 cm twig, 1 m up, on wood that is too thin and old to matter. */
const twig: Piece[] = [[0, [0, 0.99, 0], { ...old, radius: 1e-7 }], [1, [0, 1.01, 0], { yearMade: 10 }]];

describe("light", () => {
  test("a twig alone gets full sun", () => {
    expect(light(handmade(twig, 10), BARE).get(2)).toBeCloseTo(1, 1);
  });
  test("a long bar over a spot takes the slice of sky it covers", () => {
    // A bar of half width r, d above the spot, hides sin(a) of a level spot's light, where sin(a) = r / d.
    const bar: Piece[] = [[0, [-6, 1.5, 0], { ...old, radius: 1e-7, axis: "side" }], [3, [6, 1.5, 0], { ...old, radius: 0.1 }]];
    expect(1 - light(handmade([...twig, ...bar], 10), BARE, 4096).get(2)!).toBeCloseTo(0.1 / 0.5, 2);
  });
  test("a long high wall right beside a spot takes half the sky", () => {
    const t = handmade(twig, 10);
    t.walls = [{ from: [-500, 0.01], to: [500, 0.01], height: 500 }];
    expect(light(t, BARE, 4096).get(2)).toBeCloseTo(0.5, 2);
  });
  test("a spot in the middle of a ball of leaves gets exp(-k * reach)", () => {
    const [reach, area, long] = [0.08, 0.02, 0.0002];
    const ball: Piece[] = [[0, [1e-4, 1 - long / 2, 0], { ...old, radius: 1e-7, axis: "side" }], [3, [1e-4, 1 + long / 2, 0], { yearMade: 10, radius: 1e-7 }]];
    const k = (0.5 * area) / ((4 / 3) * Math.PI * reach ** 3);
    // The twig's own leaves don't count. Its neighbor sees the twig's leaves, but that isn't asked here.
    expect(light(handmade([...twig, ...ball], 10), { leafAreaPerMeter: area / long, leafReach: reach }).get(2)).toBeCloseTo(Math.exp(-k * reach), 3);
  });
  test("a twig that starts inside a thick limb is measured on the bark, not in the dark", () => {
    const t = handmade([[0, [0, 1, 0], { ...old, radius: 0.1 }], [1, [0, 2, 0], { ...old, radius: 0.1 }], [1, [0.05, 1, 0], { yearMade: 10, axis: "side" }]], 10);
    const got = light(t, BARE).get(3)!;
    expect(got).toBeGreaterThan(0.3);
    expect(got).toBeLessThan(0.7);
  });
  test("every live piece aged 1 to 3 is a spot, and nothing else", () => {
    const t = orchard(4, 9)[2]!;
    expect([...light(t).keys()]).toEqual(t.nodes.filter((n) => isYoungWood(t, n)).map((n) => n.id));
  });
  test("our exp is as good as the built-in one", () => {
    for (const x of [0, -0.001, -0.3, -1, -4.2, -30, -200, 2.5]) expect(exp(x) / Math.exp(x)).toBeCloseTo(1, 12);
  });
});

describe("the harness's light judge", () => {
  test("the leaf numbers are the same", () => {
    const { leafAreaPerMeter, leafReach } = JSON.parse(readFileSync("bench/leafsize.json", "utf8"));
    expect(LEAF).toEqual({ leafAreaPerMeter, leafReach });
  });
  test("both give the same score, but for the few rays the page uses", () => {
    const trees = orchard(8, 8);
    const leaf = { leafAreaPerMeter: 0.2, leafReach: 0.08 };
    const code = `
import json, sys
sys.path.insert(0, "bench")
import score
print(json.dumps([[score.score(t, ${JSON.stringify(leaf)}), [[int(i), float(x)] for i, x in zip(*score.light(t, ${JSON.stringify(leaf)}))]] for t in json.load(sys.stdin)]))`;
    const judge = spawnSync("python3", ["-c", code], { encoding: "utf8", input: JSON.stringify(trees), maxBuffer: 2 ** 28 });
    expect(judge.stderr).toBe("");
    const theirs = JSON.parse(judge.stdout) as [ReturnType<typeof score>, [number, number][]][];
    trees.forEach((t, i) => {
      const [sum, spots] = theirs[i]!;
      const fine = light(t, leaf, 256), quick = score(t, light(t, leaf));
      expect(Object.keys(quick).sort()).toEqual(Object.keys(sum).sort());
      expect(quick.spots).toBe(sum.spots);
      expect([...fine.keys()]).toEqual(spots.map(([id]) => id));
      for (const [id, share] of spots) expect(Math.abs(fine.get(id)! - share)).toBeLessThan(0.05);
      expect(Math.abs(quick.share30 - sum.share30)).toBeLessThan(0.05);
      expect(Math.abs(quick.share20 - sum.share20)).toBeLessThan(0.05);
    });
    expect(RAYS).toBe(64);
  }, 60_000);
});

test("taking off a branch never makes another spot darker that winter", () => {
  for (const t of orchard(4, 8)) {
    const before = light(t);
    for (const n of t.nodes.filter((n) => n.axis === "side").filter((_, i) => i % 20 === 0)) {
      for (const [id, share] of light(cut(t, n.id, "thin"))) expect(share).toBeGreaterThanOrEqual(before.get(id)! - 1e-9);
    }
  }
});

test("heading every shoot makes next summer darker on average", () => {
  const change = orchard(12, 8).map((t) => {
    const kids = new Set(t.nodes.map((n) => n.parent));
    const byId = new Map(t.nodes.map((n) => [n.id, n]));
    const ends = t.nodes.filter((n) => n.yearMade === t.year && !kids.has(n.id));
    const cuts = ends.map((n) => byId.get(byId.get(n.parent!)!.parent!)!).filter((n) => n.yearMade === t.year && n.axis === "main");
    const light1 = (tree: typeof t) => mean([...light(regrow(tree, { seed: 5, years: 1 })).values()]);
    return light1(cut(t, cuts.map((n) => ({ node: n.id, kind: "head" as const })))) - light1(t);
  });
  expect(mean(change)).toBeLessThan(0);
});
