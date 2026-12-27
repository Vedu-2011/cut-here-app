import { describe, expect, it } from "vitest";
import { grow } from "../src/engine/index.ts";
import { TOO_BIG } from "../src/view/seeds.ts";
import { SUMMERS, isMine, myTree } from "../src/view/my-tree.ts";
import type { Choice } from "../src/view/my-tree.ts";
import { row } from "../tools/pick-my-trees.ts";
import { crowding } from "../tools/crowding.ts";

const FORMS = ["leader", "bowl"] as const;
const CROWDS = ["open", "average", "crowded"] as const;
const treeFor = (c: Choice) => { const t = myTree(c); return grow(t.seed, t.shape, t.years); };

describe("Make it like my tree", () => {
  for (const age of ["young", "older"] as const) for (const form of FORMS) {
    it(`${age} ${form}: the three trees are the ones the tool picks, and really get more crowded`, { timeout: 60_000 }, () => {
      const picked = row(form === "leader" ? "one-trunk" : "open-center", SUMMERS[age]);
      const trees = CROWDS.map((crowd) => {
        const t = myTree({ age, form, crowd });
        expect(t.seed).toBe(picked[crowd].seed);
        return treeFor({ age, form, crowd });
      });
      const [open, average, crowded] = trees.map(crowding);
      expect(open!).toBeLessThan(average!);
      expect(average!).toBeLessThan(crowded!);
      for (const t of trees) {
        expect(t.shape).toBe(form === "leader" ? "one-trunk" : "open-center");
        expect(t.year).toBe(SUMMERS[age]);
        expect(isMine(t)).toBe(true);
      }
    });
  }

  it("the same choices give the same tree, and different ones a different tree", () => {
    const seen = new Set<number>();
    for (const age of ["young", "older"] as const) for (const form of FORMS) for (const crowd of CROWDS) seen.add(myTree({ age, form, crowd }).seed);
    expect(seen.size).toBe(12);
    const pick: Choice = { age: "young", form: "bowl", crowd: "crowded" };
    expect(treeFor(pick)).toEqual(treeFor(pick));
    for (const seed of seen) expect(seed).toBeLessThan(TOO_BIG);
  });

  it("a tree planted this year is one small tree, whatever else was picked", () => {
    const all = FORMS.flatMap((form) => CROWDS.map((crowd) => myTree({ age: "new", form, crowd }).seed));
    expect(new Set(all).size).toBe(1);
    expect(all[0]).toBe(row("one-trunk", SUMMERS.new).average.seed);
  });
});
