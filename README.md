# Cut Here

A fruit tree you can practice pruning on, in your browser: cut a branch, see the next summer, and find out if you let the light in.

| Tap a branch | One summer later | A good answer |
|---|---|---|
| <img src="docs/readme/1-tap-a-branch.jpg" width="250" alt="Phone screen: a bare winter tree with one branch in red, a dashed line marked Shorten and a solid line marked Remove"> | <img src="docs/readme/2-one-summer-later.jpg" width="250" alt="Phone screen: the same tree in summer without that branch. 51% of its young wood is in good light, against 50% with no cuts. Purple parts are too shady for fruit"> | <img src="docs/readme/3-a-good-answer.jpg" width="250" alt="Phone screen: the same winter tree with 19 numbered cuts that take off 24% of it"> |

All three are the same tree, and show the top of the phone screen. The answer has 19 cuts because dead branches come off for free. At most 12 may be on living branches.

It is a teaching model of one kind of tree. It is not advice for a real tree.

The first cut on a real fruit tree can't be undone, and you wait a year to see if it was right. A Utah State University horticulturist [put it this way](https://extension.usu.edu/news_sections/gardening/pruning_pointers): **"There is probably no gardening task that generates as much fear in home gardeners as fruit tree pruning."** About [14 million US households](https://ampleharvest.org/wp-content/uploads/2021/07/2014_0402_NGA-Garden-to-Table.pdf) grew fruit trees in 2013.

I wanted a tree where you can cut, see next summer, and take it back.

## Try it

**Live:** https://final--cut-here-previews.netlify.app

**On your own computer.** You need [Node](https://nodejs.org) 22.18 or newer.

```
git clone https://github.com/Vedu-2011/cut-here-app.git
cd cut-here-app
npm ci
npm run dev
```

Then open http://localhost:3410. No account, no key, no server.

Press **Try it yourself** to skip the short example.

## What you do in it

1. **Tap a branch.** Take off the whole branch, or shorten it.
2. **Press "See next summer."** The tree grows new shoots, leaves and fruit. Parts that sit too deep in the shade turn purple. Undo takes you back one step at a time, until the branch is there again.
3. **See if it helped.** Light view makes the wood in good sun glow. You get two numbers: how much of the young wood is in good light, and how many lit spots are left. You need both: cutting off shady wood can raise the first without lighting one more twig.
4. **Press "Show me a good answer."** Your phone or laptop searches for a plan and puts numbered cuts on the tree. Tap a number to see why that cut is there.
5. **Press "Make it like my tree."** Pick its age, shape and crowding, and practice on one like it. It is not a scan of your tree.
6. **Do the ten-tree practice.** It is at `/test`. Everybody gets the same ten, it saves your place, and at the end you get a short code with your result.

## The result

**On 240 trees it had never seen, the app's plan left 74.7% of young wood in good light; the simple pruning rule left 68.4%.** A plain AI given the same branch lists left 68.9%.

Young wood is 1 to 3 years old, where the fruit forms in this tree. Good light is at least 30% of full sun, which [Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html) says a tree needs for large, well-colored fruit. The simple rule takes off upright branches, then crossing ones, then the most shaded.

| Who picked the cuts | Good light, next summer | Good light, third summer | Lit spots, next summer | Cuts |
|---|---|---|---|---|
| Nobody, no cuts | 62.9% | 49.3% | 364 | 0 |
| The simple rule | 68.4% | 54.6% | 331 | 8.3 |
| A plain AI, Claude Opus 5.6 | 68.9% | 53.9% | 330 | 6.6 |
| **The app's full plan** | **74.7%** | 54.0% | 351 | 11.5 |

Averages over the 240 trees; cuts include dead branches. The plan and what would count as passing were saved before any of those trees was grown, and the test ran once. The app's plan beat the simple rule on 235 of the 240. When 14 of the growth settings were each moved up and down by a quarter, with the same cuts, the smallest lead in those 28 runs was 4.4 points.

The scoring used separate light code but the same growth model, and a computer grew every tree. So this is a test inside the app's own model, not in an orchard.

The other four rows, and what they show, are under [All eight rows](#all-eight-rows).

## What a real person changed

Jeff Johnson did all ten practice trees on a phone, with only a link and no instructions. Two things Jeff wrote back:

> "at 4 trees in, I touch something and was thrown all the way out and had to start over."

> "Full tree was too small. While zoomed in lost the context of what you were doing."

Four things changed because of that:

- It saves your place, so you can close it and carry on.
- Branches are easier to tap. A tap picks the nearest one, and "Next branch" fixes a wrong pick.
- The tree is bigger, and when you zoom in a small whole tree stays in the corner.
- The goal stays on the tree screen.

Jeff is the only outside person so far. On Monday Dec 28, Jeff did all ten trees again on the new version. Good light averaged 57.6%, and it beat leaving the tree alone on 3 of the 10.

> "I still didn't do well. But the app is fascinating. I can see it being valuable in training arborist."

Jeff also caught something wrong: "Shorten" often cut in the middle of a branch, not just above a side branch or bud, where a real pruner would.

> "Does your app take some other authority into consideration in assigning the shorten location?"

That is fixed for the cuts you make. More growers were asked that day and none had answered when this was written. The bar set before the build was three of five people cutting a branch unaided, and that is not measured yet.

## How it works

**A tree that grows.** The tree is not a drawing. Buds compete for light, branches get thicker, shaded twigs die, and a shortened branch wakes the buds behind the cut. The growing starts from a [2009 computer graphics paper](https://www.algorithmicbotany.org/papers/selforg.sig2009.small.pdf). Only the paper was used, not anyone's code.

**Checked against pruning guides.** 7 rules about how fruit trees grow came from university guides (most from [UMass](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth)) and were checked on 200 pairs of trees. 6 match, and 4 of those are not written into the code: they come out by themselves.

**A search that plans ahead.** The solver plans up to 12 cuts, plus any dead branches. After every few cuts it grows the next summer, looks at the new shade and plans again. It runs on your own device. There is no AI inside the app.

**What's new here.** [EduAPPLE](https://gemma.feri.um.si/eduapple/), a Windows and Linux download, already lets you cut a virtual apple tree and watch it grow, and a [2020 paper built on it](https://cs.purdue.edu/homes/bbenes/papers/Strnad20ESA.pdf) had a computer search for good cuts on eight tree models. What Cut Here adds: it opens in a phone browser with nothing to install, and it shows one result on 240 unseen trees beside a simple rule and a plain AI.

## AI use

AI use, stated plainly: Claude, Anthropic's AI, wrote, tested and reviewed this app, including the detailed build plans, the tests, the test plan and this page. My part: I chose the project and planned it out, made the decisions the AI brought to me (for example what could be made public and what money could be spent), and approved the look. Recording the video in my own voice is my part too.

Claude Opus 5.6 was also one of the rivals in the test, as the plain AI. Its answers are saved with the results.

## What it can't do

- **The lead doesn't last.** After three summers with no more pruning, the app's trees end a little behind the simple rule and even random cuts: 54.0% in good light against 54.6% and 54.7%. And trees with no cuts keep the most lit spots, so part of the rise in good light is shady wood that is gone.
- **The tree is not a perfect copy.** It misses one of the 7 pruning rules: branches near the trunk should grow more, and here they don't. Of 12 whole-tree facts that were checked, like height, 5 were outside published ranges. It may also have too many leaves for its size. So it's for practice, not advice for a real tree.
- **The good answer can cut in the wrong spot.** A real pruner shortens a branch back to a side branch or, on a one-year-old twig, to a bud ([Penn State](https://extension.psu.edu/making-the-cut-it-matters-when-pruning-trees)). Your own Shorten does that now, but on older wood it leaves a stub of about 6 cm above the side branch, and it doesn't check that the side branch is big enough. The good answer was tested before this was found, so it is unchanged, and the app marks those cuts. In the test on 240 trees, 908 of its 1,859 shortening cuts were just above a side branch or bud.
- **It isn't known yet if practice makes people better.** And don't expect your first cut to help: of 83 single cuts tried on five trees, only 9 helped.
- **It leaves a lot out.** There is no weather, disease, water or soil, and only one kind of tree. Many growth numbers are guesses. The amount of leaf is the weakest spot, and it was not one of the 14 settings that were moved. For that and the other guesses, only simple ways to prune were checked, and two of those settings change their order: [`docs/CALIBRATION.md`](docs/CALIBRATION.md). [`docs/MODEL.md`](docs/MODEL.md) has the full list.

## What's next

More people on the ten trees, to see if they get better. Then people who prune for a living, to say where the tree is wrong.

## All eight rows

| Who picked the cuts | Good light, next summer | Good light, third summer | Lit spots, next summer | Cuts |
|---|---|---|---|---|
| Nobody, no cuts | 62.9% | 49.3% | 364 | 0 |
| Random cuts | 66.7% | 54.7% | 318 | 9.0 |
| The simple rule | 68.4% | 54.6% | 331 | 8.3 |
| A plain AI, Claude Opus 5.6 | 68.9% | 53.9% | 330 | 6.6 |
| Best single cut each time, up to 12 | 70.8% | 53.4% | 338 | 10.1 |
| Best single cut each time, no limit | 74.2% | 53.6% | 353 | 18.1 |
| The app's quick plan for phones | 72.8% | 53.5% | 346 | 11.1 |
| **The app's full plan** | **74.7%** | 54.0% | 351 | 11.5 |

- Every row with cuts took off about a quarter of the wood. The simple rule did only a little better than random cuts.
- **It doesn't last.** After three summers with no more cuts, the app's trees were a little behind the simple rule and random cuts.
- **A simpler search gets close.** The best single cut each time, with no limit, reached 74.2%, but it used 18.1 cuts per tree, not 11.5.
- **Phones get a weaker plan.** The phone search had time to finish here. On a phone it is set to stop after five seconds, and nobody has timed it on a real phone yet.
- **Cutting doesn't add lit spots.** Trees nobody cut have the most. Part of the rise in good light is shady wood that is gone.
- **The tools weren't equal.** The app's solver can shorten a branch. The plain AI could only take whole ones off, and the simple rule shortens one only when nothing else fits. Some of the solver's lead may come from that.
- All four pass marks held: ahead by at least 3 points, a lead that stays above zero across its whole margin of error, at least as many lit spots as the rule, and still ahead in the worst of the changed settings.

Margins of error, types of tree and the trees where the app lost are in [`docs/RESULT.md`](docs/RESULT.md).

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

The first two print dates: the first scores, then the plan, an hour earlier. The third prints nothing, because the judge never changed. The last one works the result out again from the raw files, without growing or scoring a tree. It should print four lines that start with PASS. This repo is a cleaned copy of the private working repo. Dates and messages are the same, but the commit ids changed: [`docs/COMMIT-IDS.md`](docs/COMMIT-IDS.md) says what was taken out and lists old and new ids.

This rests on git dates and my word. Nobody outside watched the run.

## Run the tests

```
npm test
npm run bench:test
npm run build && npm run build:feedback
npx playwright install chromium && npm run e2e
```

The second line needs Python 3 and nothing else. The last one opens the app in a hidden browser, once as a phone and once as a computer. About half of those tests say "skipped", because each one belongs to one of the two screens.

Please don't use the 240 test trees to tune anything. The 80 practice trees are for that.

## What it uses

TypeScript, three.js, Vite and Web Workers for the app, Python for the light judge, Vitest and Playwright for tests.

## Sources and licence

Every growth rule has its source in [`SOURCES.md`](SOURCES.md). The 30% line comes from [Virginia Tech 422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html).

The code is under the [MIT licence](LICENSE). Parts made by other people:

| What | Where | Licence |
|---|---|---|
| Bricolage Grotesque font, by the Bricolage Grotesque Project Authors | `public/fonts/`, cut down to the letters the site uses | SIL Open Font License 1.1, [licence file](public/fonts/LICENSE-bricolage-grotesque.txt) |
| Familjen Grotesk and Figtree fonts, from an earlier look, not used now | `public/fonts/` | SIL Open Font License 1.1, licence files in the same folder |
| three.js | npm | MIT |
