# The solver: planning cuts ahead

Sun Dec 27, 2026. The tables are written by `python3 cli/solver_report.py` from the saved results in `docs/solver/`. Nobody typed them. The words around them are mine.

**No test tree was grown, opened or scored for any of this.** Every tree here is a practice tree.

**The score comes from a separate light judge with the same growth model.** That says how good the plans are inside this model. It says nothing yet about real trees.

## The checks

<!-- checks: written by cli/solver_report.py -->

<!-- end checks -->

SUMMARY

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

<!-- end practice -->

<!-- duels: written by cli/solver_report.py -->

<!-- end duels -->

A tie means less than half a point apart.

## Sparse, medium and dense trees
The 360 trees were sorted by how crowded they are (meters of young wood in the box around the tree) and split into three equal groups before anything was scored.

<!-- groups: written by cli/solver_report.py -->

<!-- end groups -->

## Dense trees on their own

<!-- dense: written by cli/solver_report.py -->

<!-- end dense -->

81 of the 120 dense trees are neglected trees. So "dense" here is mostly "neglected".

## The 80 split practice trees
These are the practice trees the harness froze before there was a solver. The bar is in `bench/FROZEN.md`.

<!-- split: written by cli/solver_report.py -->

<!-- end split -->

## Where it loses

<!-- losses: written by cli/solver_report.py -->

<!-- end losses -->

## Three summers later
The solver only plans for next summer. Here are the same 80 trees and the same cuts, scored after three summers with no more pruning.

<!-- later: written by cli/solver_report.py -->

<!-- end later -->

## The limit of 12 cuts
The wood budget is the same for every method. The number of cuts isn't set by the harness. I set it to 12 for the solver and the greedy ones, because the harness's simple rule needs 11 or fewer on 9 of 10 tuning trees, and because a person has to make every cut. The simple rule, random cuts and the gardener's list have no limit.

That choice matters, so here are the 120 dense trees with no limit too.

<!-- any: written by cli/solver_report.py -->

<!-- end any -->

ANYWORDS

## The rivals
All of them get the same trees, the same places to cut, the same wood and the same free dead branches.

- **Random cuts** and the **simple rule** are the harness's own (`bench/baselines.py`), unchanged.
- **Gardener's list:** a written rule list. Dead branches first, then crossing, inward and upright ones. If there is wood left to take off, the most shaded branch comes next.
- **Greedy, looks at the tree as it stands:** the best single cut for light, again and again. It never thinks about regrowth.
- **Greedy, regrows a summer after every cut:** the best cut for its wood, on next summer's tree. This is the strongest greedy I could make. I tried four on the tuning trees and kept this one.

## What it doesn't do
- **It plans for one summer, not for years.** The table above shows what is left after three.
- **It counts light and nothing else.** Not fruit, wounds, or whether the tree looks right.
- **A blind spot in the search.** When it has shortened a branch, its quick look at the next cut doesn't see the new shoots on that branch. The summers it really grows do have them. A reviewer found this after the settings were final and tried a fix on 44 tuning trees with the quick setting: the scores didn't move. So it stays as it is.
- **The reasons are about this plan.** "6 more spots" means with this cut next to without it, when all the other cuts are made.

## How it was tuned
Every choice was made on 60 other trees (`tune` in `docs/solver/trees.json`). The settings were final before the first of the trees above was scored. The 360 trees and the 80 trees were each scored once.

The solver never reads the judge's code, its seeds or its results.

## Speed
On a phone browser slowed down 4 times, with the quick setting and a limit of 5 seconds. The Mac was busy with other work, so a quiet one is faster.

<!-- phone: written by cli/solver_report.py -->

<!-- end phone -->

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
