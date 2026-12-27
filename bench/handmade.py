"""Small trees made by hand, for the tests. No engine involved."""
import math

import numpy as np

BARE = {"leafAreaPerMeter": 0.0, "leafReach": 0.08}
LEAFY = {"leafAreaPerMeter": 0.1, "leafReach": 0.08}


def piece(id, parent, position, axis="main", made=1, radius=0.001, alive=True):
    return {"id": id, "parent": parent, "position": list(position), "axis": axis, "yearMade": made,
            "radius": radius, "alive": alive, "bud": "active" if alive else "dead"}


def tree(nodes, year=10, walls=(), seed=1):
    """Fills in directions, so the engine's own checker takes these files too."""
    at = {n["id"]: n["position"] for n in nodes}
    for n in nodes:
        d = [0, 1, 0] if n["parent"] is None else np.subtract(n["position"], at[n["parent"]])
        n["direction"] = [float(x) for x in np.divide(d, np.linalg.norm(d))]
    params = dict(alpha=2, **{"lambda": 0.5}, internodeLength=0.1, voxelSize=0.1, shadeStrength=0.2, shadeFalloff=2,
                  shadeDepth=0.8, branchAngle=0.8, lightPull=0.6, upPull=0.2, twigRadius=0.003, pipePower=2.5,
                  shedBelow=0.1, rootShare=0.1)
    return {"engine": "hand-made", "seed": seed, "shape": "open-center", "year": year, "params": params,
            "walls": list(walls), "rootEnergy": 0, "nextId": max(at) + 1, "pastCuts": [], "nodes": nodes}


def twig(*blockers, walls=(), base=0.0):
    """One young upright twig, 2 cm long, whose middle is at (0, 1, 0). Blockers are more nodes, ids from 3 up."""
    return tree([piece(0, None, (0, 0, 0)), piece(1, 0, (0, 0.99, 0), radius=0.001 + base),
                 piece(2, 1, (0, 1.01, 0), made=10), *blockers], walls=walls)


def bushy(seed, pieces, step=0.1, year=8):
    """A made-up bush: shoots that wander and fork. Not a model of anything, just a crowd of twigs to test with."""
    rng = np.random.default_rng(seed)
    nodes = [piece(0, None, (0, 0, 0)), piece(1, 0, (0, 0.6, 0), radius=0.04)]
    tips = [(1, np.array([0, 1.0, 0]))]
    while len(nodes) < pieces:
        k = int(rng.integers(len(tips)))
        parent, way = tips.pop(k)
        made = min(year, nodes[parent]["yearMade"] + int(rng.random() < 0.25))
        for axis in ("main", "side") if rng.random() < 0.35 or len(tips) < 3 else ("main",):
            turn = rng.normal(size=3) * (0.2 if axis == "main" else 1.0)
            d = way + turn
            d[1] = abs(d[1])
            d /= np.linalg.norm(d)
            at = np.array(nodes[parent]["position"]) + step * d
            nodes.append(piece(len(nodes), parent, [float(x) for x in at], axis, made, 0.02 / math.sqrt(made)))
            tips.append((len(nodes) - 1, d))
    return tree(nodes, year=year, seed=seed)
