# How the numbers were set

Sun Dec 27, 2026. The tables are written by `node cli/calibrate.ts write` from the saved results in `docs/calibration/`. Nobody typed them. That command does not write the words around them.

**No test tree was grown, opened or scored for any of this.** The leaf number was set on the 80 practice trees. Everything else ran on seeds that are in neither list.

**This says how well the tree matches the sources. It is not a check against real trees.** Nobody has measured a real tree next to this one.

## In short
- The leaf number is now **0.27 m² of leaf on each meter of young wood**. Before, it was a stand-in of 0.1. It is set so 29% of an uncut tree's leaves sit in the dark, like in the source.
- Six of seven published pruning rules match. One doesn't.
- Twelve whole-tree checks have a published range. Seven fall inside, five outside. All of them are in the table below.
- A sensible thinning cut now clearly moves the light. A bad heading cut hardly does.
- The order of four fixed plans mostly holds when the numbers are moved. It flips in three places, listed below.

## The leaf number

<!-- leaf: written by cli/calibrate.ts -->
| Leaf area on a meter of young wood | Bright (over 60%) | Middle (30 to 60%) | Dark (under 30%) |
| --- | --- | --- | --- |
| **Published: large apple tree, share of its leaf area (Vermont)** | 33% | 38% | **29%** |
| 0.05 m² | 90% | 10% | 0% |
| 0.10 m² | 56% | 43% | 0% |
| 0.15 m² | 33% | 63% | 4% |
| 0.20 m² | 15% | 71% | 14% |
| 0.25 m² | 10% | 65% | 25% |
| 0.30 m² | 7% | 56% | 37% |
| 0.35 m² | 7% | 46% | 47% |
| 0.40 m² | 6% | 37% | 57% |
| 0.45 m² | 6% | 28% | 66% |

The dark share is 29% at **0.266 m²**, so the number used is **0.27 m²** per meter. 80 uncut practice trees, 256 rays.
<!-- end leaf -->

**The rule:** use the leaf amount that puts 29% of an uncut tree's leaves under 30% of full sun. The main number of this project counts exactly that line, so it is the zone that has to be right.

- University of Vermont, [Light interception by apple tree canopies](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), page 5, for a large tree: "100-60% FS 33%at total leaf area", "59-30%FS 38% of total leaf area", "29-0% FS 29% of total leaf area". FS is full sun.
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html), figure 1, says nearly the same about the whole tree: "about one third of the tree volume receives inadequate light (0-29% full sun)".

**No single leaf number fits all three zones.** At 0.27 the dark share is right, the bright share is much too low and the middle is much too high. Fitting the bright share instead would give about 0.15 m² and almost no dark wood.

**This is the weakest spot: Vermont's smaller trees are lighter inside.** Page 6 gives the shaded share by tree size: 24% at 5 m, 12% at 4 m, 1.6% at 2.5 m. Our trees are about 3 m tall. By that table the leaf number would be lower, somewhere between 0.15 and 0.2 m², and cuts would matter less. Page 5 was used because the plan asks for these three light zones, and page 5 gives the share of leaves in each. The sensitivity table shows what 0.2 and 0.13 do, and the last table shows the single cuts at 0.15.

**Why one number and not one per kind of shoot.** Spurs and long shoots carry different leaves, and leaves come in over the season. The plan and the frozen judge take one number, so the tree has one. The only per-shoot figures found were in search results for papers that couldn't be opened, so they weren't used. What could be checked:
- Our wood of 2 and 3 years carries about half the leaves. The published share for spurs is 30 to 60%. Moving ours to 30% and to 60% is in the sensitivity table.
- The leaves are a full summer's. In an orchard about 20% are out at bloom, 90% in June and all in July ([JASHS 105(3):376](https://doi.org/10.21273/jashs.105.3.376), abstract only).

**How leaves dim the light.** Half the leaf area counts as in the way, which is what leaves facing every way do. An apple model uses the same 0.5 for a whole canopy ([Penzel 2020](https://doi.org/10.31545/intagr/12754), page 413: "The canopy's light extinction coefficient (k) [...] assumed to be 0.5"). Measured whole-canopy values run from 0.25 to 0.95 with a mean of 0.68 ([Poblete-Echeverría 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4367337/), section 3.1). Only leaf amount times this number matters, so moving the leaf amount to 0.13, 0.35 and 0.5 m² covers that range.

## The whole tree

<!-- tree: written by cli/calibrate.ts -->
| What | Ours: mean (lowest to highest) | Published | Our mean is | Why, or what to know |
| --- | --- | --- | --- | --- |
| Leaf area of the tree, m² | 6.8 (1.2 to 19.8) | 2.5 to 57.1: 2.5 to 7.6 in [Penzel 2020](https://doi.org/10.31545/intagr/12754), table 2; 3.0 to 57.1 in [Middleton 2002](https://era.dpi.qld.gov.au/id/eprint/8115/1/page43.pdf), table 5 | inside | 47 of our 200 trees are below it, all 6 or 7 years old. |
| Leaf area over the ground it covers | 2.7 (1.4 to 4.8) | 0.5 to 3.8 ([Middleton 2002](https://era.dpi.qld.gov.au/id/eprint/8115/1/page43.pdf), tables 3 to 5) | inside | Not the same ground: theirs is the tree's whole plot, gaps included. Ours is only under the tree. Over a plot ours would be lower. |
| Leaves on wood 2 and 3 years old | 49% (42% to 54%) | 30 to 60% on spurs ([Atay 2022](http://doi.org/10.16882/HortiS.1067242), p. 1, quoting Van den Ende 2018) | inside | We have no spurs. Older young wood stands in for them. Nobody set this one. |
| New shoot, mean length | 20 cm (16 cm to 26 cm) | 15 to 21 cm ([Stephan 2007](https://pmc.ncbi.nlm.nih.gov/articles/PMC3244342/), long shoots) | inside |  |
| Height at 8 years | 3.0 m (1.9 m to 3.6 m) | 4.5 to 4.6 m ([Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html), table 1, 8-year-old Delicious) | **outside** | Ours are small trees, more like the 3.0 m ones in Middleton 2002. The growth numbers were set before this check, and were left as they were. |
| Width at 8 years | 1.7 m (1.3 m to 2.2 m) | 4.4 to 4.9 m ([Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html), table 1) | **outside** | Same reason. Ours is the width of a circle with the same ground. |
| Leaves in bright light (over 60%) | 8% (5% to 14%) | 33% ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 5) | **outside** | One leaf number can't fit all three zones. Our trees have a thinner bright rim. |
| Leaves in middle light | 61% (35% to 83%) | 38% ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 5) | **outside** | The other side of the same miss. |
| Leaves in the dark (under 30%) | 31% (9% to 60%) | 29% ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 5); about a third of the tree ([Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html), figure 1) | inside | Set on 80 other trees to be 29%, so this row only shows that it carries over. Vermont's p. 6 gives less shade in small trees: 24% at 5 m, 12% at 4 m, 1.6% at 2.5 m. Next to those ours is too dark. |
| Light 2 feet (0.6 m) in from the edge, a third of the way up | 55% (21% to 83%) | 78 to 99% ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 13 to 19) | **outside** | Ours gets dark faster at the rim. Our trees are smaller and hold their leaves closer together. 181 trees are that wide. |
| Light 4 feet (1.2 m) in, same height | 50% (19% to 72%) | 20% in an unpruned standard tree, 48% on M26, 92 to 98% in a slender spindle ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 13 to 19) | inside | Only 57 trees are that wide. |
| Light beside the trunk, half way up | 62% (23% to 97%) | No number was found for a tree this small | nothing to compare | Vermont has 3 to 90% at 6 feet in, by tree. Ours aren't 6 feet deep. |
| Light at the lowest fifth of the leaves | 32% (20% to 44%) | 3 to 78% through the lower part of an unpruned standard tree ([Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), p. 19) | inside | A very wide range, so an easy one. |

200 uncut trees, seeds 10000 to 10199, 6 to 10 years old, 50 of each shape. None of them was used to set the leaf number.

The dense ones only, the 50 neglected trees: leaf area over ground 3.7, 42% of the leaves in the dark, 54% of full sun beside the trunk, 27% at the lowest fifth.
<!-- end tree -->

## The seven pruning rules

200 pairs of trees, seeds 20000 to 20199. In rules 1 and 2, three trees had no shoot long enough to cut. "Written into the code" means a line in the code does it directly, so a match there only shows the code works. Four of the six matches are not written in.

<!-- rules: written by cli/calibrate.ts -->
| Rule | Source | What our trees do | Trees where it holds | Match | Written into the code? |
| --- | --- | --- | --- | --- | --- |
| 1. A heading cut makes the 3 to 4 buds below it grow hard | [UMass, training](https://www.umass.edu/agriculture-food-environment/fruit/fact-sheets/fr-h-2-2020-apple-tree-training-pruning) | 3.7 strong shoots (15 cm or more) below the cut, 0.0 without it. The weaker buds under those open too, 5.9 in all | 197 of 197 | yes | yes |
| 2. A thinning cut wakes less than a heading cut | [Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html) | 0 cm of new wood starts by a thinning cut, 0 cm in the same spot without it. 128 cm below a heading cut, 7 cm without it | 197 of 197 | yes | no |
| 3. Steeper wood grows more | [UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth) | They go together at 0.63 with height held equal (1 is always, 0 is not at all). 0.71 without that | 200 of 200 | yes | yes |
| 4. Higher wood grows more | [UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth) | They go together at 0.33 with steepness held equal (1 is always, 0 is not at all). 0.51 without that | 190 of 200 | yes | no |
| 5. Thicker branches grow more | [UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth) | They go together at 0.43 with the number of tips held equal (1 is always, 0 is not at all). 0.76 without that | 199 of 200 | yes | no |
| 6. Branches closer to the trunk grow more | [UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth) | They go together at −0.29 with steepness held equal (1 is always, 0 is not at all). −0.20 without that. So it is the other way round | 7 of 200 | **no** | no |
| 7. Harder pruning gives a smaller tree | [UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth) | With a quarter off, 83% of the uncut tree's wood after 3 summers | 200 of 200 | yes | no |
<!-- end rules -->

- **Rule 1.** Strong means 15 cm or more. That mark was chosen for this check, from the shortest long-shoot mean in [Stephan 2007](https://pmc.ncbi.nlm.nih.gov/articles/PMC3244342/).
- **Rule 2** compares cuts on young wood only, so both sit among fresh buds. No line in the code is about thinning cuts, but the rule that keeps old buds asleep helps this match.
- **Rules 3, 4 and 6** line up every live tip in a tree by how steep, high or close to the trunk it is, and look at how much it grew that summer. Rule 5 lines up the side branches by thickness, and looks at all the new wood on each.
- **Rule 7** takes off 23 to 25% at random.
- **Rule 6 misses.** Likely because tips far from the trunk get more light here. It was left that way instead of being forced.

## If the numbers were different

Four fixed plans on 200 trees, one summer later. "Simple rule" thins dead, rubbing, inward and upright branches, then the darkest ones, and stops before a quarter is off. "Random" thins branches in a mixed-up order to about the same amount. "Head everything" cuts every new shoot in half. The number is the share of young wood with at least 30% of full sun.

<!-- sensitivity: written by cli/calibrate.ts -->
| What was moved | No cuts | Random | Simple rule | Head everything | Simple rule against random, points | Order |
| --- | --- | --- | --- | --- | --- | --- |
| as set | 63.2% | 67.2% | 68.4% | 52.5% | +1.2 (+0.7 to +1.8) | same |
| leaf area per meter: 0.09 | 99.5% | 99.7% | 99.8% | 99.0% | +0.1 (−0.0 to +0.1) | same |
| leaf area per meter: 0.13 (canopy k 0.25) | 96.4% | 97.8% | 98.0% | 92.5% | +0.2 (+0.0 to +0.4) | same |
| leaf area per meter: 0.2 | 81.5% | 84.3% | 85.2% | 68.4% | +0.9 (+0.3 to +1.5) | same |
| leaf area per meter: 0.35 (canopy k 0.68) | 46.1% | 51.7% | 53.5% | 41.7% | +1.8 (+1.3 to +2.4) | same |
| leaf area per meter: 0.5 (canopy k 0.95) | 20.5% | 23.3% | 25.3% | 24.8% | +2.0 (+1.5 to +2.5) | **changes:** simple rule, head everything, random, no cuts |
| older wood carries 30% of the leaves | 66.0% | 68.6% | 69.5% | 51.6% | +0.9 (+0.3 to +1.6) | same |
| older wood carries 60% of the leaves | 61.9% | 66.0% | 67.7% | 53.9% | +1.6 (+1.1 to +2.1) | same |
| leaves reach 4 cm | 87.7% | 87.1% | 87.5% | 79.0% | +0.4 (+0.0 to +0.8) | **changes:** no cuts, simple rule, random, head everything |
| leaves reach 14 cm | 70.4% | 77.9% | 79.7% | 57.9% | +1.8 (+1.1 to +2.6) | same |
| light mark 20% | 86.9% | 88.9% | 89.5% | 74.5% | +0.6 (+0.1 to +1.1) | same |
| upright pull 0.56 (Tromp 1968, 1966 with fruit) | 61.1% | 65.6% | 66.8% | 52.4% | +1.1 (+0.6 to +1.6) | same |
| upright pull 1.67 (Tromp 1968, 1966 without fruit) | 66.5% | 69.6% | 71.2% | 52.8% | +1.6 (+0.9 to +2.2) | same |
| wounds close 9 mm a year | 63.2% | 67.2% | 68.4% | 52.5% | +1.2 (+0.7 to +1.8) | same |
| water sprouts from 30% off | 63.2% | 67.2% | 68.4% | 52.5% | +1.2 (+0.7 to +1.8) | same |
| water sprouts from 20% off | 63.2% | 67.5% | 68.8% | 52.5% | +1.3 (+0.7 to +1.9) | same |
| a heading cut gives about 3 strong shoots, not 4 (lessPerPiece 0.7) | 66.0% | 70.6% | 71.9% | 53.4% | +1.3 (+0.7 to +1.9) | same |
| guess tipHold: 0.3 | 55.0% | 60.5% | 61.4% | 52.5% | +1.0 (+0.2 to +1.7) | same |
| guess tipHold: 1 | 70.6% | 78.8% | 79.1% | 52.5% | +0.3 (−0.7 to +1.4) | same |
| guess sleeping: 0.01 | 63.1% | 66.9% | 67.8% | 52.6% | +0.9 (−0.1 to +1.9) | same |
| guess sleeping: 0.04 | 63.9% | 68.2% | 68.9% | 52.5% | +0.7 (−0.2 to +1.6) | same |
| guess sproutChance: 0.025 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| guess sproutChance: 0.1 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| guess sproutPull: 1.25 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| guess sproutPull: 5 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| guess woundLoss: 0.005 | 63.3% | 66.3% | 67.3% | 52.5% | +1.0 (+0.1 to +1.9) | same |
| guess woundLoss: 0.02 | 63.3% | 69.1% | 69.9% | 52.5% | +0.9 (−0.2 to +1.9) | same |
| guess rubLoss: 0.15 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.1 to +1.7) | same |
| guess rubLoss: 0.6 | 63.4% | 67.5% | 68.2% | 52.6% | +0.7 (−0.2 to +1.6) | same |
| guess deadFalls: 0.2 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| guess deadFalls: 0.8 | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| as set, the 80 trees of the guess rows | 63.3% | 67.4% | 68.2% | 52.5% | +0.8 (−0.2 to +1.7) | same |
| as set, after 3 summers | 49.6% | 54.7% | 55.0% | 50.5% | +0.3 (−0.1 to +0.8) | **changes:** simple rule, random, head everything, no cuts |

Order as set, best first: simple rule, random, no cuts, head everything. It changes in 3 of the other 32 rows. Lit pieces per tree as set: no cuts 361, random 314, simple rule 325, head everything 271. Wood taken off: no cuts 0%, random 24%, simple rule 24%, head everything 15%. The most in one tree is 25%. 200 trees, and the first 80 of them for the guesses. In brackets: 95% range of the mean.
<!-- end sensitivity -->

What this says, plainly:
- **The order flips inside the published range.** With the leaf number at 0.5 m² (the top of the measured range), heading everything moves from last to second.
- **It flips inside the guess for how far leaves reach.** At 4 cm, not cutting at all comes first, by less than a point.
- **It flips with time.** After three summers heading everything is no longer last, and all four are within about 6 points.
- **The simple rule is only a little better than random cuts**, and after three summers the gap could be zero. So picking the right branches by this rule buys little. Taking wood off does most of it.
- **More share, fewer lit twigs.** Every plan leaves fewer lit pieces than no cuts.
- **Some rows test nothing.** None of these plans takes off more than a quarter, so the rows about water sprouts can't move, except the one at 20%. Closing wounds and falling dead wood don't show in one summer.

## What one cut does

The page's kind of tree: neglected, 9 years old. The first 5 are the page's own seeds (48, 31, 49, 57, 3), then 45 more. Each number is the mean of 5 summers with different luck.

<!-- cuts: written by cli/calibrate.ts -->
| Cut | Wood taken off | Lit share that winter, points | Mean light next summer, points | **Lit share next summer, points** | Trees where it went up | Lit pieces next summer |
| --- | --- | --- | --- | --- | --- | --- |
| One good thinning cut, the 5 trees on the page | 19% | +7.8 | +1.8 | +6.1 | 5 of 5 | −27 |
| the same, all 50 trees | 18% | +5.6 | +1.3 | +4.0 | 50 of 50 | −36 |
| One bad heading cut, the 5 trees on the page | 4% | +1.2 | +0.2 | +0.7 | 5 of 5 | −6 |
| the same, all 50 trees | 4% | +1.4 | +0.2 | +0.4 | 38 of 50 | −9 |
| One tiny thinning cut, the 5 trees on the page | 1% | +0.5 | −0.0 | −0.0 | 2 of 5 | 0 |
| the same, all 50 trees | 1% | +0.6 | +0.0 | +0.0 | 22 of 50 | 0 |

Everything is against the same tree with no cut. With no cut, the lit share goes from 50% to 44% on the page's 5 trees, and from 49% to 43% on all 50.

The same with fewer leaves, 0.15 m² on a meter, which fits Vermont's shade for small trees, all 50 trees: no cut 82% lit next summer, good thinning cut +3.4 points, bad heading cut +0.2.
<!-- end cuts -->

- **Good thinning cut:** the biggest rubbing, inward or upright branch that is less than a quarter of the tree.
- **Bad heading cut:** the thickest side branch, cut off halfway, which leaves a stub.
- **Tiny thinning cut:** the darkest marked branch, however small.
- The good cut takes off four to five times as much wood as the bad one. So part of the gap is the amount, not only the kind of cut.
- The share goes up partly because there is less wood left. The lit pieces go down.

## Read from a source

| Number | Where | Value | Source | Range tried |
| --- | --- | --- | --- | --- |
| Leaf area per meter | `LEAF` | 0.27 m² | Vermont, page 5: 29% of leaves in the dark | 0.09 to 0.5 |
| Leaves in the way | `LEAF_FACING` | 0.5 | Penzel 2020, page 413 | 0.25 to 0.95, through the leaf amount |
| Upright growth (`upright`) | `RULES` | 0.9 | [Tromp 1968](https://natuurtijdschriften.nl/pub/539507/ABN1968017003007.pdf), page 214, 1965: 160.5 cm upright, 84.7 cm flat, for a whole small tree. In 1966 growth was weak and uneven: 1.6 times with fruit, 2.7 times without | 0.56 to 1.67 |
| Clusters on flat and upright wood | `FRUIT` | 0.30 and 0.24 | Tromp 1968, page 215, flowers of 1967 after a year with fruit: 30.4% and 24.3% | not in the score |
| Wound closing (`woundCloses`) | `RULES` | 6 mm a year | [Neely 1979](https://auf.isa-arbor.com/content/5/6/135), shade trees: "Wounds 1 inch wide usually required two seasons to close." An older trial in the same paper was about twice as fast. | 9 mm |
| Too much off (`tooMuch`) | `RULES` | 25% | RHS, quote in SOURCES.md | 20 to 30% |
| Buds under a heading cut (`lessPerPiece`) | `RULES` | 0.8 | Set so 3 to 4 strong shoots grow, UMass, quote in SOURCES.md | 0.7 |
| Good light, fair light | `score.ts` | 30%, 20% | Virginia Tech, Penn State | both reported |

## Still a guess

No source with a number found. The first seven names are in the sensitivity table, halved and doubled (`tipHold` stops at 1). None of them changed the order. But `sproutChance`, `sproutPull` and `deadFalls` never got to act in that test, so it says nothing about them.

- `tipHold` 0.6: how much an unbroken tip holds back the buds under it
- `sleeping` 0.02: how hard an old sleeping bud asks
- `sproutChance` 0.05 and `sproutPull` 2.5: how many water sprouts come, and how strong
- `woundLoss` 0.01: energy a wound costs
- `rubLoss` 0.3: energy a rubbed branch loses
- `deadFalls` 0.4: chance that dead wood falls in a year
- `leafReach` 8 cm: from leaf and stalk lengths only seen in search results. Tried at 4 and 14 cm, and 4 cm flips the order.

Not moved here:
- In `season.ts`: `WOUND_REACH` 3, `LOWEST` 0.25, `LONGEST` 8, `ROUNDS` 4, `KEPT` 0.5
- In `index.ts`: `NURSERY` 11
- In `shapes.ts`: `internodeLength`, `voxelSize`, `shadeStrength`, `shadeFalloff`, `shadeDepth`, `branchAngle`, `lightPull`, `upPull`, `twigRadius`, `pipePower`, `shedBelow`, `rootShare`, what each shape changes, and how young trees are trained. `alpha` and `lambda` start from Palubicki 2009.

The harness moves the growth numbers by 25% later, in its shaken run.
