"""Gives the simple rule's cuts to every tree a method of cli/solve.ts found no plan for, and writes down which. Scores nothing.

    python3 bench/no_plan.py practice|test CUTSDIR METHOD...

Run it after cli/solve.ts. It only fills a tree that solve.ts lists in CUTSDIR/METHOD.no-plan.jsonl, so a run that merely
stopped halfway is not filled in by mistake.
"""
import json
import sys
from pathlib import Path

import baselines
import engine
import plan_tag
import run
import score


def main(which, folder, *methods):
    if which == "test":
        plan_tag.check()
    for m in methods:
        note = Path(folder) / f"{m}.no-plan.jsonl"
        listed = {(r["shape"], r["seed"]) for r in map(json.loads, note.read_text().splitlines())} if note.exists() else set()
        empty = [e for e in run.split(which) if not run.cuts_path(Path(folder) / m, e).exists()]
        if odd := [e for e in empty if (e["shape"], e["seed"]) not in listed]:
            raise ValueError(f"{m} isn't finished: {len(odd)} trees to go. Run cli/solve.ts again")
        for e in empty:
            tree = engine.grow(e["seed"], e["shape"], e["years"])
            cuts = baselines.simple_rule(tree, score.leaf_size(False))
            path = run.cuts_path(Path(folder) / m, e)
            path.with_suffix(".part").write_text(json.dumps(engine.cuts_file(tree, cuts)))
            path.with_suffix(".part").rename(path)
        print(f"{m}: {len(listed)} trees without a plan")


if __name__ == "__main__":
    try:
        main(*sys.argv[1:])
    except (OSError, ValueError, KeyError, RuntimeError, TypeError) as e:
        sys.exit(f"no_plan.py: {e}")
