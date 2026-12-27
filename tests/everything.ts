import { SHAPES } from "../src/contract.ts";
import { cut, grow, makeTree } from "../src/engine/index.ts";
import { light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { fruit, score } from "../src/engine/score.ts";

/** Uses every part of the engine on 24 trees and writes down all of it as one long text. Runs in Node and in browsers. */
export function everything(): string {
  const trees = Array.from({ length: 24 }, (_, i) => {
    const t = i < 8 ? makeTree(i) : grow(i, SHAPES[i % 4]!, 7);
    const sides = t.nodes.filter((n) => n.axis === "side");
    const inner = t.nodes.filter((n) => n.axis === "main" && n.parent !== null && t.nodes.some((k) => k.parent === n.id));
    return grow(cut(t, [{ node: sides[i % sides.length]!.id, kind: "thin" }, { node: inner[(i * 5) % inner.length]!.id, kind: "head" }]), 2);
  });
  return JSON.stringify(trees.map((t) => {
    const sun = light(t);
    return { t, sun: [...sun], score: score(t, sun), fruit: fruit(t, sun), marks: marks(t) };
  }));
}
