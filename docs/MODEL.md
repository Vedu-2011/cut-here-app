# What this tree is, and what it isn't

**This is a teaching model, not a forecast for a real tree.** It shows how a tree tends to answer a cut. It can't tell you what the tree in your yard will do.

## How it works
A tree is a list of short pieces of wood, about 5 cm each. Every winter you can cut. Then one summer passes:

1. Every leafy piece feels how much shade is above it, and makes energy from the light it gets.
2. The energy goes down to the trunk. Part of it stays in the roots until next year.
3. The rest goes back up and is shared out to the buds. Buds in the light, at the tips and on upright wood ask for more.
4. A bud with enough energy grows a shoot. A bud without waits.
5. A branch too dark to feed itself dies. A limb you cut back to bare wood gets one summer to make new leaves, if it has a live bud. Without one it dies.
6. Wood gets thicker where it carries more.

The seed picks everything, so the same seed always grows the same tree, on any phone or computer.

## What is modelled
Each has a source in [SOURCES.md](../SOURCES.md) and a test in `tests/behaviors.test.ts`. The smaller rules are tested in `tests/rules.test.ts`.

1. A heading cut wakes the buds just below it.
2. A thinning cut takes the whole branch and wakes no cluster.
3. Taking off more than a quarter in one winter brings water sprouts.
4. The top bud leads. Upright wood grows more, flat wood fruits a little more.
5. Fruit needs 30% of full sun. Deep shade kills branches.
6. Rubbing branches hurt each other. Rubbing, dead, inward and upright branches are marked.
7. A cut leaves a wound. A big one costs more and closes slowly.
8. Harder pruning gives a smaller tree.

## How light is measured
From the middle of each young piece, 64 straight rays go up to an evenly bright sky. Wood blocks a ray. Leaves dim it, and the longer the way through them, the less is left. The result is a share of full sun: 1 is a spot in the open.

The number to watch is the share of 1 to 3 year old wood that gets at least 30%.

The harness checks that number with its own light code and 256 rays. So it is a separate light judge, but the same growth model.

## What is not modelled
- Roots, water and soil. The roots are one number: energy saved for next year.
- Disease and rot.
- Weather, frost, wind, and where the sun stands.
- Varieties. This is one made-up apple.
- Summer pruning, tying branches down, and branches that bend under fruit.
- Water sprouts crowding around big wounds. Here they come up anywhere on old wood.

## Where it is known to be off
- Growers say branches close to the trunk grow harder than those far out. This tree doesn't do that.
- How much a wound or a rubbing branch costs, and how many water sprouts come, is a guess. The direction comes from a source, the size doesn't. [CALIBRATION.md](CALIBRATION.md) lists every guess.
- Leaves: every meter of young wood carries 0.27 m² of leaf. That puts 29% of an uncut tree's leaves in the dark, like a University of Vermont source says. But the sunny rim comes out too thin: 8% of the leaves instead of 33%. And the same source has much less shade in trees as small as ours, so cuts may matter less on a real small tree than here.
- Real spurs and long shoots carry different leaves, and leaves come in from spring to July. Here all young wood is the same, and it is always full summer.
- Our trees are small: about 3 m tall at 8 years, where one source has 4.5 m.
- After three summers, a simple pruning rule is hardly better than random cuts of the same size.
- Uncut trees never slow down with age. In the 8 trees that were grown on, one of 20 years had 4 to 7 times the wood it had at 13. So don't trust the picture past about year 14.
- Luck: the same seed gives a cut tree and an uncut tree the same luck for one summer. After that the new shoots differ, so part of any gap between two trees is chance. That is why the checks use many trees.
- A higher share of lit wood can come from having less wood. In the check on 200 trees, a simple pruning rule raised the share after 3 summers, but the tree then had fewer lit pieces than an uncut one.

## Check it yourself
- `npm test`: every behavior, and the same bytes in Node and three phone browsers.
- `npm run sanity`: 200 trees, does each cut push the light the right way.
- `node cli/calibrate.ts`: how the numbers were set and tested, with every table in [CALIBRATION.md](CALIBRATION.md).
- `npm run speed`: time for a cut and a summer on a slowed-down phone.
- `npm run bench:test`: the harness's own tests.
