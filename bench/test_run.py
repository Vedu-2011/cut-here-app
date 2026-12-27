"""The whole path, once, on two tiny trees. The stub engine's wood is relabelled so the scorer takes it. These numbers mean
nothing and are thrown away."""
import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import baselines
import engine
import run
import score

real = engine.run
asked = []  # growth numbers that reached the engine
HERE = Path(__file__).parent


def relabelled(*args, tree=None, **files):
    """The real engine commands, with the name "stub" hidden from the judge."""
    if tree:
        tree = {**tree, "engine": "stub"}
    if "params" in files:
        asked.append(files["params"])
    if "cuts" in files:
        files["cuts"] = {**files["cuts"], "for": {**files["cuts"]["for"], "engine": "stub"}}
    return {**real(*args, tree=tree, **files), "engine": "test-only"}


class SamePool:
    """Runs jobs one after another in this process, so the stand-ins above are used."""
    def __init__(self, jobs): pass
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def imap_unordered(self, f, jobs): return map(f, jobs)


class WholePath(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        self.out = self.dir / "out.jsonl"
        self.trees = [t for t in run.split("practice") if t["years"] == 10][:2]
        light = score.light
        self.frozen = True
        for thing, name, new in (
            (engine, "run", relabelled), (run, "Pool", SamePool), (run, "split", lambda name: self.trees),
            (score, "light", lambda t, leaf, rays=16: light(t, leaf, 16)),  # quick: only the path is tested here
            (baselines, "light", lambda t, leaf: light(t, leaf, 16)),
            (score, "leaf_size", lambda provisional=False: {"status": "frozen", "leafAreaPerMeter": 0.1, "leafReach": 0.08}),
            (engine, "growth_is_frozen", lambda: self.frozen), (run, "HERE", self.dir),
            (run, "fingerprint", lambda: self.code),
        ):
            patch = mock.patch.object(thing, name, new)
            patch.start()
            self.addCleanup(patch.stop)
        self.code = "one"

    def go(self, *args):
        with mock.patch("sys.argv", ["run.py", "--out", str(self.out), *args]), contextlib.redirect_stdout(io.StringIO()):
            run.main()
        return [json.loads(line) for line in self.out.read_text().splitlines()]

    def test_practice_then_go_on(self):
        rows = self.go()
        self.assertEqual({(r["seed"], r["method"]) for r in rows},
                         {(t["seed"], m) for t in self.trees for m in ("none", "random", "rule")})
        self.assertEqual(len(rows), 6)
        for r in rows:
            self.assertEqual(len(r["runs"]), 5)
            self.assertAlmostEqual(r["share30"], sum(x["share30"] for x in r["runs"]) / 5)
            self.assertGreater(len({x["spots"] for x in r["runs"]}), 1)  # five different summers
            self.assertAlmostEqual(r["woodRemoved"], 0 if r["method"] == "none" else 0.24, delta=0.0100001)
        # Stopped in the middle of the last line: only that tree runs again, and the answer is the same.
        text = self.out.read_text()
        self.out.write_text(text[:-40])
        self.assertEqual(self.go(), rows)
        self.code = "two"
        with self.assertRaisesRegex(SystemExit, "other code"):
            self.go()

    def test_cuts_from_a_folder(self):
        cuts = self.dir / "cuts"
        cuts.mkdir()
        with self.assertRaisesRegex(SystemExit, "missing"):
            self.go("--methods", f"solver={cuts}")
        for t in self.trees:
            tree = engine.grow(t["seed"], t["shape"], t["years"])
            chosen = baselines.random_cuts(tree, None)
            run.cuts_path(cuts, t).write_text(json.dumps(engine.cuts_file(tree, chosen)))
        rows = self.go("--methods", f"solver={cuts}", "random")
        by = {(r["seed"], r["method"]): r for r in rows}
        for t in self.trees:  # the same cuts get the same score, whoever chose them
            self.assertEqual(by[t["seed"], "solver"]["runs"], by[t["seed"], "random"]["runs"])
        path = run.cuts_path(cuts, self.trees[0])
        file = json.loads(path.read_text())
        path.write_text(json.dumps({**file, "cuts": file["cuts"][:1]}))
        with self.assertRaisesRegex(SystemExit, "other cuts"):
            self.go("--methods", f"solver={cuts}")
        self.out = self.dir / "new.jsonl"
        with self.assertRaisesRegex(SystemExit, "23 to 25%"):
            self.go("--methods", f"solver={cuts}")

    def test_shaken(self):
        self.trees = self.trees[:1]
        asked.clear()
        rows = self.go("--methods", "rule", "--shake")
        self.assertEqual(len(rows), 28)
        self.assertEqual(len({r["setting"] for r in rows}), 28)
        self.assertEqual({len(r["runs"]) for r in rows}, {1})
        self.assertEqual(len({json.dumps(a) for a in asked}), 28)  # and each one reached the engine
        self.assertIn({"alpha": 2.5}, asked)

    def test_the_test_run_happens_once(self):
        self.frozen = False
        with self.assertRaisesRegex(SystemExit, "calibrated-v1"):
            self.go("--set", "test")
        self.assertFalse(self.out.exists())
        self.frozen = True
        rows = self.go("--set", "test", "--methods", "none")
        self.assertEqual(self.go("--set", "test", "--methods", "none"), rows)  # going on is fine
        for change in ("methods", "code", "file"):
            if change == "code":
                self.code = "two"
            if change == "file":
                self.code, self.out = "one", self.dir / "again.jsonl"
            with self.assertRaisesRegex(SystemExit, "already"):
                self.go("--set", "test", "--methods", *(["none", "random"] if change == "methods" else ["none"]))


class Settings(unittest.TestCase):
    def test_every_growth_number_moves_both_ways(self):
        moved = run.settings({"alpha": 2, "lambda": 0.9, "rootShare": 0}, True)
        self.assertEqual(moved, {"alpha +25%": {"alpha": 2.5}, "alpha -25%": {"alpha": 1.5},
                                 "lambda +25%": {"lambda": 1}, "lambda -25%": {"lambda": 0.9 * 0.75},
                                 "rootShare +25%": {"rootShare": 0}, "rootShare -25%": {"rootShare": 0}})


class ForReal(unittest.TestCase):
    def test_the_stub_and_the_test_set_are_refused_today(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "x.jsonl"
            for args, why in ((["--set", "test"], "frozen"), (["--print-trees", d, "--set", "test"], "test trees")):
                with mock.patch("sys.argv", ["run.py", "--out", str(out), *args]):
                    if why == "frozen" and score.leaf_size(True)["status"] == "frozen":
                        continue
                    with self.assertRaisesRegex(SystemExit, why):
                        run.main()
            self.assertFalse(out.exists())
        self.assertEqual(len(run.fingerprint()), 16)


if __name__ == "__main__":
    unittest.main()
