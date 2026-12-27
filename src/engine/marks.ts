import type { Tree, Vec3 } from "../contract.ts";
import { minus, size } from "./math.ts";
import { rubbing } from "./rub.ts";

/** Branches a grower looks at first. Each list holds ids you can hand to cut(tree, id, "thin"). */
export interface Marks {
  /** The thinner of two branches that rub. */
  rubbing: number[];
  dead: number[];
  /** Branches that grow back toward the middle of the tree. */
  inward: number[];
  /** Branches that go nearly straight up, within 30 degrees. */
  upright: number[];
}

const STEEP = 0.8660254037844386; // the cosine of 30 degrees
/** A branch counts as inward when its tip is this much closer to the trunk than its start, in meters. */
const INWARD = 0.1;

export function marks(tree: Tree): Marks {
  const { nodes } = tree;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // `first` is the first piece of the side branch a node sits on, null on the trunk. `last` is that branch's far end.
  const first = new Map<number, number | null>();
  const last = new Map<number, Vec3>();
  for (const n of nodes) {
    const f = n.axis === "side" ? n.id : n.parent === null ? null : first.get(n.parent)!;
    first.set(n.id, f);
    if (f !== null) last.set(f, n.position);
  }
  const rubbed = new Set<number>();
  for (const id of rubbing(tree)) {
    const f = first.get(id);
    if (f !== null && f !== undefined) rubbed.add(f);
  }
  const found: Marks = { rubbing: [...rubbed].sort((a, b) => a - b), dead: [], inward: [], upright: [] };
  const trunk = nodes.filter((n) => first.get(n.id) === null).map((n) => n.position);
  /** How far out from the trunk, at that height. The trunk may lean. Above its top, its top counts. */
  const fromTrunk = (p: Vec3) => {
    let near = trunk[0]!;
    for (const t of trunk) if (Math.abs(t[1] - p[1]) < Math.abs(near[1] - p[1])) near = t;
    const x = p[0] - near[0], z = p[2] - near[2];
    return Math.sqrt(x * x + z * z);
  };
  for (const [id, end] of last) {
    const parent = byId.get(byId.get(id)!.parent!)!;
    if (!byId.get(id)!.alive) {
      if (parent.alive) found.dead.push(id);
      continue;
    }
    const way = minus(end, parent.position);
    if (fromTrunk(parent.position) - fromTrunk(end) > INWARD) found.inward.push(id);
    if (way[1] >= STEEP * size(way)) found.upright.push(id);
  }
  return found;
}
