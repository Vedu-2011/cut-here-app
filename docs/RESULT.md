# The result on the 240 test trees
> On 240 trees it had never seen, the app's plan left 74.7% of young wood in good light; the simple pruning rule left 68.4%.

Lit spots per tree: 351 with the app's plan, 331 with the rule, 364 on the uncut tree. At 20% of full sun the shares are 92.4% and 89.2%.

Written by `bench/final_report.py` from the files in `bench/results/frozen`. The plan was fixed before any of these trees was grown: `bench/RUN-PLAN.md`. The bars are in `bench/FROZEN.md`.
A separate light judge scored every method, with the same growth model the solver uses. It is not an independent test, and it says nothing yet about real trees.

## The bars
All four must hold to say the solver beats the simple rule. **All four hold.**

| Bar | Result |  |
| --- | --- | --- |
| at least 3 points more young wood in good light | +6.299 points | **PASS** |
| the whole 95% interval is above 0 | +5.755 to +6.847 | **PASS** |
| at least as many lit spots per tree | 351.142 against 331.446 | **PASS** |
| gain above 0 in the worst shaken setting | +4.422 points, with shadeFalloff -25% (the worst of 28) | **PASS** |

## Every method, next summer
Read the share and the number of lit spots together. Cutting shaded wood can raise the share without lighting one more twig, and the uncut tree is in the table to show that.

| Method | Young wood in good light, % (95% interval) | Same at 20% sun, % | Lit spots per tree | All spots | Wood taken off | Cuts, dead branches too |
| --- | --- | --- | --- | --- | --- | --- |
| No cuts | 62.9 (61.6 to 64.2) | 86.7 (85.8 to 87.5) | 363.8 | 649.7 | 0.0% | 0.0 |
| Random cuts | 66.7 (65.8 to 67.7) | 88.2 (87.6 to 88.8) | 318.3 | 512.7 | 24.5% | 9.0 |
| Simple rule | 68.4 (67.5 to 69.3) | 89.2 (88.7 to 89.8) | 331.4 | 519.4 | 24.5% | 8.3 |
| Plain AI | 68.9 (67.9 to 69.9) | 90.5 (89.9 to 91.1) | 329.6 | 515.3 | 24.1% | 6.6 |
| Best greedy, 12 cuts | 70.8 (69.7 to 71.9) | 90.5 (89.9 to 91.1) | 338.3 | 522.1 | 23.7% | 10.1 |
| Best greedy, no cut limit | 74.2 (73.1 to 75.3) | 91.9 (91.3 to 92.5) | 353.4 | 517.3 | 23.6% | 18.1 |
| Solver, phone setting | 72.8 (71.6 to 74.0) | 91.5 (90.9 to 92.1) | 345.8 | 520.7 | 23.9% | 11.1 |
| **Solver** | 74.7 (73.5 to 75.8) | 92.4 (91.8 to 93.0) | 351.1 | 514.3 | 24.2% | 11.5 |

| Solver against | Gain in points (95% interval) | Same at 20% sun | Lit spots, gain per tree | Trees won / exactly equal / lost |
| --- | --- | --- | --- | --- |
| No cuts | +11.8 (+11.3 to +12.2) | +5.8 (+5.4 to +6.1) | -12.7 (-15.4 to -10.0) | 240 / 0 / 0 |
| Random cuts | +7.9 (+7.4 to +8.5) | +4.2 (+3.8 to +4.6) | +32.8 (+30.1 to +35.7) | 239 / 0 / 1 |
| Simple rule | +6.3 (+5.8 to +6.8) | +3.2 (+2.8 to +3.6) | +19.7 (+17.7 to +21.8) | 235 / 0 / 5 |
| Plain AI | +5.8 (+5.3 to +6.3) | +1.9 (+1.6 to +2.2) | +21.6 (+18.9 to +24.3) | 231 / 0 / 9 |
| Best greedy, 12 cuts | +3.8 (+3.6 to +4.1) | +1.9 (+1.7 to +2.1) | +12.9 (+11.1 to +14.8) | 233 / 0 / 7 |
| Best greedy, no cut limit | +0.4 (+0.2 to +0.7) | +0.5 (+0.3 to +0.7) | -2.2 (-3.5 to -1.0) | 130 / 0 / 110 |
| Solver, phone setting | +1.9 (+1.7 to +2.1) | +0.9 (+0.8 to +1.1) | +5.4 (+4.2 to +6.6) | 214 / 0 / 26 |

Not everyone has the same tools. The solver and the greedy ones may also shorten a branch. The plain AI can only take whole branches off, and random cuts and the simple rule shorten one only when nothing else fits the wood budget. Some of the solver's lead can come from that.

The plain AI answered for all 240 trees. 4 needed a second try, and 0 were bad twice. Those count as misses: the harness finished the AI's list with the simple rule's, and an answer nobody could read became the rule's own cuts. On its 240 good answers alone the AI gets 68.9 (68.0 to 69.9), and the solver minus the AI is +5.8 (+5.3 to +6.3) points.

## By type of tree
Young wood in good light, %:

| Method | Open center | One trunk | Neglected | Leaning |
| --- | --- | --- | --- | --- |
| No cuts | 67.4 (64.9 to 69.9) | 68.3 (65.2 to 71.3) | 50.4 (47.7 to 53.2) | 65.5 (63.4 to 67.6) |
| Random cuts | 69.9 (68.3 to 71.5) | 72.9 (71.1 to 74.6) | 56.4 (53.7 to 59.1) | 67.8 (66.5 to 69.1) |
| Simple rule | 71.7 (70.2 to 73.2) | 73.8 (72.0 to 75.6) | 58.7 (56.2 to 61.3) | 69.2 (68.1 to 70.3) |
| Plain AI | 72.3 (70.7 to 73.9) | 75.3 (73.3 to 77.1) | 57.3 (54.7 to 60.0) | 70.8 (69.4 to 72.1) |
| Best greedy, 12 cuts | 75.2 (73.3 to 77.2) | 74.5 (72.2 to 76.7) | 60.9 (58.0 to 63.9) | 72.6 (71.2 to 74.1) |
| Best greedy, no cut limit | 78.0 (76.3 to 79.7) | 77.8 (75.5 to 80.0) | 64.7 (61.7 to 67.7) | 76.4 (74.8 to 78.0) |
| Solver, phone setting | 77.3 (75.3 to 79.3) | 76.5 (74.1 to 78.8) | 62.4 (59.4 to 65.5) | 74.9 (73.3 to 76.6) |
| **Solver** | 78.8 (76.8 to 80.8) | 78.6 (76.4 to 80.8) | 64.0 (60.9 to 67.2) | 77.3 (75.6 to 79.0) |

The same at 20% sun, %:

| Method | Open center | One trunk | Neglected | Leaning |
| --- | --- | --- | --- | --- |
| No cuts | 88.7 (87.3 to 90.0) | 90.4 (88.9 to 91.9) | 77.5 (75.2 to 79.8) | 90.1 (89.0 to 91.2) |
| Random cuts | 90.3 (89.3 to 91.3) | 92.6 (91.8 to 93.4) | 81.5 (79.7 to 83.3) | 88.4 (87.3 to 89.4) |
| Simple rule | 90.9 (89.9 to 91.8) | 93.2 (92.4 to 94.0) | 83.5 (81.8 to 85.1) | 89.4 (88.4 to 90.4) |
| Plain AI | 92.3 (91.4 to 93.2) | 94.3 (93.4 to 95.1) | 83.2 (81.3 to 85.0) | 92.4 (91.5 to 93.2) |
| Best greedy, 12 cuts | 93.1 (92.2 to 94.0) | 92.9 (91.8 to 93.9) | 84.2 (82.2 to 86.2) | 91.8 (91.2 to 92.5) |
| Best greedy, no cut limit | 94.1 (93.3 to 94.9) | 93.9 (93.0 to 94.8) | 86.7 (84.9 to 88.6) | 92.9 (92.1 to 93.7) |
| Solver, phone setting | 94.3 (93.4 to 95.2) | 93.8 (92.8 to 94.9) | 85.0 (83.0 to 87.0) | 92.9 (92.2 to 93.5) |
| **Solver** | 94.8 (94.0 to 95.6) | 94.9 (94.0 to 95.8) | 86.0 (84.1 to 88.0) | 93.9 (93.3 to 94.6) |

Lit spots per tree:

| Method | Open center | One trunk | Neglected | Leaning |
| --- | --- | --- | --- | --- |
| No cuts | 340.0 (295.3 to 384.3) | 499.7 (436.7 to 561.7) | 341.0 (306.3 to 375.5) | 274.7 (237.4 to 313.0) |
| Random cuts | 290.4 (247.9 to 332.7) | 437.6 (375.1 to 501.0) | 315.5 (281.3 to 349.6) | 229.9 (194.7 to 266.0) |
| Simple rule | 302.8 (258.1 to 347.1) | 445.8 (381.4 to 510.0) | 338.9 (300.6 to 377.2) | 238.3 (201.5 to 275.9) |
| Plain AI | 306.6 (262.6 to 350.4) | 446.7 (384.7 to 509.1) | 324.9 (289.1 to 360.9) | 240.2 (204.6 to 276.2) |
| Best greedy, 12 cuts | 312.1 (267.4 to 357.1) | 449.3 (385.8 to 512.3) | 345.3 (308.0 to 382.3) | 246.4 (209.3 to 284.3) |
| Best greedy, no cut limit | 324.5 (277.7 to 371.2) | 467.4 (401.5 to 533.5) | 364.9 (326.3 to 403.6) | 256.7 (219.6 to 295.3) |
| Solver, phone setting | 320.4 (274.7 to 366.1) | 459.5 (394.8 to 524.5) | 351.7 (314.2 to 388.7) | 251.5 (214.4 to 289.8) |
| **Solver** | 324.1 (277.9 to 369.9) | 467.0 (401.1 to 533.2) | 356.5 (319.2 to 393.6) | 257.0 (219.5 to 295.3) |

Young wood in good light, gain in points:

| Solver against | Open center | One trunk | Neglected | Leaning |
| --- | --- | --- | --- | --- |
| No cuts | +11.4 (+10.6 to +12.2) | +10.2 (+9.2 to +11.3) | +13.7 (+12.9 to +14.5) | +11.8 (+11.1 to +12.5) |
| Random cuts | +8.9 (+7.8 to +10.1) | +5.7 (+4.7 to +6.7) | +7.6 (+6.8 to +8.5) | +9.5 (+8.3 to +10.8) |
| Simple rule | +7.1 (+5.9 to +8.4) | +4.7 (+3.8 to +5.7) | +5.3 (+4.4 to +6.2) | +8.1 (+6.8 to +9.4) |
| Plain AI | +6.5 (+5.4 to +7.7) | +3.3 (+2.6 to +4.1) | +6.7 (+5.8 to +7.7) | +6.5 (+5.4 to +7.7) |
| Best greedy, 12 cuts | +3.6 (+3.2 to +4.0) | +4.1 (+3.5 to +4.6) | +3.1 (+2.6 to +3.6) | +4.6 (+4.0 to +5.3) |
| Best greedy, no cut limit | +0.8 (+0.2 to +1.4) | +0.8 (+0.4 to +1.2) | -0.7 (-1.3 to -0.1) | +0.9 (+0.3 to +1.4) |
| Solver, phone setting | +1.5 (+1.2 to +1.8) | +2.1 (+1.7 to +2.5) | +1.6 (+1.1 to +2.1) | +2.4 (+1.8 to +2.9) |

## Two limits that go with any claim
**1. Three summers later, with no more pruning.** Same cuts, scored after three summers instead of one. **The solver is then behind the simple rule:** 54.0% against 54.6%, a difference of -0.7 (-1.0 to -0.4) points.

| Method | Young wood in good light, % (95% interval) | Same at 20% sun, % | Lit spots per tree | All spots | Wood taken off | Cuts, dead branches too |
| --- | --- | --- | --- | --- | --- | --- |
| No cuts | 49.3 (47.8 to 50.7) | 76.8 (75.6 to 78.1) | 643.5 | 1510.9 | 0.0% | 0.0 |
| Random cuts | 54.7 (53.1 to 56.2) | 81.5 (80.4 to 82.6) | 607.2 | 1280.0 | 24.5% | 9.0 |
| Simple rule | 54.6 (53.1 to 56.1) | 81.2 (80.1 to 82.3) | 623.9 | 1322.5 | 24.5% | 8.3 |
| Plain AI | 53.9 (52.5 to 55.3) | 81.2 (80.2 to 82.2) | 605.3 | 1282.5 | 24.1% | 6.6 |
| Best greedy, 12 cuts | 53.4 (52.0 to 54.9) | 80.2 (79.1 to 81.3) | 622.1 | 1349.4 | 23.7% | 10.1 |
| Best greedy, no cut limit | 53.6 (52.2 to 55.0) | 80.3 (79.2 to 81.3) | 638.9 | 1380.1 | 23.6% | 18.1 |
| Solver, phone setting | 53.5 (52.0 to 55.0) | 80.4 (79.3 to 81.4) | 628.5 | 1362.9 | 23.9% | 11.1 |
| **Solver** | 54.0 (52.5 to 55.4) | 80.8 (79.8 to 81.9) | 634.6 | 1359.7 | 24.2% | 11.5 |

| Solver against | Gain in points (95% interval) | Same at 20% sun | Lit spots, gain per tree | Trees won / exactly equal / lost |
| --- | --- | --- | --- | --- |
| No cuts | +4.7 (+4.4 to +5.1) | +4.0 (+3.6 to +4.4) | -8.9 (-12.8 to -4.7) | 230 / 0 / 10 |
| Random cuts | -0.7 (-1.0 to -0.4) | -0.6 (-0.9 to -0.4) | +27.4 (+22.8 to +32.1) | 84 / 0 / 156 |
| Simple rule | -0.7 (-1.0 to -0.4) | -0.3 (-0.6 to -0.1) | +10.7 (+6.8 to +14.7) | 94 / 0 / 146 |
| Plain AI | +0.1 (-0.2 to +0.4) | -0.4 (-0.7 to -0.1) | +29.3 (+24.3 to +34.6) | 121 / 0 / 119 |
| Best greedy, 12 cuts | +0.5 (+0.3 to +0.8) | +0.6 (+0.4 to +0.8) | +12.5 (+9.7 to +15.5) | 156 / 0 / 84 |
| Best greedy, no cut limit | +0.3 (+0.1 to +0.6) | +0.6 (+0.4 to +0.7) | -4.3 (-7.4 to -1.1) | 135 / 0 / 105 |
| Solver, phone setting | +0.5 (+0.2 to +0.7) | +0.5 (+0.3 to +0.6) | +6.1 (+3.3 to +8.9) | 151 / 0 / 89 |

**2. The best greedy with no limit on the number of cuts.** The solver makes at most 12 cuts, and dead branches come off on top of that. Without the limit, greedy makes 17.3 cuts per tree on living branches, against 10.8. The solver minus that greedy: +0.4 (+0.2 to +0.7) points.

## Every tree the solver lost to the simple rule: 5 of 240
Any loss counts here, however small.

| Tree | Solver minus rule, points | Lit spots, solver and rule |
| --- | --- | --- |
| One trunk 2054257325 | -1.94 | 652.6 and 674.2 |
| Neglected 2606698376 | -0.46 | 521.6 and 509.2 |
| Neglected 2380134088 | -0.24 | 448.2 and 462.6 |
| Neglected 2750601004 | -0.16 | 584.2 and 599.6 |
| Neglected 2878618329 | -0.12 | 619.2 and 628.4 |
