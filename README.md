# Cut Here

A fruit tree you can practice pruning on, in your browser: cut a branch, see the next summer, and find out if you let the light in.

| Tap a branch | One summer later | A good answer |
|---|---|---|
| <img src="docs/readme/1-tap-a-branch.jpg" width="250" alt="Phone screen: a bare winter tree with one branch in red, a dashed line marked Shorten and a solid line marked Remove"> | <img src="docs/readme/2-one-summer-later.jpg" width="250" alt="Phone screen: the same tree in summer without that branch. 51% of its young wood is in good light, against 50% with no cuts. Purple parts are too shady for fruit"> | <img src="docs/readme/3-a-good-answer.jpg" width="250" alt="Phone screen: the same winter tree with 19 numbered cuts that take off 24% of it"> |

All three are the same tree, and show the top of the phone screen. The answer has 19 cuts because dead branches come off for free. At most 12 may be on living branches.

It is a teaching model of one kind of tree. It is not advice for a real tree.

## Try it

**Live:** [LIVE LINK]

**On your own computer.** You need [Node](https://nodejs.org) 22.18 or newer.

```
git clone https://github.com/Vedu-2011/cut-here-app.git
cd cut-here-app
npm ci
npm run dev
```

Then open http://localhost:3410. No account, no key, no server.

1. Watch the short example, or press **Try it yourself** to skip it. Then tap a branch.
2. Press **Remove whole branch**, then **See next summer**.
3. Press **Show me a good answer** to see what the search would cut.

## The result

**On 240 trees it had never seen, the app's plan left 74.7% of young wood in good light; the simple pruning rule left 68.4%.** The test ran once. Good light means at least 30% of full sun. Both took off about a quarter of the wood.

| One summer later | Young wood in good light |
|---|---|
| No cuts | 62.9% |
| Random cuts | 66.7% |
| Simple pruning rule | 68.4% |
| Plain AI (Claude Opus 5.6) | 68.9% |
| **The app's plan** | **74.7%** |

What that doesn't show:

- **It doesn't last.** After three summers with no more cuts, the app's trees were a little behind: 54.0%, against 54.6% for the rule and 54.7% for random cuts.
- **A simpler search gets close.** Taking the best single cut again and again, with no limit on cuts, reached 74.2%. It used 18.1 cuts per tree, not 11.5.
- **Phones get a weaker plan.** With time to finish, the phone search reached 72.8%. It is set to stop after five seconds, and nobody has timed it on a real phone yet.
- **Cutting doesn't add lit spots.** Trees nobody cut had 364 pieces of young wood in good light. The app's trees had 351, and the rule's had 331.

A separate light judge scored every plan, with the same growth model the app uses. So this is a test inside the app's own model. It says nothing yet about real trees. The full tables, with every rival and the trees where the app lost, are in [`docs/RESULT.md`](docs/RESULT.md).

## Where to look

| What | Where |
|---|---|
| The tree that grows, and the app's own light | [`src/engine/`](src/engine), explained in [`docs/MODEL.md`](docs/MODEL.md) |
| The search for a good answer | [`src/solver/`](src/solver), explained in [`docs/SOLVER.md`](docs/SOLVER.md) |
| The test rules, written before the search existed | [`bench/FROZEN.md`](bench/FROZEN.md) |
| The plan for the one test run | [`bench/RUN-PLAN.md`](bench/RUN-PLAN.md) |
| The judge: its own light code, and the statistics | [`bench/score.py`](bench/score.py), [`bench/stats.py`](bench/stats.py) |
| Every raw result, every cut and every AI answer | [`bench/results/frozen/`](bench/results/frozen) |
| The test numbers on this page | [`bench/FINAL.json`](bench/FINAL.json) |
| The tree against published pruning rules | [`docs/CALIBRATION.md`](docs/CALIBRATION.md), [`tests/rules.test.ts`](tests/rules.test.ts) |

### How the test was kept honest

The git tags mark each step. All times are Sunday, December 27, 2026, Pacific.

| Tag | Time | What was fixed by then |
|---|---|---|
| `harness-v1` | 7:40 AM | The 240 test trees, the judge and the pass marks. There was no search yet |
| `calibrated-v1` | 12:09 PM | How the tree grows. Not changed since |
| `solver-v1` | 3:50 PM | The search |
| `frozen-plan` | 6:53 PM | The whole plan for the test run. No test tree had been grown |
| `frozen-result` | 9:36 PM | The result. The first scores were committed at 7:54 PM, one hour after the plan |

You can check it:

```
git log --format='%ad %s' --reverse -- bench/results/frozen/main.jsonl
git log -1 --format='%ad %s' frozen-plan
git diff harness-v1 -- bench/split.json bench/make_split.py bench/score.py bench/stats.py
python3 bench/final_report.py bench/results/frozen bench/FINAL.json docs/RESULT.md --check
```

The first two print dates: the first scores, then the plan, an hour earlier. The third prints nothing, because the judge never changed. The last one works the result out again from the raw files, without growing or scoring a tree. It should print four lines that start with PASS. This rests on git dates and my word. Nobody outside watched the run.

## Run the tests

```
npm test
npm run bench:test
npm run build && npm run build:feedback
npx playwright install chromium && npm run e2e
```

The second line needs Python 3 and nothing else. The last one opens the app in a hidden browser, once as a phone and once as a computer. About half of those tests say "skipped", because each one belongs to one of the two screens.

Please don't use the 240 test trees to tune anything. The 80 practice trees are for that.

## What one real tester changed

The app has a page for testers at `/test`, with ten trees in a row. Jeff Johnson did all ten on a phone. Because of that:

- The app saves your place, so you can close it and carry on later.
- Branches are easier to tap, and two buttons fix a wrong pick.
- The tree is bigger, and the zoom keeps its place.
- The goal is on the tree screen.

As of Monday Dec 28: one person outside my home has tried it. Jeff Johnson finished all ten practice trees on a phone and cut a branch without being told how. Fifteen more fruit tree and gardening groups and growers were asked that morning; none had answered when this was written. Three of five people cutting a branch unaided was the bar set before the build, so that check is not measured yet. It is also not known if practice here makes anyone better at pruning.

## Where the tree is wrong

- The tree was checked against 7 pruning rules from university guides. 6 match, 2 of them only because the code does it directly. The miss: branches near the trunk should grow harder than branches far out, and in this tree they don't.
- 12 facts about the whole tree, like its height, were held against published ranges. 5 were outside.
- There is no weather, disease, water or soil, and only one kind of tree.
- Many growth numbers are guesses. The 14 main ones were moved up and down by a quarter, one at a time, with the cuts kept the same. The app stayed ahead of the rule each time, by 4.4 points at least. That was not done for the amount of leaf, the weakest spot, or for the other guesses, like how far a leaf reaches. For those, only simple ways to prune were checked, and two of those settings change their order: [`docs/CALIBRATION.md`](docs/CALIBRATION.md).

[`docs/MODEL.md`](docs/MODEL.md) has the full list.

## Who did this before

- [EduAPPLE](https://gemma.feri.um.si/eduapple/) is a free download that teaches apple pruning.
- [Strnad and others, 2020](https://cs.purdue.edu/homes/bbenes/papers/Strnad20ESA.pdf) search for good cuts on a virtual tree.
- The way the tree grows comes from [Palubicki and others, 2009](https://www.algorithmicbotany.org/papers/selforg.sig2009.small.pdf). Only the paper was used, not anyone's code.

I wanted one that opens from a link on a phone and shows how it did on trees it had never seen.

## Tools

AI use, stated plainly: Claude, Anthropic's AI, planned, wrote, tested and reviewed this app, including the tests, the test plan and this page. My part: I chose to enter, made the decisions the AI brought to me (for example what could be made public and what money could be spent), and approved the look. Recording the video in my own voice is my part too.

There is no AI in the app. All the growing and searching happens on your own device. Claude Opus 5.6 was also one of the rivals in the test, as the plain AI. Its answers are saved with the results.

TypeScript, three.js, Vite and Web Workers for the app. Python for the judge. Vitest and Playwright for the tests.

## Sources and licence

Every growth rule has its source in [`SOURCES.md`](SOURCES.md). The 30% line comes from [Virginia Tech 422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html).

The code is under the [MIT licence](LICENSE). Parts made by other people:

| What | Where | Licence |
|---|---|---|
| Bricolage Grotesque font, by the Bricolage Grotesque Project Authors | `public/fonts/`, cut down to the letters the site uses | SIL Open Font License 1.1, [licence file](public/fonts/LICENSE-bricolage-grotesque.txt) |
| Familjen Grotesk and Figtree fonts, from an earlier look, not used now | `public/fonts/` | SIL Open Font License 1.1, licence files in the same folder |
| three.js | npm | MIT |
