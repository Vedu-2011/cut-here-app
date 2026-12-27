"""Hand-made trees whose light can be worked out with a pencil. The working is next to each one."""
import ast
import contextlib
import io
import json
import math
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

import score
from handmade import BARE, LEAFY, bushy, piece, tree, twig

HERE = Path(__file__).parent


def lit(t, leaf=BARE, rays=score.RAYS):
    """Light on the one twig of `twig()`."""
    ids, light = score.light(t, leaf, rays)
    return float(light[list(ids).index(2)])


def wire(to):
    """Wood too thin to see, coming in from far away, to hang a blocker on."""
    return [piece(5, 0, (50, 0.01, 7), radius=1e-7), piece(3, 5, to, radius=1e-7)]


def wall(z, height):
    return {"from": [-5000, z], "to": [5000, z], "height": height}


class ByHand(unittest.TestCase):
    def test_open_twig_gets_everything(self):
        self.assertEqual(lit(twig()), 1)
        self.assertEqual(lit(twig(), LEAFY), 1)  # its own leaves don't count

    def test_twig_under_a_solid_roof_gets_nothing(self):
        # Dead bars 1 m thick side by side, 61 m by 61 m, their undersides 0.5 m above the twig.
        rows = [piece(3, 1, (-30, 2, -30), radius=1e-6, alive=False)]
        for k in range(61):
            x = 30 if k % 2 == 0 else -30
            rows.append(piece(len(rows) + 3, len(rows) + 2, (x, 2, k - 30), radius=0.55, alive=False))
            rows.append(piece(len(rows) + 3, len(rows) + 2, (x, 2, k - 29), radius=0.55, alive=False))
        self.assertEqual(lit(twig(*rows)), 0)

    def test_half_the_sky_blocked_by_a_ball(self):
        # A ball of radius R, its middle D straight up, hides the cone sin(a) = R/D. A level sensor loses sin(a)^2.
        # R = 1, D = sqrt(2): it loses exactly half. A very short thick bar is a ball.
        up = 1 + math.sqrt(2)
        ball = [*wire((0, up, 0)), piece(4, 3, (0, up + 1e-9, 0), radius=1, alive=False)]
        self.assertAlmostEqual(lit(twig(*ball)), 0.5, delta=0.005)

    def test_half_the_sky_blocked_by_a_wall(self):
        self.assertAlmostEqual(lit(twig(walls=[wall(0.01, 1000)])), 0.5, delta=0.005)

    def test_a_low_wall(self):
        # A long wall whose top is at angle a above the twig hides (1 - cos a) / 2. Here a = 60 degrees: a quarter.
        self.assertAlmostEqual(lit(twig(walls=[wall(1, 1 + math.sqrt(3))])), 0.75, delta=0.005)

    def test_walls_stop_at_their_ends_and_at_their_top(self):
        self.assertEqual(lit(twig(walls=[wall(1, 0.99)])), 1)
        self.assertEqual(lit(twig(walls=[{"from": [50, 1], "to": [50.001, 1], "height": 0.99}])), 1)
        # Half of the endless wall hides half as much.
        half = {"from": [0, 0.001], "to": [5000, 0.001], "height": 5000}
        # A corner of the sky is the hardest thing for a few rays, so this one uses more.
        self.assertAlmostEqual(lit(twig(walls=[half]), rays=4096), 0.75, delta=0.005)

    def test_wood_below_the_twig_takes_nothing(self):
        self.assertEqual(lit(twig(piece(3, 1, (4, 0.5, 0), radius=0.4))), 1)

    def test_a_twig_sunk_in_a_trunk_loses_the_sky_behind_the_bark(self):
        # A trunk 20 cm thick, 1 mm to the side of the twig's middle: half the sky.
        trunk = [piece(3, 0, (-0.001, 0.0001, 0), radius=1e-6), piece(4, 3, (-0.001, 9, 0), radius=0.1)]
        self.assertAlmostEqual(lit(twig(*trunk)), 0.5, delta=0.005)

    def test_it_does_not_matter_how_many_pieces_the_trunk_has(self):
        # A flat shoot that starts in the middle of a tall trunk. Out on the bark it sees half the sky.
        for radius in (0.03, 0.06, 0.08, 0.12):
            for turn in (0, 1, 2.5):
                for steps in (1, 90):
                    rows = [piece(0, None, (0, 0, 0))]
                    rows += [piece(k, k - 1, (0, 9 * k / steps, 0), radius=radius) for k in range(1, steps + 1)]
                    foot = piece(500, 0, (0, 0.55, 0), radius=1e-6)
                    shoot = piece(501, 500, (0.05 * math.cos(turn), 0.55, 0.05 * math.sin(turn)), "side", made=10)
                    ids, light = score.light(tree([*rows, foot, shoot]), BARE)
                    self.assertEqual(list(ids), [501])
                    self.assertAlmostEqual(light[0], 0.5, delta=0.01, msg=(radius, turn, steps))

    def test_a_spot_right_on_the_middle_line_gets_out_too(self):
        for end in ((0, 1.01, 0), (0.0, 0.99, 0.02)):  # a twig along the trunk, and one across it
            rows = [piece(0, None, (0, 0, 0)), piece(1, 0, (0, 0.99, 0)), piece(3, 0, (0, 9, 0), radius=0.1)]
            t = tree([*rows, piece(2, 1, end, made=10)])
            if end[2]:
                t["nodes"][1]["position"], t["nodes"][3]["position"] = [0, 0.99, -0.01], [0, 0.99, 0.01]
            self.assertAlmostEqual(float(score.light(t, BARE)[1][0]), 0.5, delta=0.01)

    def test_one_leaf_puff_straight_above(self):
        # The light lost to a puff of radius R, D above, that dims by exp(-k * path):
        #   light = 1 - (R/D)^2 + (2/D^2) * integral from 0 to R of h * exp(-2kh) dh
        R, D, area = 0.08, 0.1, 0.05
        k = 0.5 * area / (4 / 3 * math.pi * R**3)
        inner = (1 - (1 + 2 * k * R) * math.exp(-2 * k * R)) / (4 * k * k)
        by_hand = 1 - (R / D) ** 2 + 2 / D**2 * inner
        self.assertLess(by_hand, 0.6)
        length = 0.0002  # so thin that only the puff matters
        above = [*wire((0, 1.1 - length / 2, 0)),
                 piece(4, 3, (0, 1.1 + length / 2, 0), made=10, radius=1e-7)]
        got = lit(twig(*above), {"leafAreaPerMeter": area / length, "leafReach": R})
        self.assertAlmostEqual(got, by_hand, delta=0.005)

    def test_a_spot_in_the_middle_of_a_puff(self):
        # Every way out is R long, so the light is exp(-k * R).
        R, area, length = 0.08, 0.02, 0.0002
        k = 0.5 * area / (4 / 3 * math.pi * R**3)
        # A tenth of a millimeter to the side, so its wood doesn't touch the spot.
        there = [*wire((1e-4, 1 - length / 2, 0)), piece(4, 3, (1e-4, 1 + length / 2, 0), made=10, radius=1e-7)]
        got = lit(twig(*there), {"leafAreaPerMeter": area / length, "leafReach": R})
        # The twig itself is 2 cm of young wood too, but its own puff doesn't count.
        self.assertAlmostEqual(got, math.exp(-k * R), delta=1e-3)


def slow_light(t, leaf, rays):
    """The same rules again, one ray and one piece at a time, with no grid and no flattening. For checking `light`."""
    p = score.Pieces(t)
    young = [i for i in range(len(p.id)) if p.young[i]]
    result = []
    for me in young:
        spot = (p.start[me] + p.end[me]) / 2
        for _ in range(20):  # out of the wood, deepest piece first
            worst, push = 0, None
            for j in range(len(p.id)):
                a, e = p.start[j], p.end[j] - p.start[j]
                out = spot - (a + np.clip((spot - a) @ e / (e @ e), 0, 1) * e)
                far = np.linalg.norm(out)
                if j != me and p.radius[j] - far > worst:
                    worst, push = p.radius[j] - far, out / far * (p.radius[j] - far + score.BARK)
            if push is None:
                break
            spot = spot + push
        total = 0.0
        for d in score.sky(rays):
            keep = 1.0
            for w in t["walls"]:
                f, g = np.array([w["from"][0], 0, w["from"][1]]), np.array([w["to"][0], 0, w["to"][1]])
                m = np.array([d, f - g, [0, -1.0, 0]]).T
                if abs(np.linalg.det(m)) > 1e-12:
                    far, along, up = np.linalg.solve(m, f - spot)
                    if far > 0 and 0 <= along <= 1 and 0 <= up <= w["height"]:
                        keep = 0.0
            for j in range(len(p.id)):
                if j == me:
                    continue
                a, e = p.start[j], p.end[j] - p.start[j]
                out = spot - (a + np.clip((spot - a) @ e / (e @ e), 0, 1) * e)
                if np.linalg.norm(out) < p.radius[j]:
                    keep *= 0.0 if out @ d < 0 else 1.0
                    continue
                # Nearest points of a ray and a bar: try the free answer, then each end.
                tries = []
                m = np.array([[1, -(d @ e)], [d @ e, -(e @ e)]])
                if abs(np.linalg.det(m)) > 1e-15:
                    far, along = np.linalg.solve(m, [(a - spot) @ d, (a - spot) @ e])
                    if far >= 0 and 0 <= along <= 1:
                        tries.append((far, along))
                tries += [(max((a + u * e - spot) @ d, 0), u) for u in (0, 1)]
                tries.append((0, np.clip((spot - a) @ e / (e @ e), 0, 1)))
                if min(np.linalg.norm(spot + f * d - a - u * e) for f, u in tries) < p.radius[j]:
                    keep = 0.0
            if keep:
                for j in young:
                    if j == me:
                        continue
                    n = max(math.ceil(p.length[j] / 0.1 - 1e-9), 1)
                    k = 0.5 * leaf["leafAreaPerMeter"] * p.length[j] / n / (4 / 3 * math.pi * leaf["leafReach"] ** 3)
                    for i in range(n):
                        c = p.start[j] + (i + 0.5) / n * (p.end[j] - p.start[j]) - spot
                        h2 = leaf["leafReach"] ** 2 - (c @ c - (c @ d) ** 2)
                        if h2 > 0:
                            h = math.sqrt(h2)
                            keep *= math.exp(-k * (max(c @ d + h, 0) - max(c @ d - h, 0)))
            total += keep
        result.append(total / rays)
    return p.id[young], np.array(result)


class Trust(unittest.TestCase):
    def slow_way(self, seeds):
        for seed in seeds:
            t = bushy(seed, 90, step=0.17, year=4)  # few years, so most of it is young
            t["walls"] = [{"from": [-1, 0.4], "to": [0.6, 0.9], "height": 1.2}]
            t["nodes"][3]["radius"] = 0.12  # thick enough to swallow a twig
            ids, fast = score.light(t, LEAFY, 24)
            slow_ids, slow = slow_light(t, LEAFY, 24)
            self.assertEqual(list(ids), list(slow_ids))
            self.assertGreater(np.ptp(slow), 0.2)  # some twigs dark, some bright
            np.testing.assert_allclose(fast, slow, atol=1e-9)

    def test_the_fast_way_and_the_slow_way_agree_0(self):
        self.slow_way([0])

    def test_the_fast_way_and_the_slow_way_agree_1(self):
        self.slow_way([1])

    def test_the_fast_way_and_the_slow_way_agree_2(self):
        self.slow_way([2])

    def test_the_search_grid_never_changes_the_answer(self):
        t = bushy(5, 600)
        _, one = score.light(t, LEAFY)
        with mock.patch.object(score, "CELL", 0.037):
            _, other = score.light(t, LEAFY)
        np.testing.assert_allclose(one, other, atol=1e-12)

    def test_turning_off_a_blocker_never_darkens_a_twig(self):
        t = bushy(7, 500)
        ids, full = score.light(t, LEAFY)
        fewer = {**t, "nodes": [n for n in t["nodes"] if n["id"] < 400]}
        ids2, less = score.light(fewer, LEAFY)
        at = dict(zip(ids, full))
        self.assertTrue(all(x >= at[i] - 1e-12 for i, x in zip(ids2, less)))


class Rays(unittest.TestCase):
    """Twice the rays moves the score less than a point, on every tree. One test per tree, so they can share the work."""

    def twice(self, seed):
        for leaf in (LEAFY, {"leafAreaPerMeter": 0.4, "leafReach": 0.08}):
            t = bushy(seed, 2500)
            once, twice = score.score(t, leaf), score.score(t, leaf, rays=2 * score.RAYS)
            self.assertGreater(once["spots"], 300)
            for k in ("share30", "share20"):
                self.assertLess(abs(once[k] - twice[k]), 0.01, (seed, leaf, k, once, twice))


for _seed in range(6):
    setattr(Rays, f"test_tree_{_seed}", lambda self, seed=_seed: self.twice(seed))


class Counting(unittest.TestCase):
    def test_which_wood_is_scored(self):
        t = tree([piece(0, None, (0, 0, 0)), piece(1, 0, (0, 1, 0), made=7), piece(2, 1, (0, 2, 0), made=8),
                  piece(3, 2, (0, 3, 0), made=10), piece(4, 3, (0, 4, 0), made=10, alive=False)])
        self.assertEqual(list(score.light(t, BARE)[0]), [2, 3])  # aged 3 and 1, alive. Not aged 4, not dead

    def test_shares_and_counts(self):
        for light, want in (
            ([0.1, 0.2, 0.3, 0.9], {"share30": 0.5, "share20": 0.75, "lit30": 2, "lit20": 3, "spots": 4}),
            ([], {"share30": 0, "share20": 0, "lit30": 0, "lit20": 0, "spots": 0}),
        ):
            with mock.patch.object(score, "light", return_value=(None, np.array(light))):
                self.assertEqual(score.score(twig(), BARE), want)

    def test_wood_removed(self):
        nodes = [piece(0, None, (0, 0, 0)), piece(1, 0, (0, 3, 0)), piece(2, 1, (0, 4, 0)), piece(3, 2, (0, 9, 0), alive=False)]
        whole = tree(nodes)
        self.assertEqual(score.live_length(whole), 4)
        self.assertEqual(score.wood_removed(whole, {**whole, "nodes": nodes[:3]}), 0)  # dead wood is free
        self.assertEqual(score.wood_removed(whole, {**whole, "nodes": nodes[:2]}), 0.25)


class Refuses(unittest.TestCase):
    def test_fake_wood(self):
        with self.assertRaisesRegex(ValueError, "stub"):
            score.score({**twig(), "engine": "stub"}, BARE)

    def test_a_test_tree(self):
        split = json.loads((HERE / "split.json").read_text())
        for t in split["test"]:
            with self.assertRaisesRegex(ValueError, "test tree"):
                score.score({**twig(), "seed": t["seed"]}, BARE)
        for t in split["practice"]:
            score.score({**twig(), "seed": t["seed"]}, BARE, rays=1)

    def test_a_leaf_size_that_is_not_frozen(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "leafsize.json"
            with mock.patch.object(score, "LEAF_FILE", path):
                path.write_text('{"status": "provisional"}')
                with self.assertRaisesRegex(ValueError, "frozen"):
                    score.leaf_size()
                score.leaf_size(provisional=True)
                path.write_text('{"status": "frozen"}')
                score.leaf_size()

    def test_command_line(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "t.json"
            path.write_text(json.dumps({"tree": twig()}))
            out = io.StringIO()
            args = ["score.py", str(path), "--before", str(path), "--provisional"]
            with mock.patch("sys.argv", args), contextlib.redirect_stdout(out):
                score.main()
            self.assertEqual(json.loads(out.getvalue()),
                             {"share30": 1, "share20": 1, "lit30": 1, "lit20": 1, "spots": 1, "woodRemoved": 0})
            path.write_text(json.dumps({"tree": {**twig(), "engine": "stub"}}))
            with mock.patch("sys.argv", args), self.assertRaisesRegex(SystemExit, "stub"):
                score.main()


class Separate(unittest.TestCase):
    def test_nothing_here_reaches_into_the_app(self):
        """Only engine.py may start another program, and only the engine's command line."""
        ours = {f.stem for f in HERE.glob("*.py")}
        allowed = ours | {"argparse", "collections", "contextlib", "hashlib", "io", "json", "math", "multiprocessing",
                          "numpy", "pathlib", "random", "re", "subprocess", "sys", "tempfile", "time", "unittest", "ast", "os"}
        for file in HERE.glob("*.py"):
            text = file.read_text()
            used = set()
            for node in ast.walk(ast.parse(text)):
                if isinstance(node, ast.Import):
                    used |= {n.name.split(".")[0] for n in node.names}
                elif isinstance(node, ast.ImportFrom):
                    used.add(node.module.split(".")[0])
            self.assertLessEqual(used, allowed, file.name)
            if not file.name.startswith("test_"):
                self.assertNotIn("src/engine", text, file.name)
                if file.name != "engine.py":
                    self.assertNotIn("subprocess", used, file.name)


if __name__ == "__main__":
    unittest.main()
