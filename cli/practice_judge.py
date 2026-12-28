"""Scores cuts on the practice trees of docs/solver/trees.json, with the harness's own judge (bench/run.py), unchanged.

    python3 cli/practice_judge.py tune out.jsonl none random rule solver=DIR
    python3 cli/practice_judge.py split-3-summers out.jsonl rule solver=DIR

DIR holds one cuts file per tree, like for bench/run.py. Stop it any time and run it again: it goes on.
It never opens a test tree: it only reads the list named on the command line, tune, practice
or dense (the crowded third of practice), or the 80 practice trees
of bench/split.json. Those are scored by bench/run.py itself. Here they only get two more summers before they are scored.
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "bench"))
import run  # noqa: E402
import score  # noqa: E402

JOBS = 3


def three_summers():
    """Each judge regrows three summers instead of one. Nothing else changes."""
    regrow = run.engine.regrow
    run.engine.regrow = lambda tree, seed, _, change: regrow(tree, seed, 3, change)


def main(name, out, *methods):
    later = name == "split-3-summers"
    if name not in ("tune", "practice", "dense") and not later:
        sys.exit("the first word is tune, practice, dense or split-3-summers")
    lists = json.loads((ROOT / "docs/solver/trees.json").read_text())
    trees = run.split("practice") if later else [t for t in lists["practice"] if t["group"] == "dense"] if name == "dense" else lists[name]
    out = Path(out)
    methods = dict(m.partition("=")[::2] for m in methods)
    leaf, files = score.leaf_size(False), run.fingerprint()
    have = run.saved(out, files, methods)
    jobs = [(e, m, folder, False, set(), leaf, False, files)
            for e in trees for m, folder in methods.items() if (e["shape"], e["seed"], m) not in have]
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("a") as f, Pool(JOBS, three_summers if later else None) as pool:
        for i, rows in enumerate(pool.imap_unordered(run.judge, jobs), 1):
            f.writelines(json.dumps(r) + "\n" for r in rows)
            f.flush()
            if i % 60 == 0 or i == len(jobs):
                print(f"{i} of {len(jobs)}", flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
