# The plan for the one test run

Written Sun Dec 27 2026, before any of the 240 test trees was grown. The bars and the rules are in `FROZEN.md`. Where the two differ, `FROZEN.md` wins.

**STATUS: FINAL, Sun Dec 27, 7 PM PT.** The plain AI works now and plays on all 240 trees. No test tree has been grown yet.

**Rehearsal, Sun Dec 27, on the 80 practice trees:** every step below ran to the end, with a pretend `claude` that always answers badly in the plain AI's place. All 400 one-summer rows and all 400 three-summer rows that could be compared with the saved practice results came out exactly the same.

**This runs once. No setting changes after any test result is seen.**

## The trees
The 240 test trees of `bench/split.json`, 60 each of open center, one trunk, neglected and leaning. SHA-256 `cab190076188bcf53c5afb0776300a1870f9b138f0c44784a98ea364742b03df`, the same as in `FROZEN.md`.

## The solver
- Commit `32fa22f`, tag `solver-v1`. `git diff solver-v1 -- src` prints nothing.
- Effort `full`: 2 summers, 16 rays, 12 stages, 2 wide, 4 ways, 90 rounds, drop 0.6, blur 0.1, floor 0.01.
- At most 12 cuts on living branches. Dead branches come off on top of that, for free, for every method.
- 23 to 25% of the live wood.
- No time limit. This is the plan a laptop gets.

## Everyone else
| Name | What it does |
|---|---|
| `none` | No cuts. Takes off nothing |
| `random` | Random cuts, from `baselines.py` |
| `rule` | The simple rule, from `baselines.py`: upright, then crossing, then most shaded |
| `plain-ai` | Claude, with the rule's own branch table and the same wood budget |
| `greedy` | The best greedy on the practice trees: the best single cut each time, by light for its wood, on two summers regrown after every cut. At most 12 cuts on living branches |
| `greedy-any` | The same greedy with up to 200 cuts, so in practice no limit |
| `quick` | The solver's phone setting, without the phone's 5 second limit. Shown because phones get that setting. No bar rests on it |

All of them take off 23 to 25% of the live wood, except `none`.

**Not everyone has the same tools.** The solver and the greedy ones may also shorten a branch, and on the 80 practice trees 628 of the solver's 909 cuts do (rehearsal, dead branches counted). The plain AI and random cuts can only take whole branches off. So can the rule. The rule and random shorten one branch only when nothing else fits the wood budget. Some of the solver's lead can come from that, and the result page has to say so.

If a method finds no plan inside the budget for a tree, it gets the simple rule's cuts there (`no_plan.py`), and the result page names the tree. This happened on none of the practice trees.

## The number
The share of 1 to 3 year old wood that gets at least 30% of full sun next summer. Each tree is regrown 5 times with seeds the solver never saw, and the 5 are averaged. The same share at 20% of full sun always stands next to it. So do the number of lit spots, the uncut tree, and the wood taken off.

## The bars, copied from FROZEN.md
To say "the solver beats the simple rule", all four must hold.
1. At least 3 points more on the main number.
2. The whole 95% interval of that gain is above 0. Pairs of trees, drawn again 10,000 times.
3. At least as many lit spots per tree as the simple rule, on average.
4. The gain stays above 0 in the worst shaken setting: each growth number 25% up or down, one at a time, for the regrowth only, first judge seed.

If one fails, the claim is dropped and the result is published anyway, with every tree the solver lost.

## The plain AI
- `cli/plain_ai.py`: `claude -p`, model `claude-opus-5-6`, effort `high`, no tools, no project files, no memory, from an empty folder. On the Claude Code plan, never with an API key.
- A bad answer gets one more try, with the reason. Bad twice is a miss. The harness then goes down the AI's list and after that the simple rule's, so an answer nobody can read ends up as the rule's own cuts. The tree still counts. The page gives the number of misses, and the AI's score on its good answers alone.
- Every answer is saved with the question that got it.
- It plays on all 240 trees or not at all. `run.py` wants cuts for every tree from every method, and `FROZEN.md` says a missing AI can't be added later. So a shorter list isn't possible without changing the harness.
- Tried on 10 practice trees, Sun Dec 27: 10 good answers, all on the first try, 10 to 16 seconds each. Those cuts were not scored, and the question didn't change after them.
- It signs in with the plan's own sign-in, `CLAUDE_CODE_OAUTH_TOKEN`, from the shell. The script passes it on to `claude` and saves it nowhere.

## The commands, in order
```
git tag frozen-plan && git push origin frozen-plan
F=bench/results/frozen
JOBS=4 node cli/solve.ts test $F/cuts solver quick greedy greedy-any
python3 bench/no_plan.py test $F/cuts solver quick greedy greedy-any
python3 cli/plain_ai.py test $F/ai --jobs 5
M="none random rule plain-ai=$F/ai/cuts greedy=$F/cuts/greedy greedy-any=$F/cuts/greedy-any quick=$F/cuts/quick solver=$F/cuts/solver"
python3 bench/plan_tag.py && python3 bench/run.py --set test --out $F/main.jsonl --jobs 4 --methods $M
python3 bench/plan_tag.py && python3 bench/run.py --set test --out $F/shaken.jsonl --jobs 4 --shake --methods rule solver=$F/cuts/solver
python3 bench/later.py test $F/main.jsonl $F/later.jsonl $M --jobs 4
(cd $F && find . -type f ! -name SHA256SUMS ! -name .DS_Store | sort | xargs shasum -a 256 > SHA256SUMS)
python3 bench/plan_tag.py && python3 bench/final_report.py $F bench/FINAL.json docs/RESULT.md
```
- `plan_tag.py` stops everything if a script, the solver, the harness or this plan changed since the tag. So the status line at the top is updated before the tag, not after. Notes on bugs go in `FROZEN.md`, which it doesn't watch.
- The solver's cuts and the plain AI's answers don't depend on each other, so those two may run at the same time.
- If the plain AI is left out: skip its line, take `plain-ai=$F/ai/cuts` out of `$M`, and add `--no-plain-ai` to the first `run.py` line. If it had started on the test trees, move its folder to `bench/results/ai-unfinished/` first and say so on the result page.
- In zsh, write `${=M}` for `$M`.
- `run.py` first tries all cuts without scoring. Then it writes `bench/results/TEST-RUN.json` and only goes on with the same code and cuts. Commit that file at once.
- If anything stops, the same command goes on from the saved trees. A finished tree is never scored again.
- `later.py` is the look after three summers with no more pruning: same cuts, same light judge, same seeds, three summers instead of one. It refuses to start before the main run is whole, and it takes one output file, once. No bar rests on it. `FROZEN.md` only names the normal and the shaken run, so this third look at the test trees is an addition. It is written down here before any test tree was grown, and it can't change the result.
- If a test tree has to be grown again because of a bug, the result page says which one and why.
