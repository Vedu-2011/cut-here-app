"""The trees of a finished run, scored after three summers with no more pruning. Same cuts, same light judge, same judge seeds.

    python3 bench/later.py practice RUN.jsonl OUT.jsonl none rule solver=DIR
    python3 bench/later.py test RUN.jsonl OUT.jsonl none rule solver=DIR

RUN.jsonl is the one-summer run of bench/run.py. It must be whole, with the same code and the same cuts, or this stops. So on
the test trees it can only add a later look at a run that is already over. It uses run.py as it is and changes one thing: the judge
regrows three summers instead of one. Stop it any time and run it again: it goes on.
"""
import argparse
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import engine
import plan_tag
import run
import score

SUMMERS = 3


def three_summers():
    regrow = engine.regrow
    engine.regrow = lambda tree, seed, _, change: regrow(tree, seed, SUMMERS, change)


def check(first, methods, trees, files, final_test):
    """Stops unless the one-summer run is whole and was made with this code and these cuts."""
    if final_test:
        note = engine.shared_folder() / "cut-here-TEST-RUN.json"
        if not note.exists() or json.loads(note.read_text())["out"] != str(first.resolve()):
            raise ValueError("the test run comes first, and this needs its own file")
        plan_tag.check()
    have = run.saved(first, files, methods)
    lost = [(e["shape"], e["seed"], m) for e in trees for m in methods if "normal" not in have.get((e["shape"], e["seed"], m), ())]
    if lost:
        raise ValueError(f"the one-summer run isn't finished: {len(lost)} missing, for example {lost[0]}")


def once(out):
    """The later look happens once too: this note names its file, and no other file is taken after that."""
    places = [engine.shared_folder() / "cut-here-TEST-RUN-LATER.json", run.HERE / "results/TEST-RUN-LATER.json"]
    if note := next((json.loads(p.read_text()) for p in places if p.exists()), None):
        if note["out"] != str(out.resolve()):
            raise ValueError(f"the later look was saved in {note['out']} already ({note['started']})")
        return
    if out.exists():
        raise ValueError(f"{out} exists, but there is no note. Use a new file")
    for p in places:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps({"out": str(out.resolve()), "started": time.strftime("%Y-%m-%d %H:%M %z")}, indent=2) + "\n")


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("set", choices=["practice", "test"])
    ask.add_argument("first", type=Path)
    ask.add_argument("out", type=Path)
    ask.add_argument("methods", nargs="+")
    ask.add_argument("--jobs", type=int, default=2)
    args = ask.parse_args()
    try:
        final_test = args.set == "test"
        methods = {name: folder for name, _, folder in (m.partition("=") for m in args.methods)}
        if odd := [m for m, folder in methods.items() if (m in run.baselines.BASELINES) == bool(folder)]:
            raise ValueError(f"a folder for your own methods, like solver=DIR, and none for the harness's own: {', '.join(odd)}")
        if args.out.resolve() == args.first.resolve():
            raise ValueError("save to another file than the one-summer run")
        leaf, trees, files = score.leaf_size(False), run.split(args.set), run.fingerprint()
        check(args.first, methods, trees, files, final_test)
        if final_test:
            once(args.out)
        have = run.saved(args.out, files, methods)
        jobs = [(e, m, folder, False, set(), leaf, final_test, files)
                for e in trees for m, folder in methods.items() if (e["shape"], e["seed"], m) not in have]
        with args.out.open("a") as f, Pool(args.jobs, three_summers) as pool:
            for i, rows in enumerate(pool.imap_unordered(run.judge, jobs), 1):
                f.writelines(json.dumps(r | {"summers": SUMMERS}) + "\n" for r in rows)
                f.flush()
                if i % 60 == 0 or i == len(jobs):
                    print(f"{i} of {len(jobs)}", flush=True)
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        sys.exit(f"later.py: {e}")


if __name__ == "__main__":
    main()
