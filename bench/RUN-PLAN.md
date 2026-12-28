# The plan for the one test run

Written Sun Dec 27 2026, before any of the 240 test trees was grown. The bars and the rules are in `FROZEN.md`. Where the two differ, `FROZEN.md` wins.

**STATUS: DRAFT. The tag `frozen-plan` isn't set and nothing has run.** The plain AI has not given one answer yet, because the login for `claude -p` on this computer ran out. See "The plain AI" below.

**This runs once. No setting changes after any test result is seen.**

## The trees
The 240 test trees of `bench/split.json`, 60 each of open center, one trunk, neglected and leaning. SHA-256 `cab190076188bcf53c5afb0776300a1870f9b138f0c44784a98ea364742b03df`, the same as in `FROZEN.md`.

## The solver
- Commit `32fa22f`, tag `solver-v1`. `git diff solver-v1 -- src` prints nothing.
- Effort `full`: 2 summers, 16 rays, 12 stages, 2 wide, 4 ways, 90 rounds, drop 0.6, blur 0.1, floor 0.01.
- At most 12 cuts. Dead branches come off as well, for free.
- 23 to 25% of the live wood.
- No time limit. This is the plan a laptop gets.

## Everyone else
| Name | What it does |
|---|---|
| `none` | No cuts. Takes off nothing |
| `random` | Random cuts, from `baselines.py` |
| `rule` | The simple rule, from `baselines.py`: upright, then crossing, then most shaded |
| `plain-ai` | Claude, with the rule's own branch table and the same wood budget |
| `greedy` | The best greedy on the practice trees: the best single cut each time, by light for its wood, after a summer regrown for every cut. At most 12 cuts |
| `greedy-any` | The same greedy with up to 200 cuts, so in practice no limit |
| `quick` | The solver's phone setting, without the phone's 5 second limit. Shown because phones get that setting. No bar rests on it |

All of them take off 23 to 25% of the live wood, except `none`.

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
- `bench/plain_ai.py`: `claude -p`, model `claude-opus-5-6`, effort `high`, no tools, no project files, no memory, from an empty folder. On the Claude Code plan, never with an API key.
- A bad answer gets one more try, with the reason. Bad twice is a miss. The harness's budget filler then finishes the AI's own list, so the tree still counts, and the misses are reported.
- Every answer is saved with the question that got it.
- It plays on all 240 trees or not at all. `run.py` wants cuts for every tree from every method, and `FROZEN.md` says a missing AI can't be added later. So a shorter list isn't possible without changing the harness.
- **Still open:** it has only been tried with a pretend `claude`. Before the tag it has to answer for 10 practice trees. If it can't, somebody has to decide in writing, here, to leave it out for good.

## The commands, in order
```
git tag frozen-plan && git push origin frozen-plan
F=bench/results/frozen
JOBS=4 node cli/solve.ts test $F/cuts solver quick greedy greedy-any
python3 bench/plain_ai.py test $F/ai
M="none random rule plain-ai=$F/ai/cuts greedy=$F/cuts/greedy greedy-any=$F/cuts/greedy-any quick=$F/cuts/quick solver=$F/cuts/solver"
python3 bench/run.py --set test --out $F/main.jsonl --jobs 4 --methods $M
python3 bench/run.py --set test --out $F/shaken.jsonl --jobs 4 --shake --methods rule solver=$F/cuts/solver
python3 bench/later.py test $F/main.jsonl $F/later.jsonl $M --jobs 4
(cd $F && find . -type f ! -name SHA256SUMS | sort | xargs shasum -a 256 > SHA256SUMS)
python3 bench/final_report.py $F bench/FINAL.json docs/RESULT.md
```
- In zsh, write `${=M}` for `$M`.
- `run.py` first tries all cuts without scoring. Then it writes `bench/results/TEST-RUN.json` and only goes on with the same code and cuts. Commit that file at once.
- If anything stops, the same command goes on from the saved trees. A finished tree is never scored again.
- `later.py` is the look after three summers with no more pruning: same cuts, same light judge, same seeds, three summers instead of one. It refuses to start before the main run is whole. No bar rests on it.
- If a test tree has to be grown again because of a bug, the result page says which one and why.
