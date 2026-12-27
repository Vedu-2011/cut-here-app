"""Runs methods on a set of trees and saves one line per tree and method. Stop it any time and run it again: it goes on.

    python3 bench/run.py --set practice --out bench/results/practice.jsonl
    python3 bench/run.py --set practice --out ... --methods rule solver=DIR     (DIR holds one cuts file per tree)
    python3 bench/run.py --set practice --out ... --methods rule solver=DIR --shake
    python3 bench/run.py --print-trees DIR                                      (writes the practice trees, to choose cuts on)

For each tree: grow it, choose the cuts, check that 23 to 25% came off, then five times over grow one summer with a
seed only the judge uses, and score. A tree's number is the average of the five.
--shake moves each growth number up and down 25%, one at a time, for the regrowth only. The cuts stay the same.
It uses the first judge seed only, to keep the run short.

--set test is the one test run. It needs a frozen leaf size and the tag calibrated-v1, it notes the exact files it ran
with, and it refuses to go on if any of them changed.
"""
import argparse
import hashlib
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import baselines
import engine
import score

HERE = Path(__file__).parent
SHAKE = 0.25


def split(name):
    return json.loads((HERE / "split.json").read_text())[name]


def cuts_path(folder, entry):
    return Path(folder) / f"{entry['shape']}-{entry['seed']}.json"


def settings(params, shake):
    """{name: growth numbers to change}. A number at 0 stays 0, and shares can't pass 1."""
    if not shake:
        return {"normal": None}
    top = {"lambda": 1, "rootShare": 1}
    moved = {}
    for key in sorted(params):
        for sign in (1, -1):
            moved[f"{key} {'+' if sign > 0 else '-'}25%"] = {key: min(params[key] * (1 + sign * SHAKE), top.get(key, float("inf")))}
    return moved


def judge(job):
    """All rows for one tree and one method."""
    entry, method, folder, shake, skip, leaf, final_test, files = job
    tree = engine.grow(entry["seed"], entry["shape"], entry["years"])
    if folder:
        file = json.loads(cuts_path(folder, entry).read_text())
    else:
        file = engine.cuts_file(tree, baselines.BASELINES[method](tree, leaf))
    after = engine.cut(tree, file)
    removed = score.wood_removed(tree, after)
    baselines.check_budget(method, removed)
    rows = []
    for name, change in settings(tree["params"], shake).items():
        if name in skip:
            continue
        seeds = entry["judgeSeeds"][:1] if shake else entry["judgeSeeds"]
        runs = [score.score(engine.regrow(after, s, 1, change), leaf, final_test=final_test) for s in seeds]
        rows.append({
            "shape": entry["shape"], "seed": entry["seed"], "method": method, "setting": name,
            "files": files, "cutsHash": cuts_hash(cuts_path(folder, entry)) if folder else None,
            "engine": tree["engine"], "cuts": len(file["cuts"]), "woodRemoved": removed,
            **{k: sum(r[k] for r in runs) / len(runs) for k in runs[0]},
            "runs": runs,
        } | ({"provisional": True} if leaf["status"] != "frozen" else {}))
    return rows


def fingerprint():
    """Everything that could change a score, apart from the cuts."""
    ours = ("split.json", "leafsize.json", "score.py", "baselines.py", "engine.py", "run.py", "make_split.py")
    parts = [hashlib.sha256((HERE / f).read_bytes()).hexdigest() for f in ours] + [engine.fingerprint()]
    return hashlib.sha256("".join(parts).encode()).hexdigest()[:16]


def cuts_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()[:16]


def saved(out, files, methods):
    """{(shape, seed, method): settings already done}. Stops if a line came from other code or other cuts."""
    have = {}
    if not out.exists():
        return have
    text = out.read_text()
    whole = text[:text.rfind("\n") + 1]
    if whole != text:  # stopped in the middle of a line. That tree runs again
        out.write_text(whole)
    for r in map(json.loads, whole.splitlines()):
        folder = methods.get(r["method"])
        same_cuts = not folder or r["cutsHash"] == cuts_hash(cuts_path(folder, r))
        if r["files"] != files or not same_cuts:
            raise ValueError(f"{out} was made with other code, another leaf size or other cuts. Save to a new file")
        have.setdefault((r["shape"], r["seed"], r["method"]), set()).add(r["setting"])
    return have


def open_test_run(out, methods, shake):
    """Lets the one test run start or go on. Anything else is an error."""
    if not engine.growth_is_frozen():
        raise ValueError("the tag calibrated-v1 doesn't exist, so growth isn't frozen. No test run yet")
    note = HERE / "results" / f"TEST-RUN{'-SHAKEN' if shake else ''}.json"
    cuts = "".join(cuts_hash(cuts_path(f, e)) for m, f in sorted(methods.items()) if f for e in split("test"))
    now = {"out": str(out.resolve()), "methods": sorted(methods), "files": fingerprint(),
           "cuts": hashlib.sha256(cuts.encode()).hexdigest()[:16]}
    if note.exists():
        before = json.loads(note.read_text())
        if {k: before[k] for k in now} != now:
            raise ValueError(f"the test set has been run already ({note.name}, {before['started']}) and something changed since")
        return
    if out.exists():
        raise ValueError(f"{out} exists, but there is no {note.name}. Use a new file")
    note.parent.mkdir(exist_ok=True)
    note.write_text(json.dumps(now | {"started": time.strftime("%Y-%m-%d %H:%M %z")}, indent=2) + "\n")


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--set", choices=["practice", "test"], default="practice")
    ask.add_argument("--out", type=Path)
    ask.add_argument("--methods", nargs="+", default=list(baselines.BASELINES))
    ask.add_argument("--shake", action="store_true")
    ask.add_argument("--jobs", type=int, default=2, help="trees at once. The Mac mini is shared, so 2")
    ask.add_argument("--provisional", action="store_true", help="practice only: allow a leaf size that isn't frozen yet")
    ask.add_argument("--print-trees", type=Path, metavar="DIR")
    args = ask.parse_args()
    try:
        if args.print_trees:
            if args.set == "test":
                raise ValueError("test trees are only grown by the test run and by the methods it runs")
            args.print_trees.mkdir(parents=True, exist_ok=True)
            for e in split("practice"):
                tree = engine.grow(e["seed"], e["shape"], e["years"])
                cuts_path(args.print_trees, e).write_text(json.dumps({"format": "cut-here/tree", "version": 1, "tree": tree}))
            return
        if not args.out:
            raise ValueError("say where to save, with --out")
        final_test = args.set == "test"
        methods = {}
        for m in args.methods:
            name, _, folder = m.partition("=")
            if name in baselines.BASELINES and folder or name not in baselines.BASELINES and not folder:
                raise ValueError(f"{m}: give a folder for your own methods, like solver=DIR, and none for {', '.join(baselines.BASELINES)}")
            methods[name] = folder
        leaf = score.leaf_size(args.provisional and not final_test)
        trees = split(args.set)
        lost = [str(p) for f in methods.values() if f for e in trees if not (p := cuts_path(f, e)).exists()]
        if lost:
            raise ValueError(f"{len(lost)} cuts files are missing, for example {lost[0]}")
        if final_test:
            open_test_run(args.out, methods, args.shake)

        files = fingerprint()
        have = saved(args.out, files, methods)
        jobs = []
        for e in trees:
            for m, folder in methods.items():
                skip = have.get((e["shape"], e["seed"], m), set())
                if args.shake or "normal" not in skip:
                    jobs.append((e, m, folder, args.shake, skip, leaf, final_test, files))
        args.out.parent.mkdir(parents=True, exist_ok=True)
        began = time.time()
        with args.out.open("a") as f, Pool(args.jobs) as pool:
            for i, rows in enumerate(pool.imap_unordered(judge, jobs), 1):
                f.writelines(json.dumps(r) + "\n" for r in rows)
                f.flush()
                if i % 20 == 0 or i == len(jobs):
                    print(f"{i} of {len(jobs)}, {time.time() - began:.0f} s", flush=True)
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        sys.exit(f"run.py: {e}")


if __name__ == "__main__":
    main()
