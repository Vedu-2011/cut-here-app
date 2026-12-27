"""The light judge. It reads a tree file and says how much of the open sky each young twig can see.

    python3 bench/score.py tree.json [--before uncut.json] [--provisional]

It never imports, copies or reads the app's light code. It shares only the definitions in src/contract.ts:
young wood = live pieces aged 1 to 3; light is taken at the middle of each piece; one piece = one spot.

How the light is worked out
- Sky: evenly bright. A spot's light is what a small level sensor there would get, next to one in the open (= 1).
  Straight rays, all worth the same, are packed toward straight up, because a level sensor sees low sky at a slant.
- Wood: every piece, alive or dead, is a solid round bar with round ends. A ray that touches one is lost.
- Walls: solid upright rectangles.
- Leaves: young wood carries `leafAreaPerMeter` square meters of leaf per meter. The leaves of each 10 cm or less are
  spread evenly in a round puff that reaches `leafReach` out from the wood. A ray that runs s meters through a puff
  keeps exp(-0.5 * leaf area per cubic meter * s) of its light. 0.5 is for leaves that face every way.
- A piece's own bar and own puffs don't shade it.
- If a thick limb swallows the middle of a twig, the spot moves straight out to that limb's bark. Otherwise such a twig
  would read 0 whatever anyone cut.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

from make_split import BAND, TEST

RAYS = 256
CELL = 0.1  # meters. Only for finding what is near a ray. It changes the speed, never the answer.
PUFF_EVERY = 0.1  # meters of twig per leaf puff
LEAF_FACING = 0.5
BARK = 1e-6  # meters. A spot moved out of a limb lands this far outside it
GOOD, FAIR = 0.30, 0.20  # share of full sun
LEAF_FILE = Path(__file__).parent / "leafsize.json"


def leaf_size(provisional=False):
    leaf = json.loads(LEAF_FILE.read_text())
    if leaf["status"] != "frozen" and not provisional:
        raise ValueError("leaf size isn't frozen yet (bench/leafsize.json), so this score wouldn't count")
    return leaf


def sky(rays=RAYS):
    """Unit directions, y up. Even on the flat disc below the dome, so each is worth the same to a level sensor."""
    i = np.arange(rays) + 0.5
    r = np.sqrt(i / rays)
    turn = i * math.pi * (3 - math.sqrt(5))
    return np.stack([r * np.cos(turn), np.sqrt(1 - r * r), r * np.sin(turn)], axis=1)


class Pieces:
    """A tree's wood as arrays, one row per piece. The foot of the trunk has no length, so it is left out."""

    def __init__(self, tree):
        at = {n["id"]: n["position"] for n in tree["nodes"]}
        wood = [n for n in tree["nodes"] if n["parent"] is not None]
        self.id = np.array([n["id"] for n in wood], dtype=np.int64)
        self.start = np.array([at[n["parent"]] for n in wood], dtype=float).reshape(-1, 3)
        self.end = np.array([n["position"] for n in wood], dtype=float).reshape(-1, 3)
        self.radius = np.array([n["radius"] for n in wood], dtype=float)
        self.alive = np.array([n["alive"] for n in wood], dtype=bool)
        age = tree["year"] - np.array([n["yearMade"] for n in wood], dtype=np.int64) + 1
        self.young = self.alive & (age <= 3)
        self.length = np.linalg.norm(self.end - self.start, axis=1)


def live_length(tree):
    p = Pieces(tree)
    return float(p.length[p.alive].sum())


def wood_removed(before, after):
    """Share of all live branch length, trunk included, that the cuts took off. `after` is before any regrowth."""
    return 1 - live_length(after) / live_length(before)


def ranges(starts, counts):
    """[starts[0], starts[0]+1, ...] for each start, one after another."""
    ends = np.cumsum(counts)
    return np.arange(ends[-1] if len(ends) else 0) + np.repeat(starts - (ends - counts), counts)


def near(low, high, spots):
    """Pairs (thing, spot) where a flat spot may lie in a thing's flat box. Every true pair is in there, once."""
    lo = np.floor(np.maximum(low, spots.min(0)) / CELL).astype(np.int64)
    hi = np.floor(np.minimum(high, spots.max(0)) / CELL).astype(np.int64)
    span = np.maximum(hi - lo + 1, 0)
    boxes = span[:, 0] * span[:, 1]
    thing = np.repeat(np.arange(len(low)), boxes)
    step = ranges(np.zeros_like(boxes), boxes)
    wide = span[thing, 0]
    cell = np.floor(spots / CELL).astype(np.int64)
    first = cell.min(0)
    across = cell[:, 0].max() - first[0] + 1
    key = (cell[:, 1] - first[1]) * across + cell[:, 0] - first[0]
    order = np.argsort(key, kind="stable")
    want = (lo[thing, 1] + step // wide - first[1]) * across + lo[thing, 0] + step % wide - first[0]
    left = np.searchsorted(key[order], want, "left")
    count = np.searchsorted(key[order], want, "right") - left
    return np.repeat(thing, count), order[ranges(left, count)]


def out_of_the_wood(p, own):
    """The middle of each young piece, moved out to the bark if other wood swallows it."""
    spots = (p.start[own] + p.end[own]) / 2
    axis = p.end - p.start
    floor, r = [0, 2], p.radius[:, None]
    low, high = np.minimum(p.start, p.end) - r, np.maximum(p.start, p.end) + r
    for _ in range(20):  # leaving one piece of a bent limb can mean entering the next
        bar, s = near(low[:, floor], high[:, floor], spots[:, floor])
        keep = own[s] != bar
        bar, s = bar[keep], s[keep]
        w = spots[s] - p.start[bar]
        t = np.clip((w * axis[bar]).sum(1) / p.length[bar] ** 2, 0, 1)
        out = w - t[:, None] * axis[bar]
        depth = p.radius[bar] - np.linalg.norm(out, axis=1)
        deep = depth > 0
        if not deep.any():
            break
        bar, s, out, depth = bar[deep], s[deep], out[deep], depth[deep]
        order = np.lexsort((bar, -depth, s))  # the deepest first for each spot
        first = order[np.unique(s[order], return_index=True)[1]]
        bar, s, out = bar[first], s[first], out[first]
        far = np.linalg.norm(out, axis=1)
        middle = far < 1e-9  # right on the limb's middle line: leave the way the twig points, else any way
        if middle.any():
            along = axis[bar[middle]] / p.length[bar[middle]][:, None]
            for way in (axis[own[s[middle]]], np.eye(3)[np.abs(along).argmin(1)]):
                way = way - (way * along).sum(1)[:, None] * along
                size = np.linalg.norm(way, axis=1)
                use = (np.linalg.norm(out[middle], axis=1) < 1e-9) & (size > 1e-9)
                part = np.flatnonzero(middle)[use]
                spots[s[part]] -= out[part]
                out[part] = way[use]
            far = np.linalg.norm(out, axis=1)
        spots[s] += out * ((p.radius[bar] + BARK) / far - np.where(middle, 0, 1))[:, None]
    return spots


def behind_wall(spots, d, wall):
    (x0, z0), (x1, z1) = wall["from"], wall["to"]
    ex, ez = x1 - x0, z1 - z0
    cross = d[0] * ez - d[2] * ex
    if cross == 0:
        return np.zeros(len(spots), dtype=bool)  # The ray runs along the wall.
    ax, az = x0 - spots[:, 0], z0 - spots[:, 2]
    far = (ax * ez - az * ex) / cross
    along = (ax * d[2] - az * d[0]) / cross
    up = spots[:, 1] + far * d[1]
    return (far > 0) & (along >= 0) & (along <= 1) & (up >= 0) & (up <= wall["height"])


def light(tree, leaf, rays=RAYS):
    """(ids, light) for every piece of young wood. 1 = the whole open sky."""
    p = Pieces(tree)
    own = np.flatnonzero(p.young)
    if len(own) == 0:
        return p.id[own], np.zeros(0)
    spots = out_of_the_wood(p, own)
    axis = p.end - p.start

    reach = leaf["leafReach"]
    puffs = np.maximum(np.ceil(p.length[own] / PUFF_EVERY - 1e-9), 1).astype(np.int64)
    puff_of = np.repeat(np.arange(len(own)), puffs)  # which spot's piece it belongs to
    share = (ranges(np.zeros_like(puffs), puffs) + 0.5) / puffs[puff_of]
    puff_at = p.start[own][puff_of] + share[:, None] * axis[own][puff_of]
    leaf_area = leaf["leafAreaPerMeter"] * p.length[own][puff_of] / puffs[puff_of]
    fog = LEAF_FACING * leaf_area / (4 / 3 * math.pi * reach**3)

    total = np.zeros(len(own))
    for d in sky(rays):
        side = np.cross(d, [0.0, 0.0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0.0, 0.0])
        side /= np.linalg.norm(side)
        flat = np.stack([side, np.cross(d, side)], axis=1)  # looking along the ray
        spot2, spot_far = spots @ flat, spots @ d
        lost = np.zeros(len(own), dtype=bool)

        a2, b2 = p.start @ flat, p.end @ flat
        r = p.radius[:, None]
        bar, s = near(np.minimum(a2, b2) - r, np.maximum(a2, b2) + r, spot2)
        keep = own[s] != bar
        bar, s = bar[keep], s[keep]
        e2 = b2[bar] - a2[bar]
        size = (e2 * e2).sum(1)
        w2 = spot2[s] - a2[bar]
        t = np.clip((w2 * e2).sum(1) / np.where(size > 0, size, 1), 0, 1)
        gap = w2 - t[:, None] * e2
        hit = (gap * gap).sum(1) < p.radius[bar] ** 2
        bar, s, t = bar[hit], s[hit], t[hit]
        # The ray's whole line goes through this bar. The spot is outside it, so the bar is all ahead or all behind.
        ahead = (p.start[bar] + t[:, None] * axis[bar]) @ d > spot_far[s]
        # ...unless the spot is still inside it, in a knot of limbs with no way out. Then the sky behind the bark is lost.
        w = spots[s] - p.start[bar]
        t3 = np.clip((w * axis[bar]).sum(1) / p.length[bar] ** 2, 0, 1)
        out = w - t3[:, None] * axis[bar]
        inside = (out * out).sum(1) < p.radius[bar] ** 2
        lost[s[np.where(inside, out @ d < 0, ahead)]] = True

        for wall in tree["walls"]:
            lost |= behind_wall(spots, d, wall)

        c2 = puff_at @ flat
        puff, s = near(c2 - reach, c2 + reach, spot2)
        gap = c2[puff] - spot2[s]
        half2 = reach**2 - (gap * gap).sum(1)
        keep = (half2 > 0) & (puff_of[puff] != s)
        puff, s, half = puff[keep], s[keep], np.sqrt(half2[keep])
        middle = puff_at[puff] @ d - spot_far[s]
        path = np.maximum(middle + half, 0) - np.maximum(middle - half, 0)
        dim = np.bincount(s, weights=fog[puff] * path, minlength=len(own))

        total += np.where(lost, 0, np.exp(-dim))
    return p.id[own], total / rays


def score(tree, leaf, rays=RAYS, final_test=False):
    """The numbers that count. Refuses fake trees, and refuses test trees outside the one test run."""
    if tree["engine"] == "stub":
        raise ValueError("this tree is from the stub engine. It is fake wood, so it is never scored")
    if tree["seed"] // BAND == TEST // BAND and not final_test:
        raise ValueError(f"seed {tree['seed']} is a test tree. Test trees are scored once, by run.py --set test")
    _, lit = light(tree, leaf, rays)
    spots = len(lit)
    good, fair = int((lit >= GOOD).sum()), int((lit >= FAIR).sum())
    return {
        "share30": good / spots if spots else 0.0,  # no young wood left = nothing gets light
        "share20": fair / spots if spots else 0.0,
        "lit30": good,
        "lit20": fair,
        "spots": spots,
    }


def main():
    ask = argparse.ArgumentParser(description="Score one tree file.")
    ask.add_argument("tree")
    ask.add_argument("--before", help="the tree before the cuts, to get the wood removed (no regrowth in between)")
    ask.add_argument("--provisional", action="store_true", help="allow a leaf size that isn't frozen yet")
    args = ask.parse_args()
    try:
        tree = json.loads(Path(args.tree).read_text())["tree"]
        result = score(tree, leaf_size(args.provisional))
        if args.before:
            result["woodRemoved"] = wood_removed(json.loads(Path(args.before).read_text())["tree"], tree)
    except (OSError, ValueError, KeyError) as e:
        sys.exit(f"score.py: {e}")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
