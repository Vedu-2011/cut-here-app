"""The only door to the engine: its three commands, run as a program. Nothing else in bench/ may start one."""
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).parent.parent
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


def fingerprint():
    """A hash of the engine's files, so results made with different growth can't be mixed. Only hashed, never read into the score."""
    files = [ROOT / "cli/engine.ts", ROOT / "src/contract.ts", ROOT / "src/check.ts", *sorted((ROOT / "src/engine").rglob("*.ts"))]
    return hashlib.sha256(b"".join(hashlib.sha256(f.read_bytes()).digest() for f in files)).hexdigest()


def growth_is_frozen():
    done = subprocess.run(["git", "rev-parse", "-q", "--verify", "refs/tags/calibrated-v1"], cwd=ROOT, capture_output=True)
    return done.returncode == 0
