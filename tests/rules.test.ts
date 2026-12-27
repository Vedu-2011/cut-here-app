import { describe, expect, test } from "vitest";
import { liveLength, woodAge } from "../src/contract.ts";
import type { Tree, Vec3 } from "../src/contract.ts";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { rubbing } from "../src/engine/rub.ts";
import { fruit } from "../src/engine/score.ts";
import { RULES } from "../src/engine/season.ts";
import { shadeOf } from "../src/engine/shade.ts";
import { beyond, handmade, mean, newBeyond, orchard, withChanged } from "./trees.ts";
import type { Piece } from "./trees.ts";

/** Smaller rules behind the seven behaviors. Each test here was seen to fail with its rule taken out. */

const nextSummer = (tree: Tree, seed = 9) => regrow(tree, { seed, years: 1 });
const trunkTop = (t: Tree) => {
  let top = t.nodes[0]!;
  for (const n of t.nodes) if (n.axis === "main" && n.parent === top.id) top = n;
  return top.position;
};

describe("cuts", () => {
  test("a limb cut back to bare wood with a live bud lives on, one without a bud dies", () => {
    const limb = (bud: "dormant" | "spent") => {
      // A leafy trunk, and an old bare limb whose leaves are all past the cut.
      const rows: Piece[] = [[0, [0, 0.8, 0], { yearMade: 1, bud: "spent", radius: 0.02 }]];
      for (let k = 1; k < 10; k++) rows.push([k, [0, 0.8 + 0.055 * k, 0], { axis: "main" }]);
      rows.push([1, [0.055, 0.82, 0], { axis: "side", yearMade: 2, bud, radius: 0.008 }]);
      for (let k = 2; k < 8; k++) rows.push([k + 9, [0.055 * k, 0.82, 0], { axis: "main", yearMade: k > 4 ? 8 : 2, bud: k === 7 ? "active" : "spent", radius: 0.006 }]);
      return handmade(rows, 8);
    };
    for (const bud of ["dormant", "spent"] as const) {
      const t = limb(bud);
      expect([t.nodes[11]!.axis, t.nodes[13]!.yearMade]).toEqual(["side", 2]);
      const after = nextSummer(cut(t, 13, "head"));
      expect(after.nodes.find((n) => n.id === 11)?.alive ?? false).toBe(bud === "dormant");
    }
  });
  test("a heading cut into thick wood costs the shoots just below it some energy", () => {
    const grown = (loss: number) => withChanged(RULES, { woundLoss: loss }, () => {
      let same = 0, less = 0;
      for (const t of orchard(8, 9)) {
        const kids = new Map<number, number>();
        for (const n of t.nodes) if (n.parent !== null) kids.set(n.parent, Math.max(kids.get(n.parent) ?? 0, n.radius));
        const spots = t.nodes.filter((n) => n.alive && n.axis === "main" && n.position[1] > 0.4 && (kids.get(n.id) ?? 0) > 0.006).slice(0, 6);
        for (const n of spots) {
          const after = cut(t, n.id, "head");
          const make = (woundLoss: number) => withChanged(RULES, { woundLoss }, () => JSON.stringify(nextSummer(after).nodes));
          if (make(loss) === make(0)) same++;
          else less++;
        }
      }
      return less / (same + less);
    });
    expect(grown(RULES.woundLoss)).toBeGreaterThan(0.4);
  });
  test("a big real cut on the trunk costs growth, and only through its wound", () => {
    const after = (woundLoss: number) => withChanged(RULES, { woundLoss }, () => mean(orchard(8, 9).map((t) => {
      const low = t.nodes.filter((n) => n.axis === "side" && n.alive).sort((a, b) => b.radius - a.radius)[0]!;
      const now = cut(t, low.id, "thin");
      expect(now.pastCuts).toHaveLength(1);
      return mean([1, 2, 3].map((seed) => liveLength(nextSummer(now, seed))));
    })));
    expect(after(RULES.woundLoss * 5)).toBeLessThan(after(0));
  });
  test("a branch pays for rubbing once, however many places are rubbed", () => {
    // One thin branch lies on a thick limb for `along` pieces. `along` = 1 and 5 must cost the same.
    const pair = (touching: number) => {
      const rows: Piece[] = [[0, [0, 0.5, 0], { radius: 0.02, bud: "spent" }], [1, [0, 1, 0], { radius: 0.02, bud: "spent" }]];
      const run = (from: number, points: Vec3[], radius: number) => points.forEach((p, k) =>
        rows.push([k ? rows.length : from, p, { axis: k ? "main" : "side", radius, bud: k === points.length - 1 ? "active" : "spent" }]));
      const xs = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
      run(2, xs.map((x): Vec3 => [x, 1, 0]), 0.01);
      run(1, xs.map((x, k): Vec3 => [x, k < 5 ? 0.6 + 0.05 * k : k < 5 + touching ? 0.98 : 0.85, 0]), 0.008);
      const t = handmade(rows, 4);
      return { ...t, rootEnergy: 2, params: { ...t.params, alpha: 0.8 } };
    };
    const [one, many] = [pair(1), pair(5)];
    expect(rubbing(many).size).toBeGreaterThan(rubbing(one).size + 1);
    const cost = (t: Tree) => {
      const grown = () => mean(Array.from({ length: 30 }, (_, seed) => newBeyond(nextSummer(t, seed), [t.nodes.length - 1])));
      return withChanged(RULES, { rubLoss: 0 }, grown) - grown();
    };
    expect(cost(one)).toBeGreaterThan(0.3);
    expect(Math.abs(cost(many) - cost(one))).toBeLessThan(0.7);
  });
  test("water sprouts are strong shoots", () => {
    const longest = (sproutPull: number) => withChanged(RULES, { sproutPull, sproutChance: 1 }, () => mean(orchard(4, 8).map((t) => {
      const limb = t.nodes.filter((n) => n.axis === "side" && n.alive).map((n) => cut(t, n.id, "thin"))
        .sort((a, b) => liveLength(a) - liveLength(b))[0]!;
      const old = new Set(limb.nodes.filter((n) => woodAge(limb, n) > 1).map((n) => n.id));
      const hard = withChanged(RULES, { tooMuch: 0 }, () => nextSummer(limb));
      return hard.nodes.filter((n) => n.id >= t.nextId && n.axis === "side" && old.has(n.parent!)).length;
    })));
    expect(longest(RULES.sproutPull)).toBeGreaterThan(longest(0.02) + 1);
  });
});

describe("growing", () => {
  test("dead branches fall off in time", () => {
    const dead = () => mean([1, 2, 3, 4].map((seed) => grow(seed, "neglected", 11).nodes.filter((n) => !n.alive).length));
    expect(withChanged(RULES, { deadFalls: 0 }, dead)).toBeGreaterThan(1.2 * dead());
  });
  test("a tree by a wall leans away from it", () => {
    const lean = (walls: boolean) => mean([1, 2, 3, 4].map((seed) => {
      let t = grow(seed, "leaning", 1);
      if (!walls) t = { ...t, walls: [] };
      return trunkTop(regrow(t, { seed, years: 6 }))[2];
    }));
    expect(lean(true)).toBeLessThan(lean(false) - 0.2);
  });
  test("a single shoot by a wall bends away from it", () => {
    const t = handmade([[0, [0, 1, 0], { yearMade: 5 }]], 5);
    const end = (tree: Tree) => mean(Array.from({ length: 20 }, (_, seed) => nextSummer(tree, seed).nodes.at(-1)!.position[2]));
    expect(end({ ...t, walls: [{ from: [-3, 1.5], to: [3, 1.5], height: 3 }] })).toBeLessThan(end(t) - 0.03);
  });
  test("training makes the shapes differ: an open middle, one tall trunk", () => {
    const top = (shape: "open-center" | "one-trunk") => mean([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => trunkTop(grow(seed, shape, 8))[1]));
    expect(top("open-center")).toBeLessThan(0.75 * top("one-trunk"));
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const n of grow(seed, "one-trunk", 4).nodes) if (n.axis === "side" && n.parent !== null && n.yearMade < 3) expect(n.position[1]).toBeGreaterThan(0.4);
    }
  });
  test("shoots bend toward light", () => {
    const way = (lightPull: number) => {
      // Leaves crowd one side of a bud, so the light is on the other.
      const rows: Piece[] = [[0, [0, 1, 0], { yearMade: 1, bud: "spent" }], [1, [0, 1.05, 0]]];
      for (let k = 0; k < 12; k++) rows.push([1, [0.2, 0.8 + 0.05 * k, 0.02 * (k % 3)], { axis: "side", bud: "spent" }]);
      const t = handmade(rows, 5);
      return mean([1, 2, 3, 4, 5, 6].map((seed) => {
        const after = regrow(t, { seed, years: 1, params: { lightPull } });
        return Math.min(...beyond(after, [2]).map((n) => n.position[0]));
      }));
    };
    expect(way(0.6)).toBeLessThan(way(0) - 0.05);
  });
  test("a branch is as thick as what it carries (pipe rule), and a cut never thins it", () => {
    for (const t of orchard(4, 9)) {
      const carried = beyond(t, [0]).length;
      const p = t.params.pipePower;
      expect(t.nodes[1]!.radius ** p).toBeGreaterThan(0.8 * carried * t.params.twigRadius ** p);
      const byId = new Map(t.nodes.map((n) => [n.id, n]));
      for (const n of t.nodes) if (n.parent) expect(byId.get(n.parent)!.radius).toBeGreaterThanOrEqual(n.radius);
      const big = t.nodes.filter((n) => n.axis === "side" && n.alive).sort((a, b) => b.radius - a.radius)[0]!;
      const after = new Map(nextSummer(cut(t, big.id, "thin")).nodes.map((n) => [n.id, n.radius]));
      for (const n of cut(t, big.id, "thin").nodes) if (after.has(n.id)) expect(after.get(n.id)!).toBeGreaterThanOrEqual(n.radius);
    }
  });
  test("a flat tip holds its side buds back less than an upright one", () => {
    const sideShoots = (up: number) => {
      const flat = Math.sqrt(1 - up * up);
      const rows: Piece[] = [[0, [0, 1, 0], { yearMade: 1, bud: "spent", radius: 0.02 }]];
      for (let k = 1; k < 9; k++) rows.push([k, [0.055 * k * flat, 1 + 0.055 * k * up, 0], { axis: "main" }]);
      const t = handmade(rows, 5);
      return withChanged(RULES, { upright: 0 }, () => mean(Array.from({ length: 30 }, (_, seed) =>
        nextSummer(t, seed).nodes.filter((n) => n.id >= t.nextId && n.axis === "side").length)));
    };
    const more = () => sideShoots(0) - sideShoots(1);
    expect(more()).toBeGreaterThan(withChanged(RULES, { tipHold: 0 }, more) + 0.1);
  });
  test("no shoot grows into the ground", () => {
    const rows: Piece[] = [[0, [0, 0.4, 0], { yearMade: 1, bud: "spent", radius: 0.01 }]];
    for (let k = 1; k < 4; k++) rows.push([k, [0.05 * k, 0.4 - 0.045 * k, 0], { axis: "main" }]);
    for (let seed = 0; seed < 20; seed++) {
      const after = regrow(handmade(rows, 5), { seed, years: 2, params: { upPull: 0, lightPull: 0 } });
      for (const n of after.nodes) if (n.id > 4) expect(n.position[1]).toBeGreaterThan(0.15);
    }
  });
  test("each year has its own luck", () => {
    const t = handmade([[0, [0, 1, 0], { yearMade: 5 }]], 5);
    const turn = (year: number) => {
      const moved = { ...t, year, nodes: t.nodes.map((n) => ({ ...n, yearMade: n.id ? year : 1 })) };
      return nextSummer(moved).nodes.at(-1)!.position.join();
    };
    expect(turn(5)).not.toBe(turn(6));
  });
  test("a bud far out from the old wood still feels the shade there", () => {
    // Every new shoot has to stay inside the shade map, even the longest one: 9 pieces out from any piece there is.
    const t = handmade([[0, [0, 1, 0], { yearMade: 1 }], [1, [0, 1.05, 0]]], 5);
    const shade = shadeOf(t.nodes, (i) => i === 2, [], t.params);
    expect(Math.abs(shade.pull([0.55, 0.55, 0])[0])).toBeGreaterThan(0);
  });
  test("an uncut tree keeps growing for 20 summers", () => {
    for (const shape of ["open-center", "leaning"] as const) {
      const [then, later] = [grow(1, shape, 16), grow(1, shape, 20)];
      expect(liveLength(later)).toBeGreaterThan(liveLength(then));
    }
  }, 60_000);
});

describe("light, fruit and marks", () => {
  test("a spot inside two thick limbs at once ends up on bark, not in the dark", () => {
    const old = { yearMade: 1 };
    const t = handmade([
      [0, [0, 1, 0], { ...old, radius: 0.1 }], [1, [0, 2, 0], { ...old, radius: 0.1 }],
      [1, [1, 1, 0], { ...old, radius: 0.09, axis: "side" }], [1, [0.1, 1, 0.001], { yearMade: 10, axis: "side" }],
    ], 10);
    expect(light(t, { leafAreaPerMeter: 0, leafReach: 0.08 }).get(4)!).toBeGreaterThan(0.05);
  });
  test("dead wood blocks light too", () => {
    const over = (alive: boolean, there = true) => light(handmade([
      [0, [0, 1, 0], { yearMade: 1 }], [1, [0.05, 1, 0]],
      ...(there ? [[1, [-0.5, 1.2, 0], { axis: "side", yearMade: 1, alive, bud: "dead" }], [3, [0.5, 1.2, 0], { yearMade: 1, alive, bud: "dead", radius: 0.05 }]] as Piece[] : []),
    ], 8)).get(2)!;
    expect(over(false)).toBeLessThan(over(false, false) - 0.05);
    expect(over(false)).toBe(over(true));
  });
  test("last summer's wood carries no fruit", () => {
    for (const t of orchard(4, 7)) {
      const byId = new Map(t.nodes.map((n) => [n.id, n]));
      const ids = fruit(t, new Map(t.nodes.map((n) => [n.id, 1])));
      expect(ids.length).toBeGreaterThan(5);
      for (const id of ids) expect(woodAge(t, byId.get(id)!)).toBeGreaterThan(1);
    }
  });
  test("upright means within 30 degrees of straight up", () => {
    const at = (degrees: number) => {
      const a = (degrees * Math.PI) / 180;
      return marks(handmade([[0, [0, 1, 0]], [1, [0, 2, 0]], [1, [Math.sin(a), 1 + Math.cos(a), 0], { axis: "side" }]], 3)).upright;
    };
    expect([at(25), at(35), at(60)]).toEqual([[3], [], []]);
  });
  test("inward means toward the trunk, even when the trunk leans", () => {
    // The trunk leans far to +x. Branch 4 grows out over open ground, but passes over the foot. Branch 6 heads for the trunk.
    const t = handmade([
      [0, [0.5, 0.5, 0], { radius: 0.02 }], [1, [1, 1, 0], { radius: 0.02 }], [2, [1.5, 1.5, 0]],
      [2, [0.2, 1.05, 0], { axis: "side" }],
      [1, [1.4, 0.5, 0], { axis: "side", radius: 0.01 }], [5, [1.1, 0.95, 0], { axis: "side" }],
    ], 4);
    expect(marks(t).inward).toEqual([6]);
  });
  test("a dead branch isn't marked as rubbing", () => {
    const t = (alive: boolean) => handmade([
      [0, [0, 0.6, 0], { radius: 0.02 }], [1, [0, 1, 0], { radius: 0.02 }], [1, [0.3, 0.6, 0], { axis: "side", radius: 0.01 }], [3, [0.6, 0.6, 0], { radius: 0.01 }],
      [4, [0.9, 0.6, 0], { radius: 0.01 }],
      [2, [0.2, 1.2, 0.2], { axis: "side", radius: 0.008, alive, bud: "dead" }], [6, [0.5, 1, 0.3], { radius: 0.008, alive, bud: "dead" }],
      [7, [0.8, 0.8, 0.2], { radius: 0.008, alive, bud: "dead" }], [8, [0.8, 0.6, -0.2], { radius: 0.008, alive, bud: "dead" }],
      [9, [0.8, 0.4, -0.2], { radius: 0.008, alive, bud: "dead" }],
    ], 4);
    const under = (x: Tree) => { x.nodes[8]!.position = [0.8, 0.615, 0.2]; x.nodes[9]!.position = [0.8, 0.615, -0.2]; return x; };
    expect(rubbing(under(t(true))).size).toBe(1);
    expect(rubbing(under(t(false))).size).toBe(0);
  });
});
