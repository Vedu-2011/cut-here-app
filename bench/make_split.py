"""Writes bench/split.json: which trees are for practice and which are for the one test run.

Every seed is a hash of a fixed text, so nobody picked them by hand. Bands keep the uses apart:

    below 1,000,000,000   free: the page, the solver's own look-ahead, the pruning-rule checks
    1,000,000,000 on      practice trees
    2,000,000,000 on      test trees
    3,000,000,000 on      the judge's regrowths. Nothing else may use these

Run once, before any engine or solver existed. `python3 bench/make_split.py` must always give the same file.
"""
import hashlib
import json
from pathlib import Path

SHAPES = ["open-center", "one-trunk", "neglected", "leaning"]
YEARS = [6, 7, 8, 9, 10]
PRACTICE, TEST, JUDGE = 1_000_000_000, 2_000_000_000, 3_000_000_000
BAND = 1_000_000_000
REGROWTHS = 5
PATH = Path(__file__).parent / "split.json"


def seed(band, text):
    return band + int.from_bytes(hashlib.sha256(f"cut-here/{text}".encode()).digest()[:8], "big") % BAND


def trees(name, band, per_shape):
    return [
        {
            "shape": shape,
            "seed": seed(band, f"{name}/{shape}/{i}"),
            "years": YEARS[i % len(YEARS)],
            "judgeSeeds": [seed(JUDGE, f"{name}/{shape}/{i}/regrow/{k}") for k in range(REGROWTHS)],
        }
        for shape in SHAPES
        for i in range(per_shape)
    ]


def text():
    split = {"practice": trees("practice", PRACTICE, 20), "test": trees("test", TEST, 60)}
    lists = [",\n".join("    " + json.dumps(t) for t in split[k]) for k in split]
    return "{\n" + ",\n".join(f'  "{k}": [\n{body}\n  ]' for k, body in zip(split, lists)) + "\n}\n"


if __name__ == "__main__":
    PATH.write_text(text())
    print(hashlib.sha256(PATH.read_bytes()).hexdigest(), PATH.name)
