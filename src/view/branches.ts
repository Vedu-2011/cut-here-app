import type { Cut, Tree, TreeNode } from "../contract.ts";
import { liveLength } from "../contract.ts";

/** Plain questions about a tree. No drawing in here. A "branch" is named by its first piece. */

export interface TreeMap {
  byId: Map<number, TreeNode>;
  kids: Map<number, TreeNode[]>;
}

const maps = new WeakMap<Tree, TreeMap>();

export function mapOf(tree: Tree): TreeMap {
  let map = maps.get(tree);
  if (!map) {
    map = { byId: new Map(), kids: new Map() };
    for (const n of tree.nodes) {
      map.byId.set(n.id, n);
      if (n.parent === null) continue;
      const list = map.kids.get(n.parent);
      if (list) list.push(n);
      else map.kids.set(n.parent, [n]);
    }
    maps.set(tree, map);
  }
  return map;
}

/** First piece of the branch this piece belongs to, or null when it is part of the trunk. */
export function firstPiece(tree: Tree, id: number): number | null {
  const { byId } = mapOf(tree);
  let n = byId.get(id);
  while (n && n.axis === "main" && n.parent !== null) n = byId.get(n.parent);
  return n && n.parent !== null ? n.id : null;
}

/** This piece and everything that grows from it. */
export function withAllBeyond(tree: Tree, id: number): Set<number> {
  const { kids } = mapOf(tree);
  const out = new Set([id]);
  const todo = [id];
  for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
    for (const k of kids.get(at) ?? []) {
      out.add(k.id);
      todo.push(k.id);
    }
  }
  return out;
}

/** The pieces of one branch from its first to its tip, side branches left out. null = the trunk. */
export function chain(tree: Tree, first: number | null): number[] {
  const { byId, kids } = mapOf(tree);
  let n = first === null ? tree.nodes[0] : byId.get(first);
  const out: number[] = [];
  while (n) {
    out.push(n.id);
    n = kids.get(n.id)?.find((k) => k.axis === "main");
  }
  return out;
}

/**
 * Would a real pruner shorten a branch to the end of this piece? Yes when it is alive, something alive grows beyond it, and either
 * a live side branch grows from the same branch one piece further down, or it grew last season and its own bud is alive.
 * Not a side branch at the very end of this piece: a heading cut takes everything beyond the piece, that side branch too. So a
 * short stub of one piece stays above the side branch. It doesn't check that the side branch is big enough.
 * Penn State: https://extension.psu.edu/making-the-cut-it-matters-when-pruning-trees
 */
export function goodSpot(tree: Tree, node: number): boolean {
  const { byId, kids } = mapOf(tree);
  const n = byId.get(node);
  if (!n?.alive || !kids.get(node)?.some((k) => k.alive)) return false;
  if (n.yearMade === tree.year && (n.bud === "active" || n.bud === "dormant")) return true;
  return n.axis === "main" && n.parent !== null && kids.get(n.parent)!.some((k) => k.alive && k.axis === "side");
}

/** A cut that shortens a branch where a real pruner wouldn't. Only a plan or a save from before the rule can hold one. */
export const badSpot = (tree: Tree, { node, kind }: Cut): boolean => kind === "head" && !goodSpot(tree, node);

/**
 * Where "Shorten it" cuts: the good spot nearest to the piece that was tapped, and the one further out when two are as near. It stays
 * away from the two ends, so that a real piece stays and a real piece comes off. The trunk keeps at least its lower half.
 * null = too short, or no good spot in that part.
 */
export function shortenPoint(tree: Tree, first: number | null, tapped: number): number | null {
  const line = chain(tree, first);
  const from = Math.max(first === null ? 1 : 0, Math.ceil(line.length * (first === null ? 0.5 : 0.25)) - 1);
  const to = Math.min(line.length - 2, Math.floor(line.length * 0.8) - 1);
  const on = line.indexOf(tapped);
  const at = on < 0 ? Math.floor(line.length / 2) : on;
  let best: number | null = null;
  for (let i = from; i <= to; i++) {
    if (goodSpot(tree, line[i]!) && (best === null || Math.abs(i - at) <= Math.abs(best - at))) best = i;
  }
  return best === null ? null : line[best]!;
}

/** Share of the tree's live wood in these pieces, 0 to 1. */
export function woodShare(tree: Tree, ids: ReadonlySet<number>): number {
  const { byId } = mapOf(tree);
  let sum = 0;
  for (const id of ids) {
    const n = byId.get(id);
    const p = n && n.parent !== null ? byId.get(n.parent) : undefined;
    if (n?.alive && p) sum += Math.hypot(...n.position.map((x, k) => x - p.position[k]!));
  }
  return sum / (liveLength(tree) || 1);
}

/**
 * The branch beside this one, for people who would rather press a button than hit a branch: the next one along the same
 * limb, then the first one on the limb after it, and round again. It never jumps between big and small branches.
 * With nothing picked, or the trunk, it starts at the biggest branch.
 */
export function branchBeside(tree: Tree, first: number | null): number | null {
  const { kids } = mapOf(tree);
  const rows: number[][] = [];
  const walk = (from: number | null, deep: number) => {
    for (const id of chain(tree, from)) {
      for (const k of kids.get(id) ?? []) {
        if (k.axis !== "side") continue;
        (rows[deep] ??= []).push(k.id);
        walk(k.id, deep + 1);
      }
    }
  };
  walk(null, 0);
  const row = first === null ? undefined : rows.find((r) => r.includes(first));
  if (!row) return branches(tree)[0]?.first ?? null;
  return row[(row.indexOf(first!) + 1) % row.length]!;
}

/** Middle of the branch, for words like "low, on the left". */
export function middle(tree: Tree, first: number | null): TreeNode {
  const line = chain(tree, first);
  return mapOf(tree).byId.get(line[Math.floor(line.length / 2)]!)!;
}

export interface Branch {
  first: number;
  share: number;
}

/** Every branch, biggest first. */
export function branches(tree: Tree): Branch[] {
  const { byId } = mapOf(tree);
  const long = new Map<number, number>();
  let all = 0;
  for (let i = tree.nodes.length - 1; i > 0; i--) {
    const n = tree.nodes[i]!;
    const p = byId.get(n.parent!)!;
    const own = n.alive ? Math.hypot(...n.position.map((x, k) => x - p.position[k]!)) : 0;
    all += own;
    const sum = (long.get(n.id) ?? 0) + own;
    long.set(n.id, sum);
    long.set(p.id, (long.get(p.id) ?? 0) + sum);
  }
  return tree.nodes
    .filter((n) => n.axis === "side")
    .map((n) => ({ first: n.id, share: long.get(n.id)! / (all || 1) }))
    .sort((a, b) => b.share - a.share || a.first - b.first);
}

/** "Low branch on the left". `turn` is how far the tree is turned on screen, so the words match what is seen. */
export function nameOf(tree: Tree, first: number | null, turn: number): string {
  if (first === null) return "The trunk";
  const top = Math.max(...tree.nodes.map((n) => n.position[1]));
  const [x, y, z] = middle(tree, first).position;
  const right = x * Math.cos(turn) + z * Math.sin(turn);
  const near = z * Math.cos(turn) - x * Math.sin(turn);
  // Sideways is easy to see and depth is not, so left and right win a close call.
  const height = y < top * 0.36 ? "Low" : y < top * 0.68 ? "Middle" : "High";
  const side = Math.abs(right) >= Math.abs(near) * 0.6 ? (right < 0 ? "on the left" : "on the right") : near > 0 ? "at the front" : "at the back";
  return `${height} branch ${side}`;
}
