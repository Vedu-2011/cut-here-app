"""Is one method better than another? Compared tree by tree, with a 95% interval.

    python3 bench/stats.py results.jsonl solver rule [--shaken shaken.jsonl]

It wants whole runs: every practice tree or every test tree, all made with the same code and the same cuts.

Each tree is one pair: method A's number minus method B's on that same tree. The interval comes from drawing the trees
again 10,000 times, as many of each shape as the split has, and reading off the middle 95% of the averages.
The bars are frozen in FROZEN.md.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

DRAWS = 10_000
BAR_POINTS = 3.0


def paired(a, b, groups=None, draws=DRAWS):
    """(average of a - b, low, high). `groups` (shapes) keep their size in every draw."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    if a.shape != b.shape or a.ndim != 1 or len(a) < 2:
        raise ValueError("paired: needs two equally long lists, one number per tree")
    if not (np.isfinite(a).all() and np.isfinite(b).all()):
        raise ValueError("paired: a number is missing")
    gain = a - b
    groups = np.zeros(len(gain)) if groups is None else np.asarray(groups)
    luck = np.random.default_rng(20261227)  # same data, same interval
    total = np.zeros(draws)
    for g in np.unique(groups):
        part = gain[groups == g]
        total += part[luck.integers(len(part), size=(draws, len(part)))].sum(1)
    low, high = np.percentile(total / len(gain), [2.5, 97.5])
    return float(gain.mean()), float(low), float(high)


def read(path):
    rows = [json.loads(line) for line in Path(path).read_text().splitlines()]
    return [r for r in rows if r.get("setting", "normal") == "normal"], [r for r in rows if r.get("setting", "normal") != "normal"]


def check_whole(rows, shaken, a, b):
    """Stops on a run that isn't finished, or on rows that don't belong together."""
    rows, shaken = ([r for r in part if r["method"] in (a, b)] for part in (rows, shaken))
    split = json.loads((Path(__file__).parent / "split.json").read_text())
    sets = {name: {(t["shape"], t["seed"]) for t in split[name]} for name in ("practice", "test")}
    trees = {(r["shape"], r["seed"]) for r in rows}
    if trees not in sets.values():
        raise ValueError(f"{len(trees)} trees. That isn't all the practice trees, or all the test trees")
    if len({r["files"] for r in rows + shaken}) > 1:
        raise ValueError("these rows were made with different code")
    if shaken:
        cuts = {(r["shape"], r["seed"], r["method"]): r["cutsHash"] for r in rows}
        done = {}
        for r in shaken:
            if cuts.get(key := (r["shape"], r["seed"], r["method"]), "none") != r["cutsHash"]:
                raise ValueError(f"the shaken run has another tree or other cuts: {key}")
            done.setdefault(key, set()).add(r["setting"])
        planned = {r["settings"] for r in shaken}  # the runner notes how many settings there are
        if done.keys() != cuts.keys() or any({len(s)} != planned for s in done.values()):
            raise ValueError("the shaken run isn't finished")


def line_up(rows, a, b):
    """The two methods' rows, in the same tree order. Both must have every tree, once."""
    table = {}
    for r in rows:
        key = (r["shape"], r["seed"])
        if r["method"] in (a, b):
            if key in table.setdefault(r["method"], {}):
                raise ValueError(f"{r['method']} has tree {key} twice")
            table[r["method"]][key] = r
    for m in (a, b):
        if m not in table:
            raise ValueError(f"no results for {m}")
    if table[a].keys() != table[b].keys():
        odd = sorted(table[a].keys() ^ table[b].keys())
        raise ValueError(f"{a} and {b} weren't run on the same trees, for example {odd[0]}")
    keys = sorted(table[a])
    return [table[a][k] for k in keys], [table[b][k] for k in keys]


def compare(rows, a, b):
    """Gains in share are in points (0 to 100). Gains in lit spots are spots per tree."""
    ra, rb = line_up(rows, a, b)
    shapes = [r["shape"] for r in ra]
    out = {"a": a, "b": b, "trees": len(ra)}
    for key, scale in (("share30", 100), ("share20", 100), ("lit30", 1), ("lit20", 1), ("woodRemoved", 100)):
        x, y = [r[key] * scale for r in ra], [r[key] * scale for r in rb]
        out[key] = {"a": float(np.mean(x)), "b": float(np.mean(y)), "gain": paired(x, y, shapes)}
    out["byShape"] = {
        s: paired([100 * r["share30"] for r in ra if r["shape"] == s], [100 * r["share30"] for r in rb if r["shape"] == s])
        for s in sorted(set(shapes))
    }
    out["losses"] = [(r["shape"], r["seed"]) for r, q in zip(ra, rb) if r["share30"] < q["share30"]]
    return out


def bars(result):
    """The pass bars. All must be true to say A beats B."""
    gain, low, _ = result["share30"]["gain"]
    return {
        f"at least {BAR_POINTS:g} points more young wood in good light": gain >= BAR_POINTS,
        "the whole 95% interval is above 0": low > 0,
        "at least as many lit spots per tree": result["lit30"]["a"] >= result["lit30"]["b"],
    }


def worst_shake(shaken, a, b):
    """(setting, gain) where A gains least over B, with the growth numbers moved 25% up or down."""
    settings = sorted({r["setting"] for r in shaken})
    gains = {}
    for s in settings:
        ra, rb = line_up([r for r in shaken if r["setting"] == s], a, b)
        gains[s] = 100 * float(np.mean([x["share30"] - y["share30"] for x, y in zip(ra, rb)]))
    worst = min(gains, key=gains.get)
    return worst, gains[worst], len(settings)


def main():
    ask = argparse.ArgumentParser(description="Compare two methods, tree by tree.")
    ask.add_argument("results")
    ask.add_argument("a")
    ask.add_argument("b")
    ask.add_argument("--shaken", help="the file from the --shake run, if it is another one")
    args = ask.parse_args()
    try:
        rows, shaken = read(args.results)
        if args.shaken:
            shaken += read(args.shaken)[1]
        check_whole(rows, shaken, args.a, args.b)
        if any(r.get("provisional") for r in rows + shaken):
            print("NOTE: leaf size wasn't frozen for these. They don't count.")
        result = compare(rows, args.a, args.b)
        print(f"{result['trees']} trees, {args.a} against {args.b}")
        for key in ("share30", "share20", "lit30", "lit20", "woodRemoved"):
            r = result[key]
            gain, low, high = r["gain"]
            print(f"  {key:12} {r['a']:7.2f}  {r['b']:7.2f}   gain {gain:+.2f} ({low:+.2f} to {high:+.2f})")
        for shape, (gain, low, high) in result["byShape"].items():
            print(f"  share30 on {shape:12} gain {gain:+.2f} ({low:+.2f} to {high:+.2f})")
        print(f"  {args.a} loses on {len(result['losses'])} trees")
        checks = bars(result)
        if shaken:
            name, gain, count = worst_shake(shaken, args.a, args.b)
            print(f"  worst of {count} shaken settings: {name}, gain {gain:+.2f}")
            checks["gain above 0 in the worst shaken setting"] = gain > 0
        for text, ok in checks.items():
            print(f"  {'PASS' if ok else 'FAIL'}  {text}")
        if not shaken:
            print("  NOT RUN  shaken settings")
    except (OSError, ValueError, KeyError) as e:
        sys.exit(f"stats.py: {e}")


if __name__ == "__main__":
    main()
