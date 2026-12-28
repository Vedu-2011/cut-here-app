"""Writes the result of the frozen run from its saved files. Nothing here grows or scores a tree.

    python3 bench/final_report.py bench/results/frozen bench/FINAL.json docs/RESULT.md
    python3 bench/final_report.py bench/results/frozen bench/FINAL.json docs/RESULT.md --check    (stops if they aren't what the files say)

The folder holds main.jsonl and shaken.jsonl from run.py, later.jsonl from later.py, ai/trees.jsonl from plain_ai.py and SHA256SUMS.
Every interval, pair and bar comes from stats.py, unchanged. It works on a whole practice run too, and then says so.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

import run
import stats

NAMES = {
    "none": "No cuts",
    "random": "Random cuts",
    "rule": "Simple rule",
    "plain-ai": "Plain AI",
    "greedy": "Best greedy, 12 cuts",
    "greedy-any": "Best greedy, no cut limit",
    "quick": "Solver, phone setting",
    "solver": "**Solver**",
}
SHAPES = {"open-center": "Open center", "one-trunk": "One trunk", "neglected": "Neglected", "leaning": "Leaning"}
NUMBERS = (("share30", 100), ("share20", 100), ("lit30", 1), ("lit20", 1), ("spots", 1), ("woodRemoved", 100), ("cuts", 1))
BY_SHAPE = (("share30", 100, "Young wood in good light, %"), ("share20", 100, "The same at 20% sun, %"), ("lit30", 1, "Lit spots per tree"))


def interval(three):
    return dict(zip(("mean", "low", "high"), (round(x, 4) for x in three)))


def gain(three):
    return {"gain" if k == "mean" else k: v for k, v in interval(three).items()}


def load(path, trees):
    """The rows of a whole run: every method on every tree, once, all from the same code."""
    rows, _ = stats.read(path)
    seen = [(r["shape"], r["seed"], r["method"]) for r in rows]
    methods = {m for *_, m in seen}
    if len(set(seen)) != len(seen) or set(seen) != {(*t, m) for t in trees for m in methods}:
        raise ValueError(f"{path} isn't a whole run")
    if len({r["files"] for r in rows}) != 1:
        raise ValueError(f"{path} mixes results of different code")
    return rows


def by_method(rows):
    out = {}
    for m in [m for m in NAMES if any(r["method"] == m for r in rows)]:
        mine = [r for r in rows if r["method"] == m]
        zero, shapes = np.zeros(len(mine)), [r["shape"] for r in mine]
        out[m] = {k: interval(stats.paired([r[k] * s for r in mine], zero, shapes)) for k, s in NUMBERS}
        out[m]["byShape"] = {}
        for s in SHAPES:
            part = {k: [r[k] * by for r in mine if r["shape"] == s] for k, by, _ in BY_SHAPE}
            out[m]["byShape"][s] = {k: interval(stats.paired(v, np.zeros(len(v)))) for k, v in part.items()}
    return out


def against(rows, me="solver"):
    out = {}
    for m in [m for m in NAMES if m != me and any(r["method"] == m for r in rows)]:
        c = stats.compare(rows, me, m)
        lose = len(c["losses"])
        win = len(stats.compare(rows, m, me)["losses"])
        out[m] = {k: gain(c[k]["gain"]) for k in ("share30", "share20", "lit30", "lit20", "woodRemoved")}
        out[m] |= {"byShape": {s: gain(c["byShape"][s]) for s in SHAPES}, "treesWon": win, "treesTied": c["trees"] - win - lose, "treesLost": lose}
    return out


def final(folder):
    sums = dict(reversed(line.split("  ", 1)) for line in (folder / "SHA256SUMS").read_text().splitlines())
    have = {f"./{p.relative_to(folder).as_posix()}": hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.rglob("*") if p.is_file() and p.name not in ("SHA256SUMS", ".DS_Store")}
    if odd := sorted(k for k in sums.keys() | have.keys() if sums.get(k) != have.get(k)):
        raise ValueError(f"{len(odd)} saved files don't match SHA256SUMS, for example {odd[0]}")
    main, shaken = stats.read(folder / "main.jsonl")[0], stats.read(folder / "shaken.jsonl")[1]
    trees = {(r["shape"], r["seed"]) for r in main}
    which = next((n for n in ("practice", "test") if trees == {(t["shape"], t["seed"]) for t in run.split(n)}), None)
    if not which:
        raise ValueError(f"{len(trees)} trees. That isn't a whole set")
    main, later = load(folder / "main.jsonl", trees), load(folder / "later.jsonl", trees)
    cuts = {(r["shape"], r["seed"], r["method"]): (r["files"], r["cutsHash"]) for r in main}
    if any(cuts.get((r["shape"], r["seed"], r["method"])) != (r["files"], r["cutsHash"]) or r.get("summers") != 3 for r in later) or len(later) != len(main):
        raise ValueError("later.jsonl doesn't belong to main.jsonl")
    stats.check_whole(main, shaken, "solver", "rule")

    versus = stats.compare(main, "solver", "rule")
    worst, least, count = stats.worst_shake(shaken, "solver", "rule")
    bars = stats.bars(versus) | {"gain above 0 in the worst shaken setting": least > 0}
    holds = all(bars.values())
    methods = by_method(main)
    x, y = (methods[m]["share30"]["mean"] for m in ("solver", "rule"))
    who = f"On {len(trees)} trees it had never seen" if which == "test" else f"On {len(trees)} practice trees"
    sentence = f"{who}, the app's plan left {x:.1f}% of young wood in good light; the simple pruning rule left {y:.1f}%."
    if not holds:
        sentence += " The app's plan did not pass every check we set before the test, so we don't say it beats the rule."
    lit = {m: methods[m]["lit30"]["mean"] for m in ("solver", "rule", "none")}
    beside = (f"Lit spots per tree: {lit['solver']:.0f} with the app's plan, {lit['rule']:.0f} with the rule, {lit['none']:.0f} on the uncut tree. "
              f"At 20% of full sun the shares are {methods['solver']['share20']['mean']:.1f}% and {methods['rule']['share20']['mean']:.1f}%.")
    lost = sorted((round(100 * (a["share30"] - b["share30"]), 4), a["shape"], a["seed"], a["lit30"], b["lit30"])
                  for a, b in zip(*stats.line_up(main, "solver", "rule")) if a["share30"] < b["share30"])
    ai = None
    if (folder / "ai/trees.jsonl").exists() != ("plain-ai" in methods):
        raise ValueError("the plain AI has scores without ai/trees.jsonl, or the other way around")
    if "plain-ai" in methods:
        lines = {(r["shape"], r["seed"]): r for r in map(json.loads, (folder / "ai/trees.jsonl").read_text().splitlines())}
        if lines.keys() != trees:
            raise ValueError("ai/trees.jsonl doesn't have every tree")
        ai = {"trees": len(lines), "secondTries": sum(r["tries"] > 1 for r in lines.values()), "misses": sum(r["miss"] for r in lines.values())}
        good = [r for r in main if not lines[r["shape"], r["seed"]]["miss"]]
        if ai["trees"] - ai["misses"] > 1:
            a, b = stats.line_up(good, "solver", "plain-ai")
            x, y, shapes = [100 * r["share30"] for r in a], [100 * r["share30"] for r in b], [r["shape"] for r in a]
            ai["goodAnswersOnly"] = {"trees": len(a), "plainAi": interval(stats.paired(y, np.zeros(len(y)), shapes)), "solverMinus": gain(stats.paired(x, y, shapes))}
    alive, no_plan = {}, {}
    for m in [m for m in methods if (folder / f"cuts/{m}.jsonl").exists()]:
        note = folder / f"cuts/{m}.no-plan.jsonl"
        no_plan[m] = sorted({(r["shape"], r["seed"]) for r in map(json.loads, note.read_text().splitlines())} if note.exists() else [])
        took = {(r["shape"], r["seed"]): r["cuts"] for r in map(json.loads, (folder / f"cuts/{m}.jsonl").read_text().splitlines())}
        if took.keys() | set(no_plan[m]) != trees:
            raise ValueError(f"cuts/{m}.jsonl doesn't have every tree")
        alive[m] = {"mean": round(float(np.mean(list(took.values()))), 4), "most": max(took.values())}
    return {
        "set": which, "trees": len(trees), "code": main[0]["files"], "holds": holds, "sentence": sentence, "beside": beside,
        "bars": [{"bar": b, "pass": bool(ok)} for b, ok in bars.items()],
        "shaken": {"settings": count, "worst": worst, "gain": round(least, 4)},
        "methods": methods, "solverMinus": against(main),
        "plainAi": ai, "liveBranchesCut": alive, "noPlan": no_plan,
        "threeSummers": {"methods": by_method(later), "solverMinus": against(later)},
        "lostToRule": [dict(zip(("points", "shape", "seed", "litSolver", "litRule"), x)) for x in lost],
    }


def md(head, lines):
    return "\n".join("| " + " | ".join(map(str, row)) + " |" for row in [head, ["---"] * len(head), *lines])


def span(d, digits=1):
    sign = "+" if "gain" in d else ""
    return "{:{f}} ({:{f}} to {:{f}})".format(*d.values(), f=f"{sign}.{digits}f")


def scores(methods):
    return md(["Method", "Young wood in good light, % (95% interval)", "Same at 20% sun, %", "Lit spots per tree", "All spots", "Wood taken off", "Cuts, dead branches too"],
              [[NAMES[m], span(d["share30"]), span(d["share20"]), f"{d['lit30']['mean']:.1f}", f"{d['spots']['mean']:.1f}", f"{d['woodRemoved']['mean']:.1f}%", f"{d['cuts']['mean']:.1f}"] for m, d in methods.items()])


def duels(minus):
    return md(["Solver against", "Gain in points (95% interval)", "Same at 20% sun", "Lit spots, gain per tree", "Trees won / exactly equal / lost"],
              [[NAMES[m], span(d["share30"]), span(d["share20"]), span(d["lit30"]), f"{d['treesWon']} / {d['treesTied']} / {d['treesLost']}"] for m, d in minus.items()])


def three(f):
    """Who leads after three summers, solver or simple rule, in words."""
    t = f["threeSummers"]
    d, m, first = t["solverMinus"]["rule"]["share30"], t["methods"], f["solverMinus"]["rule"]["share30"]
    figures = f"{m['solver']['share30']['mean']:.1f}% against {m['rule']['share30']['mean']:.1f}%, a difference of {span(d)} points"
    if d["low"] > 0:
        return f"The solver is {'still ' if first['low'] > 0 else 'then '}ahead of the simple rule: {figures}."
    if d["high"] < 0:
        return f"**The solver is then behind the simple rule:** {figures}."
    if first["low"] > 0:
        return f"**The solver's lead over the simple rule is then gone:** {figures}."
    return f"There is no clear difference between the solver and the simple rule then: {figures}."


def page(f, folder):
    test, minus, m = f["set"] == "test", f["solverMinus"], f["methods"]
    ai = f["plainAi"]
    parts = [
        f"# The result on the {f['trees']} {'test' if test else 'practice'} trees",
        "" if test else "**A rehearsal on practice trees. Not the result.**\n",
        f"> {f['sentence']}\n",
        f"{f['beside']}\n",
        "Written by `bench/final_report.py` from the files in `" + folder.as_posix() + "`. " + ("The plan was fixed before any of these trees was grown: `bench/RUN-PLAN.md`. The bars are in `bench/FROZEN.md`." if test else ""),
        "A separate light judge scored every method, with the same growth model the solver uses. It is not an independent test, and it says nothing yet about real trees.\n",
        "## The bars",
        "All four must hold to say the solver beats the simple rule. " + ("**All four hold.**" if f["holds"] else "**They don't all hold, so that claim is dropped.**") + "\n",
        md(["Bar", "Result", ""], [[b["bar"], r, "**PASS**" if b["pass"] else "**FAIL**"] for b, r in zip(f["bars"], (
            f"{minus['rule']['share30']['gain']:+.3f} points", f"{minus['rule']['share30']['low']:+.3f} to {minus['rule']['share30']['high']:+.3f}",
            f"{m['solver']['lit30']['mean']:.3f} against {m['rule']['lit30']['mean']:.3f}",
            f"{f['shaken']['gain']:+.3f} points, with {f['shaken']['worst']} (the worst of {f['shaken']['settings']})"))]),
        "\n## Every method, next summer",
        "Read the share and the number of lit spots together. Cutting shaded wood can raise the share without lighting one more twig, and the uncut tree is in the table to show that.\n",
        scores(m) + "\n",
        duels(minus),
        "\nNot everyone has the same tools. The solver and the greedy ones may also shorten a branch. The plain AI can only take whole branches off, and random cuts and the simple rule shorten one only when nothing else fits the wood budget. Some of the solver's lead can come from that.",
        "\n" + (f"The plain AI answered for all {ai['trees']} trees. {ai['secondTries']} needed a second try, and {ai['misses']} were bad twice. Those count as misses: the harness finished the AI's list with the simple rule's, and an answer nobody could read became the rule's own cuts." +
                (f" On its {ai['goodAnswersOnly']['trees']} good answers alone the AI gets {span(ai['goodAnswersOnly']['plainAi'])}, and the solver minus the AI is {span(ai['goodAnswersOnly']['solverMinus'])} points." if "goodAnswersOnly" in ai else "") if ai
                else "**The plain AI did not play.** It was planned as a rival, but it was left out before any score was seen, and under the rules of `bench/FROZEN.md` it can't be added later."),
        "\n## By type of tree",
        *(f"{title}:\n\n" + md(["Method", *SHAPES.values()], [[NAMES[k], *(span(d["byShape"][s][key]) for s in SHAPES)] for k, d in m.items()]) + "\n" for key, _, title in BY_SHAPE),
        "Young wood in good light, gain in points:\n",
        md(["Solver against", *SHAPES.values()], [[NAMES[k], *(span(d["byShape"][s]) for s in SHAPES)] for k, d in minus.items()]),
        "\n## Two limits that go with any claim",
        "**1. Three summers later, with no more pruning.** Same cuts, scored after three summers instead of one. " + three(f) + "\n",
        scores(f["threeSummers"]["methods"]) + "\n",
        duels(f["threeSummers"]["solverMinus"]),
    ]
    if "greedy-any" in minus:
        live = f["liveBranchesCut"]
        parts += ["\n**2. The best greedy with no limit on the number of cuts.** The solver makes at most 12 cuts, and dead branches come off on top of that. " +
                  f"Without the limit, greedy makes {live['greedy-any']['mean']:.1f} cuts per tree on living branches, against {live['solver']['mean']:.1f}. The solver minus that greedy: {span(minus['greedy-any']['share30'])} points."]
    for name, bare in f["noPlan"].items():
        if bare:
            parts += [f"\n{NAMES[name]} found no plan inside the budget for {len(bare)} trees and got the simple rule's cuts there: {', '.join(f'{SHAPES[s]} {seed}' for s, seed in bare)}."]
    lost = f["lostToRule"]
    parts += [f"\n## Every tree the solver lost to the simple rule: {len(lost)} of {f['trees']}",
              "Any loss counts here, however small.\n",
              md(["Tree", "Solver minus rule, points", "Lit spots, solver and rule"], [[f"{SHAPES[x['shape']]} {x['seed']}", f"{x['points']:.2f}", f"{x['litSolver']:.1f} and {x['litRule']:.1f}"] for x in lost]) if lost else "None."]
    return "\n".join(p for p in parts if p != "") + "\n"


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for name in ("folder", "json", "page"):
        ask.add_argument(name, type=Path)
    ask.add_argument("--check", action="store_true")
    args = ask.parse_args()
    try:
        f = final(args.folder)
        for path, text in ((args.json, json.dumps(f, indent=2) + "\n"), (args.page, page(f, args.folder))):
            if not args.check:
                path.write_text(text)
            elif path.read_text() != text:
                raise ValueError(f"{path} isn't what the saved files say")
        print(f["sentence"])
        for b in f["bars"]:
            print("PASS" if b["pass"] else "FAIL", b["bar"])
    except (OSError, ValueError, KeyError) as e:
        sys.exit(f"final_report.py: {e}")


if __name__ == "__main__":
    main()
