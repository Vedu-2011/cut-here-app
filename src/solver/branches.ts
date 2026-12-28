import type { Cut, Tree } from "../contract.ts";
import { size, minus } from "../engine/math.ts";

/** A cut the solver may choose, and where it sits among the others. */
export interface Choice extends Cut {
  /** The piece, as a place in tree.nodes. */
  at: number;
  /** Share of the tree's live wood it takes off by itself. */
  share: number;
  /** The next choice toward the trunk that would take this one off too, or -1. */
  inside: number;
}

export interface Branches {
  tree: Tree;
  parent: Int32Array;
  /** Meters of live wood in each piece, and all together. */
  long: Float64Array;
  total: number;
  /** Dead branches. They come off first and cost nothing. */
  dead: Cut[];
  choices: Choice[];
}

/** Smaller cuts than this hardly show, and a person has to make every one of them. */
export const SMALLEST = 0.005;

/** Every cut worth thinking about: each live side branch whole, and places to shorten a branch that differ by enough wood. */
export function branchesOf(tree: Tree, most: number, smallest = SMALLEST): Branches {
  const { nodes } = tree;
  const count = nodes.length;
  const place = new Map(nodes.map((n, i) => [n.id, i]));
  const parent = Int32Array.from(nodes, (n) => (n.parent === null ? -1 : place.get(n.parent)!));
  const long = new Float64Array(count);
  let total = 0;
  for (let i = 1; i < count; i++) {
    if (nodes[i]!.alive) total += long[i] = size(minus(nodes[i]!.position, nodes[parent[i]!]!.position));
  }
  const carries = Float64Array.from(long);
  for (let i = count - 1; i > 0; i--) carries[parent[i]!]! += carries[i]!;

  const dead: Cut[] = [];
  const thin = new Int32Array(count).fill(-1), head = new Int32Array(count).fill(-1);
  const choices: Choice[] = [];
  // What the last heading place further in on this branch takes off, so two places that take nearly the same count once.
  const lastHead = new Float64Array(count).fill(2);
  const covered = new Int32Array(count).fill(-1);
  for (let i = 1; i < count; i++) {
    const n = nodes[i]!, p = parent[i]!;
    const side = n.axis === "side";
    if (!n.alive) {
      if (side && nodes[p]!.alive) dead.push({ node: n.id, kind: "thin" });
      continue;
    }
    let inside = head[p]! >= 0 ? head[p]! : covered[p]!;
    const share = carries[i]! / total;
    if (side && share >= smallest && share <= most) {
      thin[i] = inside = choices.push({ node: n.id, kind: "thin", at: i, share, inside }) - 1;
    }
    covered[i] = inside;
    const beyond = share - long[i]! / total;
    const before = side ? 2 : lastHead[p]!;
    lastHead[i] = before;
    if (beyond >= smallest && beyond <= most && beyond <= before - smallest) {
      head[i] = choices.push({ node: n.id, kind: "head", at: i, share: beyond, inside }) - 1;
      lastHead[i] = beyond;
    }
  }
  return { tree, parent, long, total, dead, choices };
}

/** Meters of live wood each choice would still take off, after the choices in `picked`. And the share already gone. */
export function woodLeft(b: Branches, picked: readonly number[]): { adds: Float64Array; removed: number } {
  const { choices, parent, long, total } = b;
  const gone = goneAt(b, picked);
  const carries = new Float64Array(long.length);
  let left = 0;
  for (let i = long.length - 1; i > 0; i--) {
    if (gone[i]) continue;
    carries[i]! += long[i]!;
    left += long[i]!;
    carries[parent[i]!]! += carries[i]!;
  }
  const adds = Float64Array.from(choices, (c) => (gone[c.at] ? 0 : (carries[c.at]! - (c.kind === "head" ? long[c.at]! : 0)) / total));
  return { adds, removed: 1 - left / total };
}

function goneAt({ choices, parent }: Branches, picked: readonly number[]): Uint8Array {
  const gone = new Uint8Array(parent.length);
  const headed = new Uint8Array(parent.length);
  for (const c of picked) (choices[c]!.kind === "head" ? headed : gone)[choices[c]!.at] = 1;
  for (let i = 1; i < parent.length; i++) if (gone[parent[i]!] || headed[parent[i]!]) gone[i] = 1;
  return gone;
}

/** Cuts for the engine: the dead branches and the choices, without any that another one takes off anyway. */
export function cutsFor(b: Branches, picked: readonly number[]): Cut[] {
  const gone = goneAt(b, picked);
  const keep = (at: number, kind: Cut["kind"]) => (kind === "thin" ? !coveredBy(at) : !gone[at]);
  // A thinned branch marks its own first piece as gone, so ask whether anything further in took it.
  const { parent, choices } = b;
  const headed = new Set(picked.filter((c) => choices[c]!.kind === "head").map((c) => choices[c]!.at));
  const coveredBy = (at: number) => gone[parent[at]!] === 1 || headed.has(parent[at]!);
  const place = new Map(b.tree.nodes.map((n, i) => [n.id, i]));
  return [
    ...b.dead.filter((c) => keep(place.get(c.node)!, "thin")),
    ...[...picked].sort((x, y) => x - y).map((c) => choices[c]!).filter((c) => keep(c.at, c.kind)).map(({ node, kind }) => ({ node, kind })),
  ];
}

/** For each piece of a tree grown from this one: the closest choice that takes it off, or -1. Going up through `inside` gives them all. */
export function coverOf(b: Branches, after: Tree): Int32Array {
  const thin = new Map<number, number>(), head = new Map<number, number>();
  b.choices.forEach((c, k) => (c.kind === "thin" ? thin : head).set(c.node, k));
  const cover = new Int32Array(after.nodes.length);
  const by = new Map<number, number>();
  after.nodes.forEach((n, i) => {
    cover[i] = n.parent === null ? -1 : (thin.get(n.id) ?? head.get(n.parent) ?? by.get(n.parent)!);
    by.set(n.id, cover[i]!);
  });
  return cover;
}
