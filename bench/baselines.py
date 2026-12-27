"""The rivals: no cuts, random cuts, and a simple rule a careful gardener could follow.

Random and the rule pick from the same branches and fill the same budget the same way. Only the order differs:
- first they take off dead side branches, which cost nothing;
- then branches of 1 to 10% of the tree's live wood, in their own order, skipping any that would pass 25%;
- short of 24%, smaller and bigger branches in the same order; short of 23%, one branch is shortened to land inside.

The rule's order: 1. the upright branches (within 30 degrees of straight up), most upright first; 2. where two branches
cross, the smaller one; 3. the most shaded branches.
"""
import math

import numpy as np

from score import Pieces, light

LEAST, AIM, MOST = 0.23, 0.24, 0.25
USUAL = (0.01, 0.10)  # share of live wood in one ordinary cut. More than that is a main limb
UPRIGHT = 30  # degrees from straight up
CROSSING = 0.02  # meters of air between two branches that count as crossing
ROUNDING = 1e-9  # adding up thousands of lengths is off by less than this


def check_budget(method, removed):
    """Every method except "none" takes off 23 to 25% of the live branch length. Anything else stops the run."""
    if method == "none":
        if removed != 0:
            raise ValueError(f"none: took off {removed:.4%}, but it must not cut")
    elif not LEAST - ROUNDING <= removed <= MOST + ROUNDING:
        raise ValueError(f"{method}: took off {removed:.4%} of the live wood. It must be 23 to 25%")


class Wood:
    """The tree as branches. A branch is named by its first piece. The trunk has the name of the foot node."""

    def __init__(self, tree):
        self.nodes = {n["id"]: n for n in tree["nodes"]}
        self.kids = {i: [] for i in self.nodes}
        self.branch = {}
        for n in tree["nodes"]:  # parents come first
            i, up = n["id"], n["parent"]
            if up is not None:
                self.kids[up].append(i)
            self.branch[i] = i if up is None or n["axis"] == "side" else self.branch[up]
        self.trunk = tree["nodes"][0]["id"]
        p = Pieces(tree)
        self.carries = {self.trunk: 0.0} | {int(i): float(x) if a else 0.0 for i, x, a in zip(p.id, p.length, p.alive)}
        for n in reversed(tree["nodes"]):  # live wood from this piece out, itself included
            if n["parent"] is not None:
                self.carries[n["parent"]] += self.carries[n["id"]]
        self.total = self.carries[self.trunk]
        self.gone = set()

    def beyond(self, i):
        out = list(self.kids[i])
        for k in out:
            out += self.kids[k]
        return out

    def take(self, i, whole):
        """Cut at `i`: the whole branch, or only what is beyond it."""
        lost = self.beyond(i) + ([i] if whole else [])
        amount = self.carries[i] if whole else sum(self.carries[k] for k in self.kids[i] if k not in self.gone)
        self.gone.update(lost)
        up = self.nodes[i]["parent"] if whole else i
        while up is not None:
            self.carries[up] -= amount
            up = self.nodes[up]["parent"]


def crossings(tree, wood):
    """Pairs of branches with live wood closer than CROSSING, bark to bark. A branch never crosses the limb it grows from:
    where they join, they always touch."""
    p = Pieces(tree)
    live = np.flatnonzero(p.alive)
    a, e, r = p.start[live], (p.end - p.start)[live], p.radius[live]
    ids = p.id[live]
    ups = np.array([wood.nodes[int(i)]["parent"] for i in ids], dtype=np.int64)
    middle, half = a + e / 2, p.length[live] / 2
    grows_from = {b: wood.branch[n["parent"]] for b, n in wood.nodes.items() if wood.branch[b] == b != wood.trunk}
    pairs = set()
    for i in range(len(live)):
        far = np.linalg.norm(middle[i + 1:] - middle[i], axis=1)
        j = i + 1 + np.flatnonzero(far < half[i] + half[i + 1:] + r[i] + r[i + 1:] + CROSSING)
        j = j[(ups[j] != ups[i]) & (ups[j] != ids[i]) & (ids[j] != ups[i])]
        if len(j) == 0:
            continue
        close = bar_gap(a[i], e[i], a[j], e[j]) < r[i] + r[j] + CROSSING
        for k in j[close]:
            one, two = wood.branch[int(ids[i])], wood.branch[int(ids[k])]
            if one != two and grows_from.get(one) != two and grows_from.get(two) != one:
                pairs.add((min(one, two), max(one, two)))
    return sorted(pairs)


def bar_gap(p, u, q, v):
    """Shortest distance from the bar p, p+u to each of the bars q, q+v."""
    def to_bar(point, start, along):
        t = np.clip(((point - start) * along).sum(-1) / (along * along).sum(-1), 0, 1)
        return np.linalg.norm(start + t[..., None] * along - point, axis=-1)

    best = np.minimum.reduce([to_bar(p, q, v), to_bar(p + u, q, v), to_bar(q, p, u), to_bar(q + v, p, u)])
    w = p - q
    uu, uv, vv, uw, vw = u @ u, v @ u, (v * v).sum(1), w @ u, (w * v).sum(1)
    flat = uu * vv - uv * uv
    ok = flat > 1e-12 * uu * vv
    safe = np.where(ok, flat, 1)
    s, t = (uv * vw - vv * uw) / safe, (uu * vw - uv * uw) / safe
    ok &= (s >= 0) & (s <= 1) & (t >= 0) & (t <= 1)
    inside = np.linalg.norm(w + s[:, None] * u - t[:, None] * v, axis=1)
    return np.where(ok, np.minimum(best, inside), best)


def branch_table(tree, leaf):
    """One row per live side branch: everything the simple rule knows. The plain-AI rival gets this same table."""
    wood = Wood(tree)
    ids, lit = light(tree, leaf)
    lit = {int(i): float(x) for i, x in zip(ids, lit)}
    crosses = {}
    for a, b in crossings(tree, wood):
        crosses.setdefault(a, []).append(b)
        crosses.setdefault(b, []).append(a)
    rows = []
    for b in wood.nodes:
        n = wood.nodes[b]
        if wood.branch[b] != b or b == wood.trunk or not n["alive"]:
            continue
        end = b
        while main := [k for k in wood.kids[end] if wood.nodes[k]["axis"] == "main" and wood.nodes[k]["alive"]]:
            end = main[0]
        foot = np.array(wood.nodes[n["parent"]]["position"])
        way = np.array(wood.nodes[end]["position"]) - foot
        young = [lit[k] for k in [b, *wood.beyond(b)] if k in lit]
        rows.append({
            "id": b,
            "growsFrom": wood.branch[n["parent"]],
            "share": wood.carries[b] / wood.total,
            "degreesFromUp": math.degrees(math.acos(np.clip(way[1] / (np.linalg.norm(way) or 1), -1, 1))),
            "heightOfBase": float(foot[1]),
            "thickness": 2 * n["radius"],
            "age": tree["year"] - n["yearMade"] + 1,
            "youngPieces": len(young),
            "light": sum(young) / len(young) if young else 0.0,  # average over its young wood on the uncut tree
            "crosses": crosses.get(b, []),
        })
    return rows


def rule_order(rows):
    """[(branch, rival)]. A branch with a rival is only cut while that rival is still there."""
    by_id = {r["id"]: r for r in rows}
    upright = [r for r in rows if r["degreesFromUp"] <= UPRIGHT]
    order = [(r["id"], None) for r in sorted(upright, key=lambda r: (r["degreesFromUp"], r["id"]))]
    fights = {}
    for r in rows:
        for other in r["crosses"]:
            if other not in by_id or (r["share"], r["id"]) < (by_id[other]["share"], other):  # not in there = the trunk
                fights.setdefault(r["id"], []).append(other)
    for loser in sorted(fights, key=lambda i: (-len(fights[i]), i)):
        order += [(loser, rival) for rival in fights[loser]]
    return order + [(r["id"], None) for r in sorted(rows, key=lambda r: (r["light"], r["id"]))]


def fill_budget(tree, order):
    """Cuts that take off 23 to 25% of the live wood, going down `order`."""
    wood = Wood(tree)
    cuts = []

    def cut(i, kind):
        wood.take(i, kind == "thin")
        cuts.append({"node": i, "kind": kind})

    for i, n in wood.nodes.items():
        if n["axis"] == "side" and not n["alive"] and wood.nodes[n["parent"]]["alive"]:
            cut(i, "thin")

    removed = lambda: 1 - wood.carries[wood.trunk] / wood.total
    for low, high in (USUAL, (0, 1)):
        for i, rival in order:
            if removed() >= AIM:
                break
            if i in wood.gone or rival in wood.gone:
                continue
            share = wood.carries[i] / wood.total
            if low <= share <= high and removed() + share <= MOST + ROUNDING:
                cut(i, "thin")

    if removed() < LEAST - ROUNDING:
        place = {}
        for k, (i, _) in enumerate(order):
            place.setdefault(i, k)
        fits = []
        for i in wood.nodes:
            if i in wood.gone or i == wood.trunk:
                continue
            share = sum(wood.carries[k] for k in wood.kids[i] if k not in wood.gone) / wood.total
            if share > 0 and LEAST - ROUNDING <= removed() + share <= MOST + ROUNDING:
                fits.append((place.get(wood.branch[i], len(order)), i))
        if not fits:
            raise ValueError(f"tree {tree['seed']}: no way to take off 23 to 25% (stuck at {removed():.2%})")
        cut(min(fits)[1], "head")
    # A cut inside a branch that came off later is no cut at all.
    left = {c["node"] for c in cuts if c["kind"] == "head" or wood.nodes[c["node"]]["parent"] not in wood.gone}
    return [c for c in cuts if c["node"] in left and not (c["kind"] == "head" and c["node"] in wood.gone)]


def no_cuts(tree, leaf):
    return []


def random_cuts(tree, leaf):
    wood = Wood(tree)
    live = [i for i in wood.nodes if wood.branch[i] == i != wood.trunk and wood.nodes[i]["alive"]]
    luck = np.random.default_rng([tree["seed"], 20261227])  # same tree, same cuts
    return fill_budget(tree, [(live[k], None) for k in luck.permutation(len(live))])


def simple_rule(tree, leaf):
    return fill_budget(tree, rule_order(branch_table(tree, leaf)))


BASELINES = {"none": no_cuts, "random": random_cuts, "rule": simple_rule}
