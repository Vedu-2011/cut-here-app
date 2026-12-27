import { isYoungWood, liveLength, woodAge } from "../contract.ts";
import type { PastCut, Seed, Tree, TreeNode, Vec3 } from "../contract.ts";
import { along, minus, PI, pow, randomFor, size, tipped, unit } from "./math.ts";
import { rubbing } from "./rub.ts";
import { shadeOf } from "./shade.ts";

/**
 * One spring and summer. The order follows Palubicki et al. 2009, section 4: light at the leaves, energy down to the
 * trunk, energy back up to the buds (their "extended Borchert-Honda" split), new shoots, dead branches, thicker wood.
 *
 * RULES holds the pruning rules this file adds. SOURCES.md says which source each one comes from, and what is my own guess.
 * The size of each number is my choice, unless SOURCES.md says it was read from a source.
 */
export const RULES = {
  /** An unbroken upright tip holds back the side buds under it by this share. A flat one holds back three quarters of that. */
  tipHold: 0.6,
  /** Side buds further below the end of the shoot ask for less: this much per piece. A heading cut then gives 3 to 4 strong shoots (UMass). */
  lessPerPiece: 0.8,
  /** A tip that points straight up asks for this much more than a flat one. Tromp 1968: 160.5 cm of growth against 84.7 cm, so 1.9 times. */
  upright: 0.9,
  /** How hard a sleeping bud on older wood asks, next to 1 for a fresh one. */
  sleeping: 0.02,
  /** Taking off more than this share of the live wood in one winter wakes sleeping buds: water sprouts. */
  tooMuch: 0.25,
  /** Share of sleeping buds that wake for each further 10% taken off, and how hard they ask. */
  sproutChance: 0.05,
  sproutPull: 2.5,
  /** Energy lost past an open wound 1 cm across. It goes with the wound's area. */
  woundLoss: 0.01,
  /** Wood grows over a wound from its rim, this many meters a year. Neely 1979: 1 inch wide takes two seasons. */
  woundCloses: 0.006,
  /** Share of its energy a rubbed branch loses. */
  rubLoss: 0.3,
  /** Chance that a dead piece breaks off in any one year. Everything past it falls too. */
  deadFalls: 0.4,
};
/** Longest shoot one bud can make in a year, in pieces, and the energy that fills it. */
const LONGEST = 8;
const FULL = LONGEST + 0.999;
const ROUNDS = 4;
/** Share of the energy no bud could use that is kept for next year. */
const KEPT = 0.5;
/** A heading cut hurts the branch this many pieces down from the cut. */
const WOUND_REACH = 3;
const LOWEST = 0.25; // meters. Shoots turn up before they reach the ground

/** Share of last summer's live wood taken off this winter. */
export function takenOff(tree: Tree): number {
  let off = 0;
  for (const c of tree.pastCuts) if (c.year === tree.year) off += c.length;
  return off === 0 ? 0 : off / (off + liveLength(tree));
}

/** How far a wound is still open, 0 to 1 of its radius. */
export function stillOpen(cut: PastCut, year: number): number {
  return Math.max(0, 1 - ((year - cut.year) * RULES.woundCloses) / cut.radius);
}

export function season(before: Tree, seed: Seed): Tree {
  const { params } = before;
  const winter = before.year;
  const year = winter + 1;
  const lucky = (id: number) => randomFor(seed, year, id);

  // 1. Some dead branches fall. Live wood always stays.
  const fallen = new Set<number>();
  const nodes: TreeNode[] = [];
  for (const n of before.nodes) {
    const p = n.parent;
    if (p !== null && !n.alive && (fallen.has(p) || lucky(n.id)() < RULES.deadFalls)) fallen.add(n.id);
    else nodes.push({ ...n });
  }
  const count = nodes.length;
  const place = new Map(nodes.map((n, i) => [n.id, i]));
  const parent = nodes.map((n) => (n.parent === null ? -1 : place.get(n.parent)!));
  const main = new Int32Array(count).fill(-1);
  for (let i = 1; i < count; i++) if (nodes[i]!.axis === "main") main[parent[i]!] = i;

  // 2. Light at every leafy piece, and the energy it makes.
  const leafy = (i: number) => isYoungWood(before, nodes[i]!) && i > 0;
  const shade = shadeOf(nodes, leafy, before.walls, params);
  const light = nodes.map((n, i) => (n.alive ? shade.light(n.position, leafy(i) ? params.shadeStrength : 0) : 0));

  // 3. How hard each bud asks. `below` counts pieces down from the end of its shoot.
  const headed = new Set<number>();
  for (const c of before.pastCuts) if (c.year === winter && c.kind === "head") headed.add(c.node);
  const over = takenOff(before) - RULES.tooMuch;
  const end = new Int32Array(count);
  const below = new Int32Array(count);
  const asks = new Float64Array(count);
  const sprout = new Uint8Array(count);
  for (let i = count - 1; i >= 0; i--) {
    const n = nodes[i]!;
    const m = main[i]!;
    end[i] = m < 0 ? i : end[m]!;
    below[i] = m < 0 ? 0 : below[m]! + 1;
    if (!n.alive || (n.bud !== "active" && n.bud !== "dormant")) continue;
    const random = lucky(n.id);
    const luck = 0.7 + 0.6 * random();
    const tip = nodes[end[i]!]!;
    const isCut = headed.has(tip.id);
    let ask: number;
    if (m < 0) ask = 1 + RULES.upright * n.direction[1];
    else if (woodAge(before, n) === 1) {
      const holds = !isCut && tip.alive && tip.bud !== "spent" && tip.bud !== "dead";
      ask = pow(RULES.lessPerPiece, below[i]!) * (holds ? 1 - RULES.tipHold * (0.75 + 0.25 * n.direction[1]) : 1 + RULES.upright * n.direction[1]);
    } else ask = RULES.sleeping;
    if (over > 0 && m >= 0 && woodAge(before, n) > 1 && random() < (over / 0.1) * RULES.sproutChance) {
      sprout[i] = 1;
      ask = RULES.sproutPull;
    }
    asks[i] = ask * luck * light[i]!;
  }

  // 4. Down to the trunk: light, pieces and asking, summed. A side branch that can't feed itself dies.
  const energy = new Float64Array(count);
  const pieces = new Float64Array(count);
  const wants = Float64Array.from(asks);
  const dies = new Uint8Array(count);
  // A limb cut back to bare wood has no leaves yet. If it has live buds, it gets this one summer to make some.
  const cutBack = new Uint8Array(count);
  for (let i = count - 1; i > 0; i--) {
    const n = nodes[i]!;
    if (!n.alive) continue;
    if (leafy(i)) energy[i]! += light[i]!;
    pieces[i]! += 1;
    if (headed.has(n.id)) cutBack[i] = 1;
    const spared = cutBack[i] && wants[i]! > 0;
    if (n.axis === "side" && !spared && params.alpha * energy[i]! < params.shedBelow * pieces[i]!) {
      dies[i] = 1;
      wants[i] = 0;
      continue;
    }
    const p = parent[i]!;
    energy[p]! += energy[i]!;
    pieces[p]! += pieces[i]!;
    if (cutBack[i]) cutBack[p] = 1;
    wants[p]! += wants[i]!;
  }

  // 5. Back up: the main shoot and the side branches split what arrives.
  const made = params.alpha * energy[0]!;
  const loss = new Float64Array(count).fill(1);
  for (const c of before.pastCuts) {
    let at = place.get(c.at);
    const r = c.radius * stillOpen(c, winter);
    if (at === undefined || r <= 0) continue;
    if (c.kind === "head") for (let k = 0; k < WOUND_REACH && nodes[at]!.axis === "main" && parent[at]! > 0; k++) at = parent[at]!;
    loss[at]! /= 1 + RULES.woundLoss * (r / 0.005) * (r / 0.005);
  }
  // A branch loses this once, from the lowest place where it is rubbed.
  const rubbed = rubbing({ nodes });
  if (rubbed.size) {
    const start = new Int32Array(count);
    const done = new Set<number>();
    for (let i = 0; i < count; i++) {
      start[i] = i === 0 || nodes[i]!.axis === "side" ? i : start[parent[i]!]!;
      if (!rubbed.has(nodes[i]!.id) || done.has(start[i]!)) continue;
      done.add(start[i]!);
      loss[i]! *= 1 - RULES.rubLoss;
    }
  }
  const forBud = new Float64Array(count);
  const gets = new Float64Array(count);
  const mainPart = new Float64Array(count);
  const sidePart = new Float64Array(count);
  let toShare = (1 - params.rootShare) * made + before.rootEnergy;
  // A bud can only use so much. What is left over goes round again to the others.
  for (let round = 0; round < ROUNDS && toShare > 0 && wants[0]! > 0; round++) {
    gets.fill(0);
    gets[0] = toShare;
    toShare = 0;
    for (let i = 0; i < count; i++) {
      const p = parent[i]!;
      if (p >= 0) {
        if (dies[i] || !nodes[i]!.alive) continue;
        gets[i] = wants[i]! * (nodes[i]!.axis === "main" ? mainPart[p]! : sidePart[p]!);
      }
      gets[i]! *= loss[i]!;
      const m = main[i]!;
      const forMain = m >= 0 ? wants[m]! : asks[i]!;
      const total = params.lambda * forMain + (1 - params.lambda) * Math.max(0, wants[i]! - forMain);
      mainPart[i] = total > 0 ? (gets[i]! * params.lambda) / total : 0;
      sidePart[i] = total > 0 ? (gets[i]! * (1 - params.lambda)) / total : 0;
      if (asks[i]! <= 0) continue;
      const v = forBud[i]! + asks[i]! * (m >= 0 ? sidePart[i]! : mainPart[i]!);
      forBud[i] = Math.min(v, FULL);
      if (v < FULL) continue;
      toShare += v - FULL;
      asks[i] = 0;
    }
    wants.set(asks);
    for (let i = count - 1; i > 0; i--) if (!dies[i] && nodes[i]!.alive) wants[parent[i]!]! += wants[i]!;
  }

  // 6. New shoots.
  let nextId = before.nextId;
  let unused = toShare;
  const grown: [from: number, pieces: number][] = [];
  for (let i = 0; i < count; i++) {
    const n = nodes[i]!;
    if (dies[i] || !n.alive || (parent[i]! >= 0 && dies[parent[i]!])) {
      if (parent[i]! >= 0) dies[i] = 1;
      n.alive = n.alive && i === 0;
      if (n.bud !== "spent") n.bud = "dead";
      continue;
    }
    if (n.bud !== "active" && n.bud !== "dormant") continue;
    const v = forBud[i]!;
    const many = Math.min(LONGEST, Math.floor(v));
    if (many < 1) {
      unused += v;
      n.bud = "dormant";
      continue;
    }
    const step = (params.internodeLength * Math.min(v, many + 1)) / many;
    const random = lucky(n.id);
    random();
    random();
    let way: Vec3 = n.direction;
    let axis: TreeNode["axis"] = "main";
    if (main[i]! >= 0) {
      axis = "side";
      // Buds sit in a spiral around the shoot, about 137.5 degrees apart.
      const turn = n.id * PI * (3 - Math.sqrt(5)) + (random() - 0.5);
      way = tipped(way, params.branchAngle * (0.8 + 0.4 * random()), turn);
      if (sprout[i]) way = unit([way[0], way[1] + 2.5, way[2]]);
    }
    let from = n;
    for (let k = 0; k < many; k++) {
      const pull = shade.pull(from.position);
      const bend: Vec3 = [
        way[0] + params.lightPull * pull[0] + 0.24 * (random() - 0.5),
        way[1] + params.lightPull * pull[1] + params.upPull + 0.24 * (random() - 0.5),
        way[2] + params.lightPull * pull[2] + 0.24 * (random() - 0.5),
      ];
      // A new side shoot leaves at its own angle; the bending starts after its first piece.
      way = size(bend) < 1e-3 || (k === 0 && axis === "side") ? way : unit(bend);
      if (from.position[1] + way[1] * step < LOWEST && way[1] < 0.3) way = unit([way[0], 0.3, way[2]]);
      const position = along(from.position, way, step);
      const next: TreeNode = {
        id: nextId++, parent: from.id, position, direction: unit(minus(position, from.position)),
        axis: k === 0 ? axis : "main", yearMade: year, radius: params.twigRadius, alive: true, bud: "active",
      };
      nodes.push(next);
      from = next;
    }
    n.bud = "spent";
    grown.push([i, many]);
  }

  // 7. Wood gets thicker by what it now carries (pipe rule). Wood already made stays, so cuts never thin a limb.
  const twig = pow(params.twigRadius, params.pipePower);
  const more = new Float64Array(count);
  for (const [i, many] of grown) more[i]! += many * twig;
  for (let i = count - 1; i > 0; i--) if (more[i]! > 0) more[parent[i]!]! += more[i]!;
  for (let i = 0; i < count; i++) {
    if (more[i]! > 0) nodes[i]!.radius = pow(pow(nodes[i]!.radius, params.pipePower) + more[i]!, 1 / params.pipePower);
  }
  for (let i = count, g = 0; g < grown.length; g++) {
    const many = grown[g]![1];
    for (let k = 0; k < many; k++, i++) nodes[i]!.radius = pow((many - k) * twig, 1 / params.pipePower);
  }

  return { ...before, year, nextId, rootEnergy: params.rootShare * made + KEPT * unused, nodes };
}
