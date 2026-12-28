"""The plain-AI rival: Claude gets the simple rule's own branch table and the same wood budget, and picks the cuts.

    python3 cli/plain_ai.py practice OUTDIR [--first 10] [--jobs 3]
    python3 cli/plain_ai.py test OUTDIR [--jobs 3]        (needs the tag frozen-plan)

It runs `claude -p` with no tools, no settings, no project files and no memory, from an empty folder, on the Claude Code plan.
Never with an API key: every ANTHROPIC_ and CLAUDE variable is taken out of its environment, except the plan's own sign-in
(CLAUDE_CODE_OAUTH_TOKEN), if there is one. It is only passed on, never printed or saved.

OUTDIR/answers/<shape>-<seed>-<try>.json  every answer, word for word, with the prompt that got it
OUTDIR/cuts/<shape>-<seed>.json           the cuts, ready for run.py
OUTDIR/trees.jsonl                        one line per tree: how it went
Stop it any time and run it again: it goes on. An answer that is saved is never asked for again.

A good answer names real branches and takes off 23 to 25%. A bad one gets one more try, with the reason it was bad.
Bad twice = a miss. Then the harness's own budget filler goes down the AI's list, in the AI's order, like it does for the rule,
and after that down the simple rule's list. An answer nobody can read ends up as the simple rule's own cuts. So a miss is still
scored, and it is counted in the open: the report also gives the AI's score on its good answers alone.
A usage limit or a broken connection is not an answer: the script waits and asks again. A missing login stops it at once.

It lives here and not in bench/, because nothing in bench/ but engine.py may start another program.
It never scores anything and never sees a score.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bench"))
import baselines  # noqa: E402
import engine  # noqa: E402
import plan_tag  # noqa: E402
import run  # noqa: E402
import score  # noqa: E402

MODEL, EFFORT, TRIES = "claude-opus-5-6", "high", 2
PLAN_LOGIN = "CLAUDE_CODE_OAUTH_TOKEN"
LOGIN = re.compile(r"authenticat|not logged in|/login|auth login|invalid api key", re.I)
SYSTEM = "You are an expert at pruning fruit trees. Think the choice through, then answer in exactly the format you are asked for."
ASK = """This is a fruit tree in winter. Choose which branches to cut off.

GOAL: next summer, after the tree has grown for one more season, as large a share as possible of its 1 to 3 year old wood should get at least 30% of full sun. Light comes from the whole sky, evenly. Leaves and wood block it.{wall} The tree answers cuts with new shoots, and those make shade too.

WOOD BUDGET: together the cuts must take off between 23% and 25% of the tree's live wood, measured as branch length. Aim for 24%. Outside 23 to 25% the answer doesn't count. Make as many or as few cuts as you like.

HOW CUTS WORK: cutting a branch takes off the whole branch and every branch that grows from it. Dead wood is already gone.

THE TABLE has one row per live side branch. The trunk is not in it and can't be cut.
- id: the branch
- growsFrom: the branch it grows from ({trunk} is the trunk)
- share: percent of the tree's live wood this branch holds, with everything that grows from it. If you cut a branch and also one that grows from it, that wood counts only once
- degreesFromUp: 0 points straight up, 90 is level
- heightOfBase: meters above the ground where it starts
- thickness: centimeters at its base
- age: years
- youngPieces: pieces of 1 to 3 year old wood on it and on what grows from it
- light: percent of full sun they get now, on average, before any cut
- crosses: branches it touches or nearly touches

{table}

Check that your shares add up to between 23 and 25 before you answer. Finish with one line of JSON and nothing after it, the most important cut first:
{{"cut": [id, id, id]}}"""
AGAIN = """

You answered this before{before}. That didn't count: {why} Choose again, in the same format."""
WALL = " So does a solid wall {height:g} m high and {wide:g} m wide, {far:g} m south of the trunk."


def table(rows):
    lines = ["id,growsFrom,share,degreesFromUp,heightOfBase,thickness,age,youngPieces,light,crosses"]
    for r in rows:
        lines.append(f"{r['id']},{r['growsFrom']},{100 * r['share']:.3f},{r['degreesFromUp']:.0f},{r['heightOfBase']:.2f},"
                     f"{100 * r['thickness']:.1f},{r['age']},{r['youngPieces']},{100 * r['light']:.0f},{' '.join(map(str, r['crosses']))}")
    return "\n".join(lines)


def wall_words(wall):
    (x0, z0), (x1, z1) = wall["from"], wall["to"]
    if z0 != z1 or z0 <= 0 or x0 != -x1:
        raise ValueError("a wall that isn't straight south of the trunk. The question has no words for it")
    return WALL.format(height=wall["height"], wide=abs(x1 - x0), far=z0)


def read_answer(text):
    """The ids in the last {"cut": [...]} of the answer, or None."""
    found = re.findall(r'\{\s*"cut"\s*:\s*\[([^\]]*)\]\s*\}', text)
    if not found or not re.fullmatch(r"\s*\d+\s*(,\s*\d+\s*)*", found[-1]):
        return None
    return list(dict.fromkeys(int(x) for x in found[-1].split(",")))


def with_dead(tree, ids):
    """These branches as cuts. Dead branches come off too, for free, as they do for the rule. One inside another is no cut at all."""
    wood = baselines.Wood(tree)
    dead = [i for i, n in wood.nodes.items() if n["axis"] == "side" and not n["alive"] and wood.nodes[n["parent"]]["alive"]]
    picked = set(ids) | set(dead)
    inside = {k for i in picked for k in wood.beyond(i)}
    return [{"node": i, "kind": "thin"} for i in [*dead, *ids] if i not in inside]


def judge_answer(tree, rows, ids):
    """(cuts, share of wood) for a good answer, or a sentence that says what is wrong."""
    if ids is None:
        return 'there was no line like {"cut": [1, 2, 3]} at the end.'
    if odd := [i for i in ids if i not in {r["id"] for r in rows}]:
        return f"not in the table: {', '.join(map(str, odd[:10]))}."
    cuts = with_dead(tree, ids)
    removed = score.wood_removed(tree, engine.cut(tree, engine.cuts_file(tree, cuts)))
    try:
        baselines.check_budget("plain-ai", removed)
    except ValueError:
        return f"those cuts take off {removed:.2%} of the live wood, not 23 to 25%."
    return cuts, removed


def ask_claude(prompt):
    """One answer, as the program gives it. Waits through usage limits and lost connections."""
    env = {k: v for k, v in os.environ.items() if k == PLAN_LOGIN or not re.match(r"ANTHROPIC|CLAUDE|AI_AGENT", k)}
    for wait in (30, 60, 120, 300, 600, 900, 900, 900, 900, 900, 900, 900, 900):
        with tempfile.TemporaryDirectory(prefix="plain-ai-") as empty:
            try:
                done = subprocess.run(
                    ["claude", "-p", "--model", MODEL, "--effort", EFFORT, "--tools", "", "--system-prompt", SYSTEM, "--setting-sources", "",
                     "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "json"],
                    input=prompt, capture_output=True, text=True, cwd=empty, env=env, timeout=1200)
                reply = json.loads(done.stdout)
                if done.returncode == 0 and not reply.get("is_error") and isinstance(reply.get("result"), str):
                    if not any(name.startswith(MODEL) for name in reply["modelUsage"]):
                        raise RuntimeError(f"another model answered: {', '.join(reply['modelUsage'])}")
                    return reply
                why = str(reply.get("result"))[:200]
                if LOGIN.search(why):
                    raise RuntimeError(f"claude has no login here, and only a person can fix that ({why})")
            except (subprocess.TimeoutExpired, json.JSONDecodeError) as e:
                why = str(e)[:200]
        print(f"no answer ({why}). Trying again in {wait} s", flush=True)
        time.sleep(wait)
    raise RuntimeError("claude gave no answer for over two hours. Run this again later: it goes on")


def one_tree(entry, out):
    name = f"{entry['shape']}-{entry['seed']}"
    done = out / "cuts" / f"{name}.json"
    if done.exists():
        return
    tree = engine.grow(entry["seed"], entry["shape"], entry["years"])
    rows = baselines.branch_table(tree, score.leaf_size(False))
    first = prompt = ASK.format(trunk=tree["nodes"][0]["id"], table=table(rows), wall="".join(map(wall_words, tree["walls"])))
    tried, good = [], None
    for k in range(1, TRIES + 1):
        path = out / "answers" / f"{name}-{k}.json"
        if path.exists():
            saved = json.loads(path.read_text())
            if saved["prompt"] != prompt:
                raise ValueError(f"{path.name} answers another prompt. Use a new folder")
        else:
            began = time.time()
            saved = {"model": MODEL, "effort": EFFORT, "system": SYSTEM, "prompt": prompt, "seconds": None, "reply": ask_claude(prompt)}
            saved["seconds"] = round(time.time() - began, 1)
            write(path, saved)
        ids = read_answer(saved["reply"]["result"])
        verdict = judge_answer(tree, rows, ids)
        tried.append({"ids": ids, "wrong": verdict if isinstance(verdict, str) else None})
        if not isinstance(verdict, str):
            good = verdict
            break
        prompt = first + AGAIN.format(before=f' with {{"cut": {json.dumps(ids)}}}' if ids else "", why=verdict)
    if good:
        cuts, removed = good
    else:
        known = {r["id"] for r in rows}
        own = [i for t in reversed(tried) for i in t["ids"] or [] if i in known]
        cuts = baselines.fill_budget(tree, [(i, None) for i in dict.fromkeys(own)] + baselines.rule_order(rows))
        removed = score.wood_removed(tree, engine.cut(tree, engine.cuts_file(tree, cuts)))
        baselines.check_budget("plain-ai", removed)
    with (out / "trees.jsonl").open("a") as f:
        f.write(json.dumps({"shape": entry["shape"], "seed": entry["seed"], "branches": len(rows), "tries": len(tried), "miss": not good,
                            "wrong": [t["wrong"] for t in tried if t["wrong"]], "removed": removed, "cuts": len(cuts)}) + "\n")
    write(done, engine.cuts_file(tree, cuts))
    print(f"{name}: {len(rows)} branches, {len(tried)} tries, {'MISS' if not good else 'ok'}, {removed:.2%}", flush=True)


def write(path, data):
    part = path.with_suffix(".part")
    part.write_text(json.dumps(data))
    part.rename(path)


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("set", choices=["practice", "test"])
    ask.add_argument("out", type=Path)
    ask.add_argument("--first", type=int, help="practice only: this many trees, spread over the shapes")
    ask.add_argument("--jobs", type=int, default=3)
    args = ask.parse_args()
    try:
        trees = run.split(args.set)
        if args.set == "test":
            if args.first:
                raise ValueError("the test trees all play, or none")
            plan_tag.check()
        elif args.first:
            step = len(trees) / args.first
            trees = [trees[int(i * step)] for i in range(args.first)]
        for part in ("answers", "cuts"):
            (args.out / part).mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(args.jobs) as pool:
            try:
                for job in [pool.submit(one_tree, e, args.out) for e in trees]:
                    job.result()
            except BaseException:
                pool.shutdown(wait=False, cancel_futures=True)  # one that can't go on stops the rest too
                raise
        print(f"{len(trees)} trees done", flush=True)
    except (OSError, ValueError, KeyError, RuntimeError) as e:
        sys.exit(f"plain_ai.py: {e}")


if __name__ == "__main__":
    main()
