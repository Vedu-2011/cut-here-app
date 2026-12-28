"""The report, on made-up numbers for the practice trees. Nothing is grown or scored."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import final_report
import run

TREES = run.split("practice")


def row(tree, method, share, lit, **more):
    return {"shape": tree["shape"], "seed": tree["seed"], "method": method, "setting": "normal", "settings": 1, "files": "x", "cutsHash": method,
            "cuts": 14, "woodRemoved": 0.24, "share30": share, "share20": share + 0.2, "lit30": lit, "lit20": lit + 9, "spots": 200} | more


class Report(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)

    def folder(self, solver=0.70, rule=0.60, lit=130, shaken=0.01, later=-0.02, ai=True):
        """The solver beats the rule by the same step on every tree, but for a small wave."""
        wave = lambda i: 0.01 * (i % 5 - 2)  # noqa: E731
        shares = {"none": (0.55, 150), "rule": (rule, 125), "greedy-any": (0.68, 128), "solver": (solver, lit)} | ({"plain-ai": (0.5, 100)} if ai else {})
        main = [row(t, m, s + (wave(i) if m == "solver" else 0), n) for i, t in enumerate(TREES) for m, (s, n) in shares.items()]
        files = {
            "main": main,
            "later": [r | {"summers": 3, "share30": 0.5 + (later if r["method"] == "solver" else 0)} for r in main],
            "shaken": [row(t, m, 0.6 + (g if m == "solver" else 0), 1, setting=s, settings=2) for t in TREES for m in ("solver", "rule") for s, g in (("a +25%", 0.1), ("a -25%", shaken))],
        }
        for name in ("solver", "greedy-any"):  # one tree twice, as after a crash
            files[f"cuts/{name}"] = [{"shape": t["shape"], "seed": t["seed"], "cuts": 11 + i % 2} for i, t in enumerate([*TREES, TREES[0]][:81])]
        if ai:
            files["ai/trees"] = [{"shape": t["shape"], "seed": t["seed"], "tries": 2 if i < 9 else 1, "miss": i < 3} for i, t in enumerate(TREES)]
        for name, rows in files.items():
            path = self.dir / f"{name}.jsonl"
            path.parent.mkdir(exist_ok=True)
            path.write_text("".join(json.dumps(r) + "\n" for r in rows))
        self.sums()
        return final_report.final(self.dir)

    def sums(self):
        subprocess.run("find . -type f ! -name SHA256SUMS | sort | xargs shasum -a 256 > SHA256SUMS", shell=True, cwd=self.dir, check=True)

    def test_pass(self):
        f = self.folder()
        self.assertTrue(f["holds"])
        self.assertEqual(f["sentence"], "On 80 practice trees, the app's plan left 70.0% of young wood in good light; the simple pruning rule left 60.0%.")
        self.assertEqual((f["shaken"]["worst"], f["shaken"]["gain"]), ("a -25%", 1.0))
        self.assertEqual({k: v for k, v in f["plainAi"].items() if k != "goodAnswersOnly"}, {"trees": 80, "secondTries": 9, "misses": 3})
        self.assertEqual(f["plainAi"]["goodAnswersOnly"]["trees"], 77)
        self.assertAlmostEqual(f["liveBranchesCut"]["solver"]["mean"], 11.5)
        page = final_report.page(f, self.dir)
        for words in ("**All four hold.**", "then behind the simple rule", "A rehearsal", "150.0", "+10.000 points"):
            self.assertIn(words, page)

    def test_each_bar_can_fail(self):
        for k, change in enumerate(({"solver": 0.6296}, {"solver": 0.5}, {"lit": 124.99}, {"shaken": 0})):
            f = self.folder(**change)
            self.assertFalse(f["bars"][k]["pass"], change)
            self.assertFalse(f["holds"])
            self.assertIn("did not pass every check", f["sentence"])
            self.assertIn("that claim is dropped", final_report.page(f, self.dir))
        self.assertIn("+2.960 points", final_report.page(self.folder(solver=0.6296), self.dir))

    def test_a_solver_that_loses(self):
        f = self.folder(solver=0.5)
        self.assertEqual((len(f["lostToRule"]), f["solverMinus"]["rule"]["treesLost"]), (80, 80))
        self.assertIn("left 50.0% of young wood in good light; the simple pruning rule left 60.0%", f["sentence"])

    def test_words_after_three_summers(self):
        for solver, later, words in ((0.7, 0.02, "is still ahead"), (0.5, 0.02, "is then ahead"), (0.7, 0, "is then gone"), (0.5, 0, "no clear difference"), (0.5, -0.02, "then behind")):
            self.assertIn(words, final_report.three(self.folder(solver=solver, later=later)))

    def test_without_the_ai(self):
        f = self.folder(ai=False)
        self.assertIsNone(f["plainAi"])
        self.assertIn("**The plain AI did not play.**", final_report.page(f, self.dir))

    def test_files_that_do_not_fit_are_refused(self):
        self.folder()
        (self.dir / "ai/trees.jsonl").unlink()
        self.sums()
        with self.assertRaisesRegex(ValueError, "without ai/trees"):
            final_report.final(self.dir)
        self.folder()
        main = self.dir / "main.jsonl"
        main.write_text(main.read_text().replace('"share30": 0.6', '"share30": 0.61', 1))
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            final_report.final(self.dir)
        main.write_text("\n".join(main.read_text().splitlines()[1:]) + "\n")
        self.sums()
        with self.assertRaisesRegex(ValueError, "isn't a whole run"):
            final_report.final(self.dir)


if __name__ == "__main__":
    unittest.main()
