# Frozen before the solver existed

Written Sun Dec 27 2026, at the tag `harness-v1`. At that point the engine was a stub that draws fake sticks, there was no solver, and no tree had been scored.

## The trees
`bench/split.json`, SHA-256 `cab190076188bcf53c5afb0776300a1870f9b138f0c44784a98ea364742b03df`

- 80 practice trees and 240 test trees: 20 and 60 each of open center, one trunk, neglected and leaning. Ages 6 to 10 years, the same number of each.
- Every seed is a hash of a fixed text (`make_split.py`), so nobody picked them.
- Seeds from 3,000,000,000 up are the judge's regrowths. Nothing else may use them. The page and the solver use seeds below 1,000,000,000.

## The number
**The share of 1 to 3 year old wood that gets at least 30% of full sun next summer.**

- Next summer = make the cuts, then grow one year. Do that five times with five seeds the solver never saw, and take the average. That is one tree's number. Then average over the trees.
- 30% comes from Virginia Tech. The same share at 20% (Penn State, for peach) is always reported next to it.
- Full sun = what a small level sensor gets under an open, evenly bright sky. The light rules are at the top of `score.py`.
- The number of lit spots is always shown too, for the uncut tree as well. Cutting shaded wood can raise the share without lighting one more twig.
- This is a separate light judge, but the same growth model. It is not an independent test, and it says nothing yet about real trees.

## Equal wood
Every method takes off 23 to 25% of the live branch length, trunk included. Dead wood is free. Outside that, `run.py` stops with an error. "No cuts" takes off nothing.

## Who plays
No cuts · random cuts · a simple rule (upright, then crossing, then most shaded) · a plain AI · the solver. The first three are in `baselines.py`. The plain AI gets the same branch table as the rule.

## To say "the solver beats the simple rule", all four must hold
1. At least 3 points more on the main number.
2. The whole 95% interval of that gain is above 0. Trees are compared in pairs and drawn again 10,000 times (`stats.py`).
3. At least as many lit spots per tree as the simple rule, on average.
4. The gain stays above 0 in the worst of the shaken settings: each growth number moved 25% up or down, one at a time, for the regrowth only (`run.py --shake`, first judge seed).

If one fails, the claim is dropped and the result is published anyway, with every tree where the solver lost.

**Solver check, practice trees, Sun Dec 27, 9 PM PT:** bars 1 to 3. If they fail, work on the solver stops.

**Kill rule, Mon Dec 28, 9 PM PT.** All four, or we don't submit:
1. Cut, grow and compare work from start to finish at 375 px, in a passing Playwright run.
2. At least 5 of the 7 pruning rules match, and at least 3 of those are not built in.
3. The 240 test trees have run once and every result is saved, win or lose.
4. At least 3 of 5 people cut a branch without being told how.

## The test set runs once
- `run.py --set test` won't start before the tag `calibrated-v1` exists, or if the growth code or the leaf size changed since.
- Every method has to be named, the solver and the plain AI included (`--no-plain-ai` leaves the AI out for good). Then all the cuts are tried on all the trees without scoring. Cuts outside 23 to 25% are listed and can still be fixed, because no score has been seen.
- After that it writes down a hash of the code, the growth engine, the leaf size and every cuts file. If the run is interrupted, the same command goes on. With anything changed, it refuses. The note sits in git's own folder, where every worktree sees it, and in `bench/results/`, to commit.
- The shaken run comes after it, with the same code and the same cuts.
- `stats.py` only takes whole runs, so nobody can stop at a lucky moment.
- `score.py` refuses a test tree anywhere else, and refuses stub wood always.
- These locks stop accidents. They can't stop someone who edits the code, so the git history is the real record.

## What may still change
| Until | What | How |
|---|---|---|
| `calibrated-v1` | Leaf size (`leafsize.json`), set on uncut practice trees only | Job 020 |
| `calibrated-v1` | Growth: `cli/engine.ts` and everything it imports, `src/contract.ts` and `src/check.ts` too, comments included | Never after. So the solver gets its own command, `cli/solve.ts`, and its own types |
| `calibrated-v1` | The simple rule and random cuts, only to make them stronger. One thing to try: they don't cut off a dead tip at the end of a living branch, and the solver may | On practice trees. Say what changed and why, here |
| Never | The split, the scorer, the statistics, the bars above | A real bug is fixed in the open: written down here, with the numbers before and after |

`git diff harness-v1 -- bench/split.json bench/make_split.py bench/score.py bench/stats.py` must print nothing.

## Choices the plan didn't make
- An evenly bright sky seen by a level sensor, 256 rays. Twice the rays moved the score less than 1 point on each of 6 made-up trees, with small and with big leaves.
- Leaves are soft round puffs, not solid balls, so a twig inside its neighbor's leaves is dim and not black.
- When a thick limb swallows the middle of a twig, light is taken on the limb's bark right there. If not, that twig would read 0 whatever anyone cut.
- A branch never counts as crossing the limb it grows from, because the two always touch where they join.
- Ages 6 to 10 years. If trees that age come out the wrong size, the growth numbers change, not the split.
- Bars 1 to 3 were written in the plan for the practice check. Here they also hold for the test.
- The shaken runs use one regrowth per tree instead of five, to keep them short.
