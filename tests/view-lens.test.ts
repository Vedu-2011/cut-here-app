import { describe, expect, test } from "vitest";
import { chain, firstPiece, mapOf, shortenPoint, withAllBeyond } from "../src/view/branches.ts";
import { BACK, fit, onScreen, pick, sizeOf } from "../src/view/lens.ts";
import { standIn } from "../src/view/mock/stand-in-engine.ts";

const tree = standIn.makeTree(6);
const size = sizeOf([tree]);
const phones = { small: { left: 8, top: 100, width: 304, height: 200 }, phone: { left: 8, top: 100, width: 359, height: 420 }, desktop: { left: 480, top: 90, width: 920, height: 780 } };

describe("the camera", () => {
  test.each(Object.entries(phones))("fits the tree into the free part of a %s screen, however it is turned", (_, free) => {
    for (let turn = 0; turn < 6.3; turn += 0.4) {
      const lens = { ...fit(free, size), turn };
      for (const n of tree.nodes) {
        const s = onScreen(lens, n.position);
        expect(s.x).toBeGreaterThan(free.left - 12);
        expect(s.x).toBeLessThan(free.left + free.width + 12);
        expect(s.y).toBeGreaterThan(free.top - 30);
        expect(s.y).toBeLessThan(free.top + free.height);
      }
    }
  });
});

describe("tapping", () => {
  const lens = { ...fit(phones.phone, size), turn: 0.7 };

  test("a tap right on a thin tip picks a piece within a finger's width, on something drawn there", () => {
    const { kids } = mapOf(tree);
    for (const n of tree.nodes.filter((t) => t.parent !== null && !kids.has(t.id))) {
      const s = onScreen(lens, n.position);
      const got = pick(tree, lens, s.x, s.y);
      expect(got).not.toBeNull();
      const at = onScreen(lens, mapOf(tree).byId.get(got!)!.position);
      expect(Math.hypot(at.x - s.x, at.y - s.y)).toBeLessThan(26);
    }
  });

  test("a tap 20 pixels beside the lone trunk still gets the trunk", () => {
    const n = tree.nodes[4]!;
    const s = onScreen(lens, n.position);
    expect(firstPiece(tree, pick(tree, lens, s.x + 20, s.y)!)).toBeNull();
  });

  test("a tap on the empty sky picks nothing", () => {
    expect(pick(tree, lens, 20, 110)).toBeNull();
    expect(pick(tree, lens, 360, 515)).toBeNull();
  });

  test("things further away are drawn smaller", () => {
    const near = onScreen({ ...lens, turn: 0 }, [1, 1, 1]);
    const far = onScreen({ ...lens, turn: 0 }, [1, 1, -1]);
    expect(near.far).toBe(BACK - 1);
    expect(near.x - lens.cx).toBeGreaterThan(far.x - lens.cx);
  });
});

describe("where a branch is shortened", () => {
  test("always leaves a stub, always takes something off, and the engine accepts it", () => {
    const { kids } = mapOf(tree);
    let tried = 0;
    for (const n of tree.nodes.filter((x) => x.axis === "side")) {
      for (const tapped of chain(tree, n.id)) {
        const at = shortenPoint(tree, n.id, tapped);
        if (at === null) continue;
        tried++;
        expect(withAllBeyond(tree, n.id).has(at)).toBe(true);
        expect(kids.has(at)).toBe(true);
      }
      const at = shortenPoint(tree, n.id, n.id);
      if (at !== null) expect(standIn.cut(tree, [{ node: at, kind: "head" }]).nodes.length).toBeLessThan(tree.nodes.length);
    }
    expect(tried).toBeGreaterThan(50);
  });

  test("the trunk keeps its lower half", () => {
    const line = chain(tree, null);
    for (const tapped of line) expect(line.indexOf(shortenPoint(tree, null, tapped)!)).toBeGreaterThanOrEqual(Math.floor(line.length / 2) - 1);
  });
});

test("a screen with no room left still gives a tree that is the right way up", () => {
  for (const height of [-40, 0, 12]) expect(fit({ left: 0, top: 0, width: 300, height }, { reach: 1.4, height: 3 }).focal).toBeGreaterThan(0);
});
