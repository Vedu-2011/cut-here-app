"""The only door to the engine: its three commands, run as a program. Nothing else in bench/ may start one."""
import hashlib
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAMP = ("engine", "seed", "shape", "year", "nextId")


def run(*args, tree=None, **files):
    """`tree` goes in on stdin, `files` (cuts, params) as temporary files. Returns the tree the engine printed."""
    with tempfile.TemporaryDirectory(prefix="cuthere-") as d:
        for name, data in files.items():
            path = Path(d) / f"{name}.json"
            path.write_text(json.dumps(data))
            args += (f"--{name}", str(path))
        done = subprocess.run(
            ["node", "cli/engine.ts", *args, *(["--tree", "-"] if tree else [])],
            cwd=ROOT, capture_output=True, text=True, timeout=600,
            input=json.dumps({"format": "cut-here/tree", "version": 1, "tree": tree}) if tree else None,
        )
    if done.returncode:
        raise RuntimeError(f"engine {args[0]}: {done.stderr.strip()}")
    return json.loads(done.stdout)["tree"]


def grow(seed, shape, years):
    return run("grow", "--seed", str(seed), "--shape", shape, "--years", str(years))


def cuts_file(tree, cuts):
    return {"format": "cut-here/cuts", "version": 1, "for": {k: tree[k] for k in STAMP}, "cuts": cuts}


def cut(tree, file):
    """Takes a whole cuts file, so the engine can check it was made for this tree."""
    return run("cut", tree=tree, cuts=file)


def regrow(tree, seed, years=1, params=None):
    more = {"params": params} if params else {}
    return run("regrow", "--seed", str(seed), "--years", str(years), tree=tree, **more)


def files():
    """The command line and everything it imports, step by step. So work on the page or the solver changes nothing here."""
    found, todo = [], [ROOT / "cli/engine.ts"]
    while todo:
        file = todo.pop()
        if file not in found:
            found.append(file)
            text = file.read_text()
            if re.search(r"createRequire|new URL\(|import\s*\(\s*[^\s\"']", text):
                raise ValueError(f"{file.name} loads code in a way that can't be followed. Use a plain import")
            names = re.findall(r"""(?:from|import)\s*\(?\s*["'](\.[^"']+)["']""", text)
            todo += [(file.parent / name).resolve() for name in names]
    return sorted(found)


def fingerprint():
    """A hash of the engine's files, so results made with different growth can't be mixed. Only hashed, never read into the score."""
    return hashlib.sha256(b"".join(hashlib.sha256(f.read_bytes()).digest() for f in files())).hexdigest()


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True)


def changed_since_calibration():
    """Files of the engine, and the leaf size, that aren't what they were at the tag calibrated-v1. No tag = an error."""
    if git("rev-parse", "-q", "--verify", "refs/tags/calibrated-v1").returncode:
        raise ValueError("the tag calibrated-v1 doesn't exist, so growth isn't frozen. No test run yet")
    names = [f.relative_to(ROOT).as_posix() for f in [*files(), ROOT / "bench/leafsize.json"]]
    return [n for n in names if git("show", f"calibrated-v1:{n}").stdout != (ROOT / n).read_bytes()]


def shared_folder():
    """Git's own folder. Every worktree of this repo on this computer has the same one."""
    return (ROOT / git("rev-parse", "--git-common-dir").stdout.decode().strip()).resolve()
