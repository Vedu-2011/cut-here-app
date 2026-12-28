"""Stops unless the plan, the code and the settings are what they were at the tag frozen-plan.

    python3 bench/plan_tag.py && ...
"""
import sys

import engine

WATCHED = (":(glob)bench/*.py", ":(glob)bench/*.json", ":(glob)bench/*.md", "cli", "src", ":(exclude)bench/FINAL.json")


def check():
    if engine.git("rev-parse", "-q", "--verify", "refs/tags/frozen-plan").returncode:
        raise ValueError("no test tree is grown before the tag frozen-plan")
    if changed := engine.git("diff", "--name-only", "refs/tags/frozen-plan", "--", *WATCHED).stdout.decode().split():
        raise ValueError(f"changed since the tag frozen-plan: {', '.join(changed)}")


if __name__ == "__main__":
    try:
        check()
    except ValueError as e:
        sys.exit(f"plan_tag.py: {e}")
