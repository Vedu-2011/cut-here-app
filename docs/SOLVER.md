# The solver: planning cuts ahead

Sun Dec 27, 2026. The tables are written by `python3 cli/solver_report.py` from the saved results in `docs/solver/`. Nobody typed those numbers. Only the words around them are typed.

**No test tree was grown, opened or scored for any of this.** Every tree here is a practice tree.

**The score comes from a separate light judge with the same growth model.** That says how good the plans are inside this model. It says nothing yet about real trees.

## The checks

<!-- checks: written by cli/solver_report.py -->
| Check | Bar | Result |  |
| --- | --- | --- | --- |
| Plan: 80 split practice trees, solver against the simple rule | at least 3 points more young wood in good light | +5.8 points | **PASS** |
| Plan: 80 split practice trees, solver against the simple rule | the whole 95% interval is above 0 | +4.8 to +6.8 | **PASS** |
| Plan: 80 split practice trees, solver against the simple rule | at least as many lit spots per tree | 343 against 323 | **PASS** |
| Job: 120 dense practice trees, solver against random cuts | the two intervals don't touch | 71.4 (69.7 to 73.3) against 61.9 (60.3 to 63.5) | **PASS** |
| Job: 120 dense practice trees, solver against greedy, looks at the tree as it stands | the two intervals don't touch | 71.4 (69.7 to 73.3) against 63.7 (62.2 to 65.3) | **PASS** |
| Job: 120 dense practice trees, solver against greedy, regrows a summer after every cut | the two intervals don't touch | 71.4 (69.7 to 73.3) against 67.5 (65.9 to 69.2) | **PASS** |
<!-- end checks -->

Both checks pass. The solver beats every rival on the practice trees, and the greedy that regrows a summer after every cut comes closest.

**Catch 1: the lead is gone after three summers.** The solver plans for next summer, and that is what the checks measure. Leave the same trees alone for three summers and the simple rule, and even random cuts, end up about a point ahead of it. Every method still beats not cutting. So never say that one plan keeps a tree bright for years. See "Three summers later".

**Catch 2: it depends on the 12 cuts.** The solver and the greedy ones get at most 12 cuts. Let that greedy make as many small cuts as it likes and it nearly catches up with the 12-cut solver. The intervals overlap then. See "The limit of 12 cuts".

Young wood in good light goes up partly because dark wood comes off. That is why every table also counts lit spots. Against the uncut tree the solver keeps about the same number of lit spots, or a few less, on a much smaller tree.

## What it does
You give it a tree and a budget: 23 to 25% of the live wood, and 12 cuts at most. Dead branches come off for free. It gives back a list of cuts that should let the most light reach the young wood next summer.

1. **It tries a cut in its head.** Rays go from every young twig to the sky. For each ray it remembers which branches are in the way. So it can tell for hundreds of cuts at once what each one would do.
2. **It plans several cuts together, and lets the tree answer.** After every few cuts it really grows the next summer, because a cut tree sends out new shoots and those make shade too. Then it picks the next cuts on that summer tree. It keeps two plans side by side and goes on from each in four ways.
3. **It changes its mind.** It takes its best plan, gives some of the cuts back, grows that tree, and plans those cuts again. It does that 90 times and keeps what is better.
4. **It explains.** For each cut it grows the plan with that cut and without it. The reason on the page is the difference between the two.

Every plan is tried on two summers with different luck. The numbers in the answer come from three other summers, so they aren't the lucky ones the plan was picked by. The judge uses five more that the solver never sees.

Same tree, same budget and same effort give the same plan every time, unless it is stopped early by a time limit. There is no clock and no `Math.random` in the search.

## 360 practice trees

<!-- practice: written by cli/solver_report.py -->
| Method | Young wood in good light, points (95% interval) | Same at 20% sun | Lit spots per tree | All spots | Wood taken off |
| --- | --- | --- | --- | --- | --- |
| No cuts | 63.2 (62.2 to 64.3) | 86.9 | 363 | 641 | 0.0% |
| Random cuts | 66.8 (66.1 to 67.5) | 88.0 | 316 | 505 | 24.5% |
| Simple rule (the harness's own) | 68.6 (67.9 to 69.3) | 89.4 | 330 | 511 | 24.5% |
| Gardener's list (dead, crossing, inward, upright) | 68.5 (67.7 to 69.2) | 89.2 | 329 | 512 | 24.5% |
| Greedy, looks at the tree as it stands | 67.9 (67.1 to 68.7) | 89.7 | 322 | 512 | 24.2% |
| Greedy, regrows a summer after every cut | 71.1 (70.2 to 72.0) | 90.8 | 336 | 514 | 23.7% |
| Solver, quick setting for phones | 73.4 (72.4 to 74.3) | 91.9 | 345 | 514 | 23.9% |
| **Solver** | 75.0 (74.1 to 75.9) | 92.7 | 351 | 509 | 24.1% |
<!-- end practice -->

<!-- duels: written by cli/solver_report.py -->
| Solver against | Gain in points (95% interval) | Win / tie / lose | Lit spots, gain per tree |
| --- | --- | --- | --- |
| No cuts | +11.7 (+11.4 to +12.1) | 360 / 0 / 0 | -12 (-15 to -10) |
| Random cuts | +8.2 (+7.7 to +8.7) | 357 / 2 / 1 | +35 (+33 to +37) |
| Simple rule (the harness's own) | +6.4 (+5.9 to +6.9) | 348 / 7 / 5 | +21 (+19 to +23) |
| Gardener's list (dead, crossing, inward, upright) | +6.5 (+6.0 to +7.0) | 354 / 4 / 2 | +21 (+20 to +23) |
| Greedy, looks at the tree as it stands | +7.1 (+6.7 to +7.5) | 347 / 7 / 6 | +28 (+26 to +31) |
| Greedy, regrows a summer after every cut | +3.9 (+3.7 to +4.2) | 343 / 14 / 3 | +15 (+13 to +17) |
<!-- end duels -->

A tie means less than half a point apart.

## Sparse, medium and dense trees
The 360 trees were sorted by how crowded they are (meters of young wood in the box around the tree) and split into three equal groups before anything was scored.

<!-- groups: written by cli/solver_report.py -->
| Method | Sparse, 120 trees | Medium, 120 trees | Dense, 120 trees |
| --- | --- | --- | --- |
| No cuts | 65.0 (63.1 to 66.8) | 66.2 (64.5 to 67.8) | 58.6 (57.0 to 60.2) |
| Random cuts | 69.9 (68.8 to 71.0) | 68.6 (67.5 to 69.6) | 61.9 (60.3 to 63.5) |
| Simple rule (the harness's own) | 71.9 (70.8 to 72.9) | 70.4 (69.4 to 71.4) | 63.6 (62.1 to 65.1) |
| Gardener's list (dead, crossing, inward, upright) | 71.6 (70.4 to 72.7) | 70.4 (69.4 to 71.4) | 63.5 (61.9 to 65.1) |
| Greedy, looks at the tree as it stands | 69.6 (68.2 to 71.0) | 70.4 (69.3 to 71.5) | 63.7 (62.2 to 65.3) |
| Greedy, regrows a summer after every cut | 72.0 (70.6 to 73.3) | 73.7 (72.4 to 75.0) | 67.5 (65.9 to 69.2) |
| Solver, quick setting for phones | 74.2 (72.8 to 75.5) | 76.2 (74.8 to 77.6) | 69.7 (68.0 to 71.5) |
| **Solver** | 75.9 (74.6 to 77.2) | 77.6 (76.2 to 79.0) | 71.4 (69.7 to 73.3) |
<!-- end groups -->

## Dense trees on their own

<!-- dense: written by cli/solver_report.py -->
| Method | Young wood in good light, points (95% interval) | Same at 20% sun | Lit spots per tree | All spots | Wood taken off |
| --- | --- | --- | --- | --- | --- |
| No cuts | 58.6 (57.0 to 60.2) | 82.7 | 284 | 578 | 0.0% |
| Random cuts | 61.9 (60.3 to 63.5) | 84.2 | 255 | 471 | 24.5% |
| Simple rule (the harness's own) | 63.6 (62.1 to 65.1) | 85.8 | 270 | 480 | 24.5% |
| Gardener's list (dead, crossing, inward, upright) | 63.5 (61.9 to 65.1) | 85.6 | 267 | 477 | 24.5% |
| Greedy, looks at the tree as it stands | 63.7 (62.2 to 65.3) | 86.4 | 263 | 473 | 24.2% |
| Greedy, regrows a summer after every cut | 67.5 (65.9 to 69.2) | 88.0 | 278 | 477 | 23.7% |
| Solver, quick setting for phones | 69.7 (68.0 to 71.5) | 89.4 | 285 | 476 | 23.9% |
| **Solver** | 71.4 (69.7 to 73.3) | 90.2 | 289 | 472 | 24.2% |

| Solver against | Gain in points (95% interval) | Win / tie / lose | Lit spots, gain per tree |
| --- | --- | --- | --- |
| No cuts | +12.9 (+12.3 to +13.5) | 120 / 0 / 0 | +6 (+3 to +9) |
| Random cuts | +9.6 (+8.8 to +10.4) | 120 / 0 / 0 | +35 (+32 to +38) |
| Simple rule (the harness's own) | +7.9 (+7.1 to +8.7) | 119 / 1 / 0 | +20 (+18 to +22) |
| Gardener's list (dead, crossing, inward, upright) | +8.0 (+7.1 to +8.8) | 119 / 0 / 1 | +22 (+20 to +25) |
| Greedy, looks at the tree as it stands | +7.8 (+7.1 to +8.4) | 116 / 3 / 1 | +27 (+24 to +30) |
| Greedy, regrows a summer after every cut | +3.9 (+3.4 to +4.4) | 112 / 7 / 1 | +11 (+9 to +13) |
<!-- end dense -->

81 of the 120 dense trees are neglected trees. So "dense" here is mostly "neglected".

## The 80 split practice trees
These are the practice trees the harness froze before there was a solver. The bar is in `bench/FROZEN.md`.

<!-- split: written by cli/solver_report.py -->
| Method | Young wood in good light, points (95% interval) | Same at 20% sun | Lit spots per tree | All spots | Wood taken off |
| --- | --- | --- | --- | --- | --- |
| No cuts | 63.8 (61.7 to 65.9) | 87.7 | 358 | 626 | 0.0% |
| Random cuts | 67.2 (65.7 to 68.7) | 88.7 | 310 | 493 | 24.5% |
| Simple rule (the harness's own) | 69.5 (68.0 to 71.0) | 90.3 | 323 | 497 | 24.5% |
| Gardener's list (dead, crossing, inward, upright) | 69.2 (67.6 to 70.7) | 89.9 | 322 | 500 | 24.5% |
| Greedy, looks at the tree as it stands | 68.3 (66.6 to 70.0) | 90.0 | 317 | 503 | 24.0% |
| Greedy, regrows a summer after every cut | 71.1 (69.3 to 72.8) | 91.0 | 328 | 502 | 23.6% |
| **Solver** | 75.3 (73.3 to 77.2) | 92.7 | 343 | 496 | 24.1% |

| Solver against | Gain in points (95% interval) | Win / tie / lose | Lit spots, gain per tree |
| --- | --- | --- | --- |
| No cuts | +11.5 (+10.8 to +12.1) | 80 / 0 / 0 | -15 (-20 to -10) |
| Random cuts | +8.1 (+7.1 to +9.1) | 77 / 3 / 0 | +32 (+28 to +37) |
| Simple rule (the harness's own) | +5.8 (+4.8 to +6.8) | 74 / 4 / 2 | +19 (+16 to +23) |
| Gardener's list (dead, crossing, inward, upright) | +6.1 (+5.1 to +7.1) | 77 / 1 / 2 | +21 (+17 to +24) |
| Greedy, looks at the tree as it stands | +6.9 (+6.1 to +7.8) | 79 / 0 / 1 | +25 (+20 to +31) |
| Greedy, regrows a summer after every cut | +4.2 (+3.6 to +4.8) | 78 / 2 / 0 | +15 (+12 to +18) |
<!-- end split -->

## Where it loses

<!-- losses: written by cli/solver_report.py -->
Here every loss counts, also one of less than half a point. On the 80 trees the simple rule beats the solver on **4**. On the 360 trees, on **7** (7 sparse, 0 medium, 0 dense).

| Tree | Solver minus rule, points | Lit spots, solver and rule |
| --- | --- | --- |
| one-trunk 1590669236 | -1.0 | 587 and 580 |
| leaning 1774523513 | -0.5 | 437 and 425 |
| one-trunk 1356055206 | -0.3 | 632 and 622 |
| neglected 1210666997 | -0.0 | 339 and 336 |
<!-- end losses -->

## Three summers later
The solver only plans for next summer. Here are the same 80 trees and the same cuts, scored after three summers with no more pruning. By then the trees have grown back, and the solver's lead over the simple rule has turned into a small loss. The solver was not changed after this was seen. It also isn't known yet if planning for three summers, or planning again every winter, would fix it.

<!-- later: written by cli/solver_report.py -->
| Method | Young wood in good light, points (95% interval) | Same at 20% sun | Lit spots per tree | All spots | Wood taken off |
| --- | --- | --- | --- | --- | --- |
| No cuts | 49.6 (47.2 to 52.0) | 77.3 | 639 | 1480 | 0.0% |
| Random cuts | 55.4 (52.9 to 57.8) | 81.9 | 602 | 1242 | 24.5% |
| Simple rule (the harness's own) | 55.7 (53.2 to 58.1) | 82.1 | 619 | 1276 | 24.5% |
| Greedy, regrows a summer after every cut | 54.2 (51.7 to 56.6) | 80.9 | 614 | 1309 | 23.6% |
| **Solver** | 54.6 (52.1 to 57.1) | 81.2 | 624 | 1321 | 24.1% |

| Solver against | Gain in points (95% interval) | Win / tie / lose | Lit spots, gain per tree |
| --- | --- | --- | --- |
| No cuts | +5.0 (+4.5 to +5.5) | 78 / 2 / 0 | -14 (-21 to -8) |
| Random cuts | -0.8 (-1.3 to -0.2) | 23 / 14 / 43 | +23 (+14 to +31) |
| Simple rule (the harness's own) | -1.1 (-1.5 to -0.6) | 15 / 17 / 48 | +5 (-1 to +11) |
| Greedy, regrows a summer after every cut | +0.4 (+0.0 to +0.9) | 36 / 22 / 22 | +11 (+4 to +17) |
<!-- end later -->

## The limit of 12 cuts
The wood budget is the same for every method. The number of cuts isn't set by the harness. It was set to 12 for the solver and the greedy ones, because the harness's simple rule needs 11 or fewer on 9 of 10 tuning trees, and because a person has to make every cut. The simple rule, random cuts and the gardener's list have no limit.

That choice matters, so here are the 120 dense trees with no limit too.

<!-- any: written by cli/solver_report.py -->
| Method | Cuts per dense tree, dead branches too | Most on one tree | Points | Lit spots |
| --- | --- | --- | --- | --- |
| Simple rule (the harness's own) | 8.8 | 19 | 63.6 (62.1 to 65.1) | 270 |
| Random cuts | 9.3 | 18 | 61.9 (60.3 to 63.5) | 255 |
| Greedy, regrows a summer after every cut | 10.5 | 22 | 67.5 (65.9 to 69.2) | 278 |
| **Solver** | 11.9 | 21 | 71.4 (69.7 to 73.3) | 289 |
| The same greedy, any number of cuts | 17.9 | 32 | 70.6 (69.0 to 72.4) | 292 |
| Solver, any number of cuts | 17.7 | 33 | 73.0 (71.3 to 74.8) | 297 |

Without a limit on the number of cuts, the solver against that greedy on the 120 dense trees: +2.3 (+1.9 to +2.8) points. The solver held to 12 cuts against that greedy with no limit: +0.8 (+0.3 to +1.3).
<!-- end any -->

So much of the gain over the best greedy is this: planning ahead gets with few cuts what the greedy needs many small ones for. With no limit for either, the solver is still ahead tree by tree, but by less.

## The rivals
All of them get the same trees, the same places to cut, the same wood and the same free dead branches.

- **Random cuts** and the **simple rule** are the harness's own (`bench/baselines.py`), unchanged.
- **Gardener's list:** a written rule list. Dead branches first, then crossing, inward and upright ones. If there is wood left to take off, the most shaded branch comes next.
- **Greedy, looks at the tree as it stands:** the best single cut for light, again and again. It never thinks about regrowth.
- **Greedy, regrows a summer after every cut:** the best cut for its wood, on next summer's tree. This is the strongest greedy that was found. Four were tried on the tuning trees and this one was kept.

## What it doesn't do
- **It plans for one summer, not for years.** After three summers its lead is gone.
- **It counts light and nothing else.** Not fruit, wounds, or whether the tree looks right.
- **A blind spot in the search.** When it has shortened a branch, its quick look at the next cut doesn't see the new shoots on that branch. The summers it really grows do have them. A reviewer found this after the settings were final and tried a fix on 44 tuning trees with the quick setting: the scores didn't move. So it stays as it is.
- **The reasons are about this plan.** "6 more spots" means with this cut next to without it, when all the other cuts are made.

## How it was tuned
Every choice was made on 60 other trees (`tune` in `docs/solver/trees.json`). The settings were final before the first of the trees above was scored. The 360 trees and the 80 trees were each scored once.

The solver never reads the judge's code, its seeds or its results.

## Speed
On a phone browser slowed down 4 times, with the quick setting and a limit of 5 seconds. The Mac was busy with other work, so a quiet one should be faster.

<!-- phone: written by cli/solver_report.py -->
| Tree | Pieces | First plan | Answer with reasons | Finished? | Points it expects, and without the limit | Longest frame, with the worker busy |
| --- | --- | --- | --- | --- | --- | --- |
| open-center, year 6 | 81 | 0.2 s | 0.6 s | yes | 84.1 and 84.1 | 78 ms |
| one-trunk, year 7 | 288 | 0.3 s | 2.0 s | yes | 83.7 and 83.7 | 108 ms |
| neglected, year 7 | 299 | 0.2 s | 1.9 s | yes | 79.0 and 79.0 | 138 ms |
| leaning, year 8 | 300 | 0.3 s | 2.3 s | yes | 76.6 and 76.6 | 109 ms |
| neglected, year 9 | 866 | 0.9 s | 4.3 s | wrapped up early | 56.5 and 56.6 | 124 ms |
| leaning, year 10 | 777 | 0.9 s | 3.4 s | wrapped up early | 66.5 and 68.3 | 148 ms |
<!-- end phone -->

The solver aims to be done at 85% of the time limit. Before that change, one run took 5.03 seconds on the last tree. A real phone that is very busy could still go over.

A browser can slow down a page but not a worker. So these times come from the worker's own loop on a slowed page. The last column is the real worker, not slowed. **Nobody has timed it on a real phone yet.**

## Use it on the page
```ts
import { askSolver } from "./solver/client.ts";

const asked = askSolver(tree, {
  effort: "quick",            // "full" on a laptop
  limitMs: 5000,              // leave it out and the same tree always gets the same answer
  onProgress: (p) => {},      // p.done: 0 to 1. p.best?.cuts: the best plan so far
});
const answer = await asked.answer;
asked.stop();                 // wrap up now: the answer comes soon, with the best plan so far
asked.cancel();               // forget it: `answer` fails with an error named "Cancelled"
```

`answer.cuts` goes straight into `cut(tree, answer.cuts)`. All types are in `src/solver/index.ts`.

| In the answer | What it is |
| --- | --- |
| `cuts[]` | `node` and `kind`, in the order to make them, dead branches first. `reason` is the plain text. `wood` is the share of live wood. `effect` holds the numbers the reason is made from |
| `removed` | Share of the live wood the plan takes off |
| `uncut`, `planned` | Next summer with no cuts and with the plan: `share` in good light, `lit` spots, all `spots` |
| `tries`, `finished` | How many plans it grew. `finished` is false when it was told to hurry or ran out of time |

Two errors to catch: `Cancelled`, and "There is no way to cut this tree inside the budget." The second one comes up on very small trees, and when the cuts already made leave no way to end between 23 and 25%.

Cuts already made this winter count. Pass in a tree with 10% off and it plans the rest. Pass in one with 23% off and it only takes dead branches.

Show `share` and `lit` side by side. The share can go up while the tree keeps fewer lit spots.

## Run it again
```
node cli/practice-trees.ts                                   the list of trees
node cli/solve.ts split OUT solver greedy gardener           cuts files, one per tree
python3 bench/run.py --set practice --out docs/solver/split.jsonl --methods none random rule solver=OUT/solver
python3 cli/practice_judge.py practice docs/solver/practice.jsonl none random rule solver=OUT/solver
node cli/solver-phone.ts docs/solver/phone.json
python3 cli/solver_report.py                                 fills the tables on this page
```
