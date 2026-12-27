"""Runs every test in bench/, a few at a time: python3 bench/run_tests.py"""
import io
import sys
import time
import unittest
from multiprocessing import Pool
from pathlib import Path

HERE = str(Path(__file__).parent)
AT_ONCE = 3  # the Mac mini is shared


def flat(suite):
    for t in suite:
        if isinstance(t, unittest.TestSuite):
            yield from flat(t)
        else:
            yield t


def run(name):
    out, began = io.StringIO(), time.time()
    result = unittest.TextTestRunner(stream=out).run(unittest.defaultTestLoader.loadTestsFromName(name))
    return name, result.wasSuccessful() and result.testsRun == 1, time.time() - began, out.getvalue()


if __name__ == "__main__":
    names = [t.id() for t in flat(unittest.defaultTestLoader.discover(HERE))]
    if not names:
        sys.exit("no tests found")
    names.sort(key=lambda n: not any(slow in n for slow in ("Rays", "EveryPractice", "slow_way")))  # the slow ones first
    began, bad = time.time(), 0
    with Pool(AT_ONCE) as pool:
        for name, ok, took, out in pool.imap_unordered(run, names):
            if not ok:
                bad += 1
                print(out)
            elif took > 5:
                print(f"{took:5.1f} s  {name}")
    print(f"{len(names)} tests, {bad} failed, {time.time() - began:.0f} s")
    sys.exit(bad > 0)
