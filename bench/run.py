"""Runs methods on a set of trees and saves one line per tree and method. Stop it any time and run it again: it goes on.

    python3 bench/run.py --set practice --out bench/results/practice.jsonl
    python3 bench/run.py --set practice --out ... --methods rule solver=DIR     (DIR holds one cuts file per tree)
    python3 bench/run.py --set practice --out ... --methods rule solver=DIR --shake
    python3 bench/run.py --print-trees DIR                                      (writes the practice trees, to choose cuts on)

For each tree: grow it, choose the cuts, check that 23 to 25% came off, then five times over grow one summer with a
seed only the judge uses, and score. A tree's number is the average of the five.
--shake moves each growth number up and down 25%, one at a time, for the regrowth only. The cuts stay the same.
It uses the first judge seed only, to keep the run short.

--set test is the one test run. It needs the tag calibrated-v1 with growth and leaf size unchanged since, and every method
named. It first tries all the cuts without scoring, and lists the bad ones. Then it notes the exact files it runs with,
in git's own folder and in bench/results/, and from there on it only goes on if nothing changed.
The shaken test run comes after the normal one, with the same code and cuts, into its own file.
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


def cut_tree(entry, method, folder, leaf):
    """(the tree, its cuts file, the tree after the cuts, share of wood removed)"""
    tree = engine.grow(entry["seed"], entry["shape"], entry["years"])
    if folder:
        file = json.loads(cuts_path(folder, entry).read_text())
    else:
        file = engine.cuts_file(tree, baselines.BASELINES[method](tree, leaf))
    after = engine.cut(tree, file)
    removed = score.wood_removed(tree, after)
    baselines.check_budget(method, removed)
    return tree, file, after, removed


def judge(job):
    """All rows for one tree and one method."""
    entry, method, folder, shake, skip, leaf, final_test, files = job
    tree, file, after, removed = cut_tree(entry, method, folder, leaf)
    rows = []
    planned = settings(tree["params"], shake)
    for name, change in planned.items():
        if name in skip:
            continue
        seeds = entry["judgeSeeds"][:1] if shake else entry["judgeSeeds"]
        runs = [score.score(engine.regrow(after, s, 1, change), leaf, final_test=final_test) for s in seeds]
        rows.append({
            "shape": entry["shape"], "seed": entry["seed"], "method": method, "setting": name, "settings": len(planned),
            "files": files, "cutsHash": cuts_hash(cuts_path(folder, entry)) if folder else None,
            "engine": tree["engine"], "cuts": len(file["cuts"]), "woodRemoved": removed,
            **{k: sum(r[k] for r in runs) / len(runs) for k in runs[0]},
            "runs": runs,
        } | ({"provisional": True} if leaf["status"] != "frozen" else {}))
    if fingerprint() != files:
        raise ValueError("the code changed during the run. Rows saved so far are fine. Put it back, or save to a new file")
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


def try_cuts(job):
    """What is wrong with one method's cuts on one tree, or None. Grows and cuts, but never scores."""
    entry, method, folder, leaf = job
    try:
        cut_tree(entry, method, folder, leaf)
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        return f"{entry['shape']}-{entry['seed']}: {e}"


def open_test_run(out, methods, shake, leaf, jobs, no_plain_ai=False):
    """Lets the one test run start or go on. Anything else is an error."""
    def check_frozen():
        if changed := engine.changed_since_calibration():
            raise ValueError(f"changed since the tag calibrated-v1: {', '.join(changed)}")

    def now_running():
        return {"out": str(out.resolve()), "files": fingerprint(), "methods": {
            m: hashlib.sha256("".join(cuts_hash(cuts_path(f, e)) for e in split("test")).encode()).hexdigest()[:16] if f else None
            for m, f in sorted(methods.items())}}

    check_frozen()
    need = {"rule", "solver"} if shake else {"none", "random", "rule", "solver"} | (set() if no_plain_ai else {"plain-ai"})
    if missing := need - methods.keys():
        raise ValueError(f"the test set runs once, so name every method with --methods. Missing: {', '.join(sorted(missing))}")
    now = now_running()

    def places(name):  # the lock, seen by every worktree, and a copy to commit
        return [engine.shared_folder() / f"cut-here-{name}", HERE / "results" / name]

    def note(name):
        return next((json.loads(p.read_text()) for p in places(name) if p.exists()), None)

    name = "TEST-RUN-SHAKEN.json" if shake else "TEST-RUN.json"
    if before := note(name):
        if {k: before[k] for k in now} != now:
            raise ValueError(f"the test set has been run already ({name}, {before['started']}) and something changed since")
        return
    if shake:
        normal = note("TEST-RUN.json")
        if not normal:
            raise ValueError("do the normal test run first")
        if normal["files"] != now["files"] or any(normal["methods"].get(m, "none") != h for m, h in now["methods"].items()):
            raise ValueError("the shaken run needs the same code and the same cuts as the normal test run")
    if out.exists():
        raise ValueError(f"{out} exists, but there is no {name}. Use a new file")
    # Everything that can go wrong before a score, goes wrong here, while the run hasn't counted yet.
    with Pool(jobs) as pool:
        bad = [b for b in pool.imap_unordered(try_cuts, [(e, m, f, leaf) for e in split("test") for m, f in methods.items()]) if b]
    if bad:
        raise ValueError("nothing was scored and the test run hasn't started. Cuts to fix first:\n  " + "\n  ".join(sorted(bad)))
    check_frozen()
    if now_running() != now:
        raise ValueError("something changed while the cuts were tried. Nothing was scored. Start again")
    for p in places(name):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(now | {"started": time.strftime("%Y-%m-%d %H:%M %z")}, indent=2) + "\n")


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--set", choices=["practice", "test"], default="practice")
    ask.add_argument("--out", type=Path)
    ask.add_argument("--methods", nargs="+")
    ask.add_argument("--shake", action="store_true")
    ask.add_argument("--jobs", type=int, default=2, help="trees at once. The Mac mini is shared, so 2")
    ask.add_argument("--provisional", action="store_true", help="practice only: allow a leaf size that isn't frozen yet")
    ask.add_argument("--no-plain-ai", action="store_true", help="test only: run without the plain AI. It can't be added later")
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
        for m in args.methods or ([] if final_test else baselines.BASELINES):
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
            open_test_run(args.out, methods, args.shake, leaf, args.jobs, args.no_plain_ai)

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
