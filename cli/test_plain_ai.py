"""The plain-AI rival with a pretend `claude`, so no question leaves this computer."""
import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import plain_ai  # it puts bench/ on the path, so it goes first
import baselines
import engine
import run
import score

# Answers with the next saved text each time, and writes down what it was asked and which variables it saw.
PRETEND = """#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
here = Path(__file__).parent
n = len(list(here.glob("asked-*")))
(here / f"asked-{n}").write_text(json.dumps({"prompt": sys.stdin.read(), "args": sys.argv[1:], "names": sorted(os.environ), "folder": os.listdir()}))
reply = json.loads((here / "replies.json").read_text())[n]
print(json.dumps(reply | {"modelUsage": {"claude-opus-5-6": {}}}))
sys.exit(1 if reply["is_error"] else 0)
"""


class PlainAI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entry = min(run.split("practice"), key=lambda e: (e["years"], e["seed"]))
        cls.tree = engine.grow(cls.entry["seed"], cls.entry["shape"], cls.entry["years"])
        cls.rows = baselines.branch_table(cls.tree, score.leaf_size(False))
        dead = {c["node"] for c in plain_ai.with_dead(cls.tree, [])}
        cls.good = [c["node"] for c in baselines.simple_rule(cls.tree, score.leaf_size(False)) if c["kind"] == "thin" and c["node"] not in dead]

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        (self.dir / "claude").write_text(PRETEND)
        (self.dir / "claude").chmod(0o755)
        self.out = self.dir / "out"
        for part in ("answers", "cuts"):
            (self.out / part).mkdir(parents=True)
        path = mock.patch.dict(os.environ, {"PATH": f"{self.dir}:{os.environ['PATH']}", "ANTHROPIC_API_KEY": "not-a-key", "CLAUDE_CODE_OAUTH_TOKEN": "not-a-token"})
        path.start()
        self.addCleanup(path.stop)

    def play(self, *texts, error=False):
        (self.dir / "replies.json").write_text(json.dumps([{"is_error": error, "result": t} for t in texts]))
        with contextlib.redirect_stdout(io.StringIO()):
            plain_ai.one_tree(self.entry, self.out)
        cuts = json.loads(run.cuts_path(self.out / "cuts", self.entry).read_text())
        baselines.check_budget("plain-ai", score.wood_removed(self.tree, engine.cut(self.tree, cuts)))
        return json.loads((self.out / "trees.jsonl").read_text()), [json.loads(p.read_text()) for p in sorted(self.dir.glob("asked-*"))]

    def in_budget(self):
        """Some branches of the table that take off 23 to 25% together."""
        for order in (self.good, *([r["id"] for r in self.rows][k:] for k in range(len(self.rows)))):
            picked = []
            for i in order:
                verdict = plain_ai.judge_answer(self.tree, self.rows, [*picked, i])
                if not isinstance(verdict, str):
                    return [*picked, i]
                if engine_share(self.tree, [*picked, i]) < 0.25:
                    picked.append(i)
        self.fail("no set of whole branches fits this tree")

    def test_a_good_answer(self):
        ids = self.in_budget()
        line, asked = self.play(f'I thought about {{"cut": [1]}} first.\n{{"cut": {ids}}}')
        self.assertEqual((line["tries"], line["miss"], len(asked)), (1, False, 1))
        self.assertEqual([n for n in asked[0]["names"] if n.startswith(("ANTHROPIC", "CLAUDE"))], ["CLAUDE_CODE_OAUTH_TOKEN"])
        self.assertFalse([p for p in self.out.rglob("*") if p.is_file() and "not-a-token" in p.read_text()])
        self.assertEqual(asked[0]["folder"], [])
        self.assertEqual(asked[0]["args"][asked[0]["args"].index("--tools") + 1], "")
        self.assertIn(plain_ai.table(self.rows), asked[0]["prompt"])

    def test_a_bad_answer_gets_one_more_try(self):
        line, asked = self.play("Cut the big one.", f'{{"cut": {self.in_budget()}}}')
        self.assertEqual((line["tries"], line["miss"], len(asked)), (2, False, 2))
        self.assertIn("That didn't count: there was no line like", asked[1]["prompt"])

    def test_bad_twice_is_a_miss_that_still_plays(self):
        smallest = min(self.rows, key=lambda r: r["share"])["id"]
        line, asked = self.play('{"cut": [999999]}', f'{{"cut": [{smallest}]}}')
        self.assertEqual((line["tries"], line["miss"], len(asked)), (2, True, 2))
        self.assertIn("not in the table: 999999", asked[1]["prompt"])
        self.assertIn("not 23 to 25%", line["wrong"][1])
        cuts = json.loads(run.cuts_path(self.out / "cuts", self.entry).read_text())["cuts"]
        self.assertIn(smallest, [c["node"] for c in cuts])

    def test_a_saved_answer_is_not_asked_for_again(self):
        self.play(f'{{"cut": {self.in_budget()}}}')
        run.cuts_path(self.out / "cuts", self.entry).unlink()
        (self.out / "trees.jsonl").unlink()
        self.assertEqual(len(self.play()[1]), 1)

    def test_no_login_stops_at_once(self):
        with self.assertRaisesRegex(RuntimeError, "only a person can fix"):
            self.play("Failed to authenticate: this login reached its time limit", error=True)
        self.assertFalse(list((self.out / "answers").iterdir()))

    def test_the_wall(self):
        wall = {"from": [-3, 1.5], "to": [3, 1.5], "height": 3}
        self.assertEqual(plain_ai.wall_words(wall), " So does a solid wall 3 m high and 6 m wide, 1.5 m south of the trunk.")
        with self.assertRaises(ValueError):
            plain_ai.wall_words(wall | {"to": [3, 2]})

    def test_reading(self):
        self.assertEqual(plain_ai.read_answer('{"cut": [1]}\n{ "cut": [3, 2, 3] }'), [3, 2])
        for bad in ("", '{"cut": []}', '{"cut": ["a"]}', '{"cut": [1.5]}', '{"cut": [1]}\n{"cut": [x]}'):
            self.assertIsNone(plain_ai.read_answer(bad))


def engine_share(tree, ids):
    return score.wood_removed(tree, engine.cut(tree, engine.cuts_file(tree, plain_ai.with_dead(tree, ids))))


if __name__ == "__main__":
    unittest.main()
