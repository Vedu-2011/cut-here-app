"""Fills the tables of docs/SOLVER.md from the saved results in docs/solver/. Nothing here grows or scores a tree.

    python3 cli/solver_report.py          (writes the tables)
    python3 cli/solver_report.py check    (stops if a table is not what the files say)

Intervals and pairs come from bench/stats.py, unchanged.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "bench"))
import stats  # noqa: E402

HERE = ROOT / "docs/solver"
DOC = ROOT / "docs/SOLVER.md"
NAMES = {
    "none": "No cuts",
    "random": "Random cuts",
    "rule": "Simple rule (the harness's own)",
    "gardener": "Gardener's list (dead, crossing, inward, upright)",
    "greedy-winter": "Greedy, looks at the tree as it stands",
    "greedy": "Greedy, regrows a summer after every cut",
    "greedy-any": "The same greedy, any number of cuts",
    "quick": "Solver, quick setting for phones",
    "solver": "**Solver**",
    "solver-any": "Solver, any number of cuts",
}
MAIN = ["none", "random", "rule", "gardener", "greedy-winter", "greedy", "quick", "solver"]
RIVALS = ["none", "random", "rule", "gardener", "greedy-winter", "greedy"]
GROUPS = ["sparse", "medium", "dense"]
TIE = 0.5  # points


def rows_of(name):
    """{method: {(shape, seed): row}}"""
    table, files = {}, set()
    for r in map(json.loads, (HERE / f"{name}.jsonl").read_text().splitlines()):
        mine, tree = table.setdefault(r["method"], {}), (r["shape"], r["seed"])
        if tree in mine:
            sys.exit(f"{name}.jsonl has {tree} twice for {r['method']}")
        mine[tree] = r
        files.add(r["files"])
    if len(files) != 1:
        sys.exit(f"{name}.jsonl mixes results of different code")
    return table


def pick(table, method, key, trees, scale=1):
    return [table[method][t][key] * scale for t in trees]


def gain(table, a, b, trees, key="share30", scale=100):
    return stats.paired(pick(table, a, key, trees, scale), pick(table, b, key, trees, scale), [s for s, _ in trees])


def alone(table, m, trees):
    x = pick(table, m, "share30", trees, 100)
    return stats.paired(x, np.zeros(len(x)), [s for s, _ in trees])


def md(head, lines):
    return "\n".join("| " + " | ".join(map(str, row)) + " |" for row in [head, ["---"] * len(head), *lines])


def span(g, digits=1, sign=False):
    f = f"{{:{'+' if sign else ''}.{digits}f}}"
    return f"{f.format(g[0])} ({f.format(g[1])} to {f.format(g[2])})"


def duel(table, a, b, trees):
    d = np.subtract(pick(table, a, "share30", trees, 100), pick(table, b, "share30", trees, 100))
    win, lose = int((d >= TIE).sum()), int((d <= -TIE).sum())
    return f"{win} / {len(d) - win - lose} / {lose}"


def scores(name, trees, methods):
    table = rows_of(name)
    lines = []
    for m in methods:
        rows = [table[m][t] for t in trees]
        mean = lambda k, s=1: s * float(np.mean([r[k] for r in rows]))  # noqa: E731
        lines.append([NAMES[m], span(alone(table, m, trees)), f"{mean('share20', 100):.1f}", f"{mean('lit30'):.0f}", f"{mean('spots'):.0f}", f"{mean('woodRemoved', 100):.1f}%"])
    return md(["Method", "Young wood in good light, points (95% interval)", "Same at 20% sun", "Lit spots per tree", "All spots", "Wood taken off"], lines)


def duels(table, trees, solver="solver", rivals=RIVALS):
    return md(
        ["Solver against", "Gain in points (95% interval)", "Win / tie / lose", "Lit spots, gain per tree"],
        [[NAMES[m], span(gain(table, solver, m, trees), 1, True), duel(table, solver, m, trees), span(gain(table, solver, m, trees, "lit30", 1), 0, True)] for m in rivals],
    )


def verdict(ok):
    return "**PASS**" if ok else "**FAIL**"


def blocks():
    lists = json.loads((HERE / "trees.json").read_text())["practice"]
    group = {(t["shape"], t["seed"]): t["group"] for t in lists}
    every = sorted(group)
    dense = [t for t in every if group[t] == "dense"]
    table, split = rows_of("practice"), rows_of("split")
    eighty = sorted(split["solver"])
    if len(every) != 360 or len(eighty) != 80 or any(table[m].keys() != group.keys() for m in table) or any(len(split[m]) != 80 for m in split):
        sys.exit("a run is not finished")
    out = {}

    result = stats.compare([r for m in split.values() for r in m.values()], "solver", "rule")
    bars = stats.bars(result)
    g = result["share30"]["gain"]
    lines = [["Plan: 80 split practice trees, solver against the simple rule", text, {0: f"{g[0]:+.1f} points", 1: f"{g[1]:+.1f} to {g[2]:+.1f}", 2: f"{result['lit30']['a']:.0f} against {result['lit30']['b']:.0f}"}[i], verdict(ok)]
             for i, (text, ok) in enumerate(bars.items())]
    mine = alone(table, "solver", dense)
    for m in ["random", "greedy-winter", "greedy"]:
        its = alone(table, m, dense)
        lines.append([f"Job: 120 dense practice trees, solver against {NAMES[m].lower() if m == 'random' else NAMES[m][0].lower() + NAMES[m][1:]}", "the two intervals don't touch", f"{span(mine)} against {span(its)}", verdict(mine[1] > its[2])])
    out["checks"] = md(["Check", "Bar", "Result", ""], lines)

    out["practice"] = scores("practice", every, MAIN)
    out["duels"] = duels(table, every)
    out["dense"] = scores("practice", dense, MAIN) + "\n\n" + duels(table, dense)
    out["groups"] = md(["Method", *(f"{g.capitalize()}, 120 trees" for g in GROUPS)],
                       [[NAMES[m], *(span(alone(table, m, [t for t in every if group[t] == g])) for g in GROUPS)] for m in MAIN])
    out["split"] = scores("split", eighty, [m for m in MAIN if m in split]) + "\n\n" + duels(split, eighty, rivals=[m for m in RIVALS if m in split])

    table |= rows_of("dense-any")
    cut_row = lambda m: [NAMES[m], f"{np.mean(pick(table, m, 'cuts', dense)):.1f}", max(pick(table, m, 'cuts', dense)), span(alone(table, m, dense)), f"{np.mean(pick(table, m, 'lit30', dense)):.0f}"]  # noqa: E731
    out["any"] = md(["Method", "Cuts per dense tree, dead branches too", "Most on one tree", "Points", "Lit spots"], [cut_row(m) for m in ["rule", "random", "greedy", "solver", "greedy-any", "solver-any"]]) + (
        f"\n\nWithout a limit on the number of cuts, the solver against that greedy on the 120 dense trees: {span(gain(table, 'solver-any', 'greedy-any', dense), 1, True)} points. "
        f"The solver held to 12 cuts against that greedy with no limit: {span(gain(table, 'solver', 'greedy-any', dense), 1, True)}.")

    lost = sorted((100 * (split["solver"][t]["share30"] - split["rule"][t]["share30"]), t) for t in eighty)
    lost = [x for x in lost if x[0] < 0]
    lost_all = [t for t in every if table["solver"][t]["share30"] < table["rule"][t]["share30"]]
    out["losses"] = (f"Here every loss counts, also one of less than half a point. On the 80 trees the simple rule beats the solver on **{len(lost)}**. On the 360 trees, on **{len(lost_all)}** ({', '.join(f'{n} {g}' for g in GROUPS for n in [sum(group[t] == g for t in lost_all)])}).\n\n"
                     + (md(["Tree", "Solver minus rule, points", "Lit spots, solver and rule"], [[f"{s} {seed}", f"{d:.1f}", f"{split['solver'][s, seed]['lit30']:.0f} and {split['rule'][s, seed]['lit30']:.0f}"] for d, (s, seed) in lost]) if lost else ""))

    later = rows_of("split-3-summers")
    out["later"] = scores("split-3-summers", eighty, [m for m in MAIN if m in later]) + "\n\n" + duels(later, eighty, rivals=[m for m in RIVALS if m in later])

    phone = json.loads((HERE / "phone.json").read_text())
    out["phone"] = md(["Tree", "Pieces", "First plan", "Answer with reasons", "Finished?", "Points it expects, and without the limit", "Longest frame, with the worker busy"],
                      [[f"{r['shape']}, year {r['years']}", r["pieces"], f"{r['firstPlanMs'] / 1000:.1f} s", f"{r['answerMs'] / 1000:.1f} s", "yes" if r["finished"] else "wrapped up early", f"{100 * r['share']:.1f} and {100 * r['shareWithoutLimit']:.1f}", f"{r['longestFrameMs']} ms"] for r in phone["rows"]])
    return out


def main(how="write"):
    old = text = DOC.read_text()
    for name, body in blocks().items():
        text, n = re.subn(rf"(<!-- {name}: [^\n]*-->\n).*?(\n<!-- end {name} -->)", lambda m: m[1] + body + m[2], text, flags=re.S)
        if n != 1:
            sys.exit(f"docs/SOLVER.md needs one place for {name}")
    if how == "check":
        sys.exit("docs/SOLVER.md is not what the files say. Run: python3 cli/solver_report.py" if text != old else 0)
    DOC.write_text(text)


if __name__ == "__main__":
    main(*sys.argv[1:])
