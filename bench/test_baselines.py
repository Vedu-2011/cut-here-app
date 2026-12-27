import json
import unittest
from pathlib import Path

import numpy as np

import baselines as b
import engine
from handmade import LEAFY, bushy, piece, tree
from score import wood_removed

SPLIT = json.loads((Path(__file__).parent / "split.json").read_text())


def stick(id, parent, at, axis="main", **more):
    return piece(id, parent, at, axis, **{"radius": 0.01, "made": 9, **more})


def cross_tree():
    """A trunk with four arms. 10 and 20 cross. 30 stands straight up. 40 lies flat, alone."""
    return tree([
        stick(0, None, (0, 0, 0)), stick(1, 0, (0, 1, 0), made=1), stick(2, 1, (0, 3, 0), made=1), stick(3, 2, (0, 5, 0), made=1),
        stick(10, 1, (1, 1, 0), "side"), stick(11, 10, (1, 1, 1)), stick(12, 11, (1, 1.2, 1.6)),
        stick(20, 2, (0.5, 3, 0.5), "side"), stick(21, 20, (1.005, 0.9, 0.5)),
        stick(30, 2, (0.1, 3.05, 0), "side"), stick(31, 30, (0.15, 4, 0)),
        stick(40, 1, (-1, 1, 0), "side"),
    ])


class Order(unittest.TestCase):
    def setUp(self):
        self.rows = {r["id"]: r for r in b.branch_table(cross_tree(), LEAFY)}

    def test_table(self):
        self.assertEqual(set(self.rows), {10, 20, 30, 40})
        self.assertEqual(self.rows[10]["crosses"], [20])
        self.assertEqual(self.rows[20]["crosses"], [10])
        self.assertEqual(self.rows[30]["crosses"] + self.rows[40]["crosses"], [])
        self.assertLess(self.rows[30]["degreesFromUp"], 10)
        self.assertAlmostEqual(self.rows[40]["degreesFromUp"], 90)
        self.assertEqual({r["growsFrom"] for r in self.rows.values()}, {0})

    def test_upright_then_crossing_then_shaded(self):
        order = b.rule_order(list(self.rows.values()))
        smaller, bigger = sorted((10, 20), key=lambda i: self.rows[i]["share"])
        self.assertEqual(order[:2], [(30, None), (smaller, bigger)])
        dark = [self.rows[i]["light"] for i, rival in order[2:]]
        self.assertEqual(dark, sorted(dark))
        self.assertEqual(len(order), 2 + 4)

    def test_a_crossing_is_left_alone_once_the_rival_is_gone(self):
        t = bushy(3, 400)
        rows = b.branch_table(t, LEAFY)
        ids = sorted((r for r in rows if 0.01 <= r["share"] <= 0.1 and not r["crosses"]), key=lambda r: r["share"])[:2]
        first, second = ids[0]["id"], ids[1]["id"]
        wood = b.Wood(t)  # leave the limbs these two sit on, or the two would come off with them
        rest = [(r["id"], None) for r in rows if not {first, second} & {r["id"], *wood.beyond(r["id"])}]
        cut = [c["node"] for c in b.fill_budget(t, [(first, None), (second, first)] + rest)]
        self.assertIn(first, cut)
        self.assertNotIn(second, cut)

    def test_a_branch_never_crosses_the_limb_it_grows_from(self):
        # A thick trunk of short pieces, and a slanted branch whose second piece still touches it.
        rows = [stick(k, k - 1 if k else None, (0, k / 10, 0), radius=0.09) for k in range(12)]
        rows += [stick(20, 5, (0.07, 0.57, 0), "side"), stick(21, 20, (0.14, 0.64, 0)), stick(22, 21, (0.6, 0.7, 0))]
        rows += [stick(30, 21, (0.14, 0.7, 0.1), "side"), stick(31, 30, (0.02, 0.9, 0.05))]  # comes back to the trunk
        by = {r["id"]: r["crosses"] for r in b.branch_table(tree(rows), LEAFY)}
        self.assertEqual(by, {20: [], 30: [0]})

    def test_bar_gap(self):
        u = np.array([1.0, 0, 0])
        gap = lambda q, v: float(b.bar_gap(np.zeros(3), u, np.array([q], float), np.array([v], float))[0])
        self.assertAlmostEqual(gap((0.5, -1, 0.3), (0, 2, 0)), 0.3)  # they cross in the middle
        self.assertAlmostEqual(gap((0, 0, 0.4), (1, 0, 0)), 0.4)  # side by side
        self.assertAlmostEqual(gap((4, 4, 0), (1, 0, 0)), 5)  # end to end
        rng = np.random.default_rng(1)
        grid = np.linspace(0, 1, 201)
        for _ in range(50):
            p, u2, q, v = rng.normal(size=(4, 3))
            slow = min(np.linalg.norm(p + s * u2 - q - grid[:, None] * v, axis=1).min() for s in grid)
            fast = float(b.bar_gap(p, u2, q[None], v[None])[0])
            self.assertLessEqual(fast, slow + 1e-12)
            self.assertAlmostEqual(fast, slow, delta=0.03)


class Budget(unittest.TestCase):
    def test_outside_23_to_25_is_an_error(self):
        for removed in (0, 0.2299, 0.2501, 1):
            with self.assertRaisesRegex(ValueError, "23 to 25%"):
                b.check_budget("rule", removed)
        for removed in (0.23, 0.24, 0.25):
            b.check_budget("rule", removed)
        b.check_budget("none", 0)
        with self.assertRaises(ValueError):
            b.check_budget("none", 0.01)

    def test_a_tree_that_cannot_be_cut_right_is_an_error(self):
        t = tree([piece(0, None, (0, 0, 0)), piece(1, 0, (0, 1, 0)), piece(2, 1, (1, 1, 0), "side")])
        with self.assertRaisesRegex(ValueError, "no way"):
            b.random_cuts(t, LEAFY)

    def test_dead_side_branches_come_off_free(self):
        t = bushy(3, 400)
        dead = next(n for n in reversed(t["nodes"]) if n["axis"] == "side")
        dead["alive"], dead["bud"] = False, "dead"
        for method in ("random", "rule"):
            self.assertIn({"node": dead["id"], "kind": "thin"}, b.BASELINES[method](t, LEAFY))

    def test_shortening_when_no_whole_branch_fits(self):
        # Two arms of 40% each on a 20% trunk: only a shortened arm can take off 24%.
        nodes = [piece(0, None, (0, 0, 0)), piece(1, 0, (0, 2, 0))]
        for first, way in ((10, 1), (110, -1)):
            nodes.append(piece(first, 1, (way * 0.05, 2, 0), "side"))
            nodes += [piece(first + k, first + k - 1, (way * 0.05 * (k + 1), 2, 0)) for k in range(1, 80)]
        for method in ("random", "rule"):
            cuts = b.BASELINES[method](tree(nodes), LEAFY)
            self.assertEqual([c["kind"] for c in cuts], ["head"])


class EveryPracticeTree(unittest.TestCase):
    """Through the real `cut` command, on stub trees of every practice seed. Stub wood is fine here: nothing is scored
    or saved. Test seeds are never grown."""


def _all(shape):
    def check(self):
        tried = 0
        for t in [t for t in SPLIT["practice"] if t["shape"] == shape]:
            grown = engine.grow(t["seed"], shape, t["years"])
            # Some stub trees are so small that no whole number of their equal pieces is 23 to 25%. Then it must refuse.
            pieces = len(grown["nodes"]) - 1
            if not any(0.23 <= k / pieces <= 0.25 for k in range(pieces)):
                for method in ("random", "rule"):
                    self.assertRaisesRegex(ValueError, "no way", b.BASELINES[method], grown, LEAFY)
                continue
            tried += 1
            parent = {n["id"]: n["parent"] for n in grown["nodes"]}
            for method, choose in b.BASELINES.items():
                cuts = choose(grown, LEAFY)
                after = engine.cut(grown, engine.cuts_file(grown, cuts))
                b.check_budget(method, wood_removed(grown, after))
                self.assertEqual(cuts, choose(grown, LEAFY))  # same tree, same cuts
                self.assertEqual(len(cuts), len({c["node"] for c in cuts}))
                standing = {n["id"] for n in grown["nodes"]} - {c["node"] for c in cuts if c["kind"] == "thin"}
                self.assertTrue(all(parent[c["node"]] in standing for c in cuts))
        self.assertGreaterEqual(tried, 14)
    return check


for _shape in ("open-center", "one-trunk", "neglected", "leaning"):
    setattr(EveryPracticeTree, "test_" + _shape.replace("-", "_"), _all(_shape))


class BigBush(unittest.TestCase):
    def test_a_crowded_tree(self):
        for seed in range(2):
            t = bushy(seed, 2500)
            for method in ("random", "rule"):
                cuts = b.BASELINES[method](t, LEAFY)
                after = engine.cut(t, engine.cuts_file(t, cuts))
                b.check_budget(method, wood_removed(t, after))
                self.assertLess(len(cuts), 60)


if __name__ == "__main__":
    unittest.main()
