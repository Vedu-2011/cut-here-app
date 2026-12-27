import hashlib
import json
import unittest
from collections import Counter
from pathlib import Path

import make_split

HERE = Path(__file__).parent
SPLIT = json.loads((HERE / "split.json").read_text())


class Split(unittest.TestCase):
    def test_counts(self):
        for name, each in (("practice", 20), ("test", 60)):
            self.assertEqual(Counter(t["shape"] for t in SPLIT[name]), {s: each for s in make_split.SHAPES})
            ages = Counter((t["shape"], t["years"]) for t in SPLIT[name])
            self.assertEqual(set(ages.values()), {each // 5})

    def test_no_seed_is_used_twice_anywhere(self):
        practice = [t["seed"] for t in SPLIT["practice"]]
        test = [t["seed"] for t in SPLIT["test"]]
        judge = [s for name in SPLIT for t in SPLIT[name] for s in t["judgeSeeds"]]
        self.assertEqual(set(practice) & set(test), set())
        everything = practice + test + judge
        self.assertEqual(len(everything), 80 + 240 + 5 * 320)
        self.assertEqual(len(set(everything)), len(everything))

    def test_every_seed_is_in_its_band(self):
        band = lambda s: s // make_split.BAND
        self.assertEqual({band(t["seed"]) for t in SPLIT["practice"]}, {1})
        self.assertEqual({band(t["seed"]) for t in SPLIT["test"]}, {2})
        self.assertEqual({band(s) for n in SPLIT for t in SPLIT[n] for s in t["judgeSeeds"]}, {3})
        self.assertEqual({len(t["judgeSeeds"]) for n in SPLIT for t in SPLIT[n]}, {5})

    def test_the_file_is_the_frozen_one(self):
        self.assertEqual((HERE / "split.json").read_text(), make_split.text())
        self.assertIn(hashlib.sha256((HERE / "split.json").read_bytes()).hexdigest(), (HERE / "FROZEN.md").read_text())


if __name__ == "__main__":
    unittest.main()
