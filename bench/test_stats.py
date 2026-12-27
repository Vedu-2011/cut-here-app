import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

import stats

SHAPES = ["open-center", "one-trunk", "neglected", "leaning"]


def rows(method, share, lit=100, setting="normal"):
    return [{"shape": SHAPES[i % 4], "seed": i, "method": method, "setting": setting, "share30": s, "share20": s,
             "lit30": lit, "lit20": lit, "woodRemoved": 0.24} for i, s in enumerate(share)]


class Interval(unittest.TestCase):
    def test_the_same_gain_everywhere_has_no_spread(self):
        b = np.random.default_rng(1).random(240) * 100
        gain, low, high = stats.paired(b + 3, b)
        for x in (gain, low, high):
            self.assertAlmostEqual(x, 3)

    def test_a_known_answer(self):
        # Gains with average exactly 3 and spread exactly 10 over 240 trees: 3 plus or minus 1.96 * 10 / sqrt(240) = 1.27.
        x = np.random.default_rng(2).normal(size=240)
        x = 3 + 10 * (x - x.mean()) / x.std()
        base = np.random.default_rng(3).random(240) * 100
        gain, low, high = stats.paired(base + x, base)
        self.assertAlmostEqual(gain, 3)
        self.assertAlmostEqual(low, 3 - 1.265, delta=0.08)
        self.assertAlmostEqual(high, 3 + 1.265, delta=0.08)

    def test_it_holds_the_truth_95_times_in_100(self):
        rng = np.random.default_rng(4)
        shapes = np.repeat(np.arange(4), 20)
        real = np.array([-5.0, 0, 5, 12])  # the true gain differs by shape. The average is 3
        hits = 0
        for _ in range(1000):
            gains = real[shapes] + rng.normal(size=80) * 10
            _, low, high = stats.paired(gains, np.zeros(80), shapes, draws=1000)
            hits += low <= 3 <= high
        self.assertGreater(hits, 920)
        self.assertLess(hits, 975)

    def test_pairs_matter(self):
        # Trees differ a lot, the gain doesn't. Pairing sees it.
        rng = np.random.default_rng(5)
        base = rng.random(80) * 100
        _, low, _ = stats.paired(base + 2 + rng.normal(size=80), base)
        self.assertGreater(low, 1.5)

    def test_bad_input(self):
        for a, b in (([1, 2], [1]), ([1], [1]), ([1, float("nan")], [1, 2])):
            with self.assertRaises(ValueError):
                stats.paired(a, b)


class Compare(unittest.TestCase):
    def test_points_order_and_losses(self):
        base = np.linspace(0.2, 0.6, 80)
        up = base + 0.05
        up[7] = base[7] - 0.01
        mixed = rows("solver", up)[::-1] + rows("rule", base)
        r = stats.compare(mixed, "solver", "rule")
        self.assertAlmostEqual(r["share30"]["gain"][0], (79 * 5 - 1) / 80)
        self.assertEqual(r["losses"], [(SHAPES[3], 7)])
        self.assertTrue(all(stats.bars(r).values()))

    def test_each_bar_can_fail_alone(self):
        base = np.full(80, 0.4)
        def check(share, lit=100):
            r = stats.compare(rows("solver", share, lit) + rows("rule", base), "solver", "rule")
            return list(stats.bars(r).values())
        self.assertEqual(check(base + 0.029), [False, True, True])
        wild = base + 0.04 + np.where(np.arange(80) < 40, 0.3, -0.3)
        self.assertEqual(check(wild), [True, False, True])
        self.assertEqual(check(base + 0.05, lit=99), [True, True, False])

    def test_missing_or_doubled_trees(self):
        a, b = rows("solver", [0.5] * 8), rows("rule", [0.4] * 8)
        for bad in (a[1:] + b, a + a[:1] + b, a):
            with self.assertRaises(ValueError):
                stats.compare(bad, "solver", "rule")

    def test_worst_shake(self):
        r = []
        for name, gain in (("alpha +25%", 0.04), ("alpha -25%", -0.01), ("lambda +25%", 0.02)):
            r += rows("solver", [0.4 + gain] * 8, setting=name) + rows("rule", [0.4] * 8, setting=name)
        name, gain, count = stats.worst_shake(r, "solver", "rule")
        self.assertEqual((name, count), ("alpha -25%", 3))
        self.assertAlmostEqual(gain, -1)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "r.jsonl"
            path.write_text("".join(json.dumps(x) + "\n" for x in r + rows("rule", [0.4] * 8)))
            normal, shaken = stats.read(path)
            self.assertEqual((len(normal), len(shaken)), (8, 48))


class Whole(unittest.TestCase):
    def setUp(self):
        split = json.loads((Path(stats.__file__).parent / "split.json").read_text())
        names = [f"n{k} {s}25%" for k in range(14) for s in "+-"]
        def make(settings, trees):
            return [{"shape": t["shape"], "seed": t["seed"], "method": m, "setting": s, "files": "x", "cutsHash": h,
                     "settings": len(settings)}
                    for t in trees for m, h in (("solver", "c"), ("rule", None)) for s in settings]
        self.rows, self.shaken = make(["normal"], split["practice"]), make(names, split["practice"])
        self.test_rows = make(["normal"], split["test"])  # made-up rows. No tree is grown

    def test_whole_runs_are_fine(self):
        for rows, shaken in ((self.rows, []), (self.rows, self.shaken), (self.test_rows, [])):
            stats.check_whole(rows, shaken, "solver", "rule")

    def test_parts_and_mixtures_are_not(self):
        other = lambda rows, **new: [rows[0] | new] + rows[1:]
        for rows, shaken, why in (
            (self.rows[2:], [], "79 trees"),
            (self.test_rows[:80], [], "40 trees"),
            (self.rows + self.test_rows, [], "320 trees"),
            (other(self.rows, files="y"), [], "different code"),
            (self.rows, other(self.shaken, files="y"), "different code"),
            (self.rows, other(self.shaken, cutsHash="d"), "other cuts"),
            (self.test_rows, self.shaken, "another tree"),
            (self.rows, self.shaken[1:], "finished"),
            (self.rows, self.shaken[56:], "finished"),
            (self.rows, [r for r in self.shaken if r["setting"] != "n0 +25%"], "finished"),
        ):
            with self.assertRaisesRegex(ValueError, why):
                stats.check_whole(rows, shaken, "solver", "rule")


if __name__ == "__main__":
    unittest.main()
