# Where the tree's rules come from

Every rule here has a published source, opened on Sun Dec 27, 2026. "Built in" means the rule is written straight into the code. "Comes out by itself" means nobody wrote it in: the tree does it because of the other rules.

The sources say what happens. They rarely say how much. So the size of each number is my own choice unless a line says it was read from a source. All the numbers sit in one place each: `RULES` in `src/engine/season.ts`, `FRUIT` and the two light marks in `src/engine/score.ts`, and the growth numbers in `src/engine/shapes.ts`.

## The behaviors

### 1. A heading cut wakes the buds just below it
Built in (`tipHold`, `lessPerPiece`). In a cut made in the middle of last summer's shoot, the buds right below grow hard. A cut into older wood wakes much less (`sleeping`).
- UMass, [Apple tree training and pruning](https://www.umass.edu/agriculture-food-environment/fruit/fact-sheets/fr-h-2-2020-apple-tree-training-pruning): "Cutting into juvenile (1 year old) wood on a leader or one year growth on side branch will cause the 3-4 buds below the cut to break and grow vigorously." Cuts into mature wood "will not spark the vegetative regrowth that a heading cut will."
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Heading cuts stimulate shoot development below the cut."

### 2. A thinning cut takes the whole branch and wakes no cluster
Comes out by itself: the cut takes the branch at its start, and no rule wakes anything there.
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Thinning cuts induce little vigorous shoot growth."
- Penn State, [Peach tree pruning](https://extension.psu.edu/peach-tree-pruning-managing-light-and-crop-load): "Thinning cuts do not induce vegetative growth near the pruning cut".

### 3. Too much off in one winter brings water sprouts
Built in (`tooMuch` = 25%, read from the first source here). Past that share, sleeping buds on old wood wake and shoot straight up. How many wake is my choice.
- RHS, [Renovating old trees](https://www.rhs.org.uk/fruit/apples/renovating-old-trees): "You can remove up to 25 per cent of the canopy in any one year." and "trees respond to excessive pruning by producing lots of upright vigorous watershoots". RHS is a garden charity, not a university.
- Others draw the line a little higher. Kansas State, [MF3450](https://bookstore.ksre.ksu.edu/pubs/MF3450.pdf): "Stop when no more than 30% of the tree has been removed. Dead branches do not count in the 30%." Cornell, [Pruning](https://blogs.cornell.edu/fruition/2023/04/10/pruning/): "you should never remove more than ⅓ of the tree. Exceeding this can cause excessive vegetative growth."
- I count live branch length, trunk included. The sources talk about "the canopy" or "the tree", so my 25% is not exactly theirs.

### 4. The top bud leads, upright wood grows, flat wood fruits
Built in (`tipHold`, `upright`, `FRUIT`).
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Most of the shoot growth on a vertically oriented branch develops from the terminal shoot bud."
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "The steeper the angle of a branch, the more vigorously it will grow, provided all the other conditions are identical." and "Flat limbs or limbs that form a wide angle with the trunk in general are productive limbs."

### 5. Fruit needs light
Built in. The two marks are read from the sources: 30% of full sun (`GOOD_LIGHT`) and 20% (`FAIR_LIGHT`). A branch in deep shade that can't feed itself dies (`shedBelow`).
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "In general, at least 30% full sun is required to produce large well-colored fruit with high sugar levels and for flower bud development."
- Penn State, [Peach tree pruning](https://extension.psu.edu/peach-tree-pruning-managing-light-and-crop-load): "Flower bud development requires about 20% full sun, especially during June and July." and "Shoots developing in very shaded regions of the canopy tend to die during the growing season." This page is about peach. This tree is an apple.

### 6. Branches that rub, die or grow inward cost the tree, and get marked
Rubbing is built in: the thinner branch loses part of its energy, once, however many places are rubbed (`rubLoss`). Inward and crossing branches cost light, and that comes out by itself. Dead branches are only marked: they give nothing, still throw shade, and fall off after a few years (`deadFalls`).
- Cornell, [Pruning](https://blogs.cornell.edu/fruition/2023/04/10/pruning/): "Crossed branches can result in rubbing and injury particularly in high winds or when weighed down by fruit so eliminate one of them. Any branches that are growing toward the center of the tree will not serve the tree's need for sunlight and airflow."
- RHS, [Renovating old trees](https://www.rhs.org.uk/fruit/apples/renovating-old-trees): crossing branches "tend to rub together and get damaged."

### 7. A cut leaves a wound, and a big one costs more
Built in (`woundLoss`, `woundCloses`). The loss goes with the wound's area. A wound closes from its rim, so a small one is gone in a year or two and a big one stays open for years. A thinning cut's wound counts where the branch joined. A heading cut's wound counts three pieces down from the cut, so it costs the new shoots there; the three is my own number.
- UNH, [Pruning deciduous trees](https://extension.unh.edu/resource/pruning-deciduous-trees-fact-sheet): "Woundwood is able to overgrow small cuts quickly during the active growing season, but large cuts may never develop a layer of woundwood over the entire wound."
- Mississippi State, [Understanding pruning and injury wounds](https://extension.msstate.edu/publications/understanding-pruning-and-injury-wounds-fruit-trees): "size of the wound is important. Therefore, try to minimize wound size when pruning."
- That a wound takes energy from the wood past it is my own simple way to give it a price. The sources warn about slow healing and rot, not about energy.

### 8. Harder pruning gives a smaller tree
Comes out by itself. Energy kept in the roots feeds fewer buds, so each one that is left grows more. The tree still ends up smaller.
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "The more severely a tree is pruned, the smaller that tree will be."

## How the tree grows at all
- W. Palubicki and others, [Self-organizing tree models for image synthesis](https://www.algorithmicbotany.org/papers/selforg.sig2009.small.pdf), SIGGRAPH 2009, sections 4.1 to 4.5: shade in cubes under each leaf, energy down to the trunk and back up to the buds, shedding, and wood that thickens with what it carries. I wrote my own code from the paper. `alpha` and `lambda` start from its values. I added the energy kept in the roots, the pruning rules above and the shapes.

## What did not match
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "Branches closer to the central leader grow more vigorously than those further from it." This tree does **not** do this. In a quick look at 40 trees, tips further out grew slightly more. I left it that way instead of forcing it.

## Not modelled, because I found no source with a number, or left it out
- Water sprouts crowding around big wounds and along the top of limbs. UMass, [Pruning neglected apple trees](https://www.umass.edu/agriculture-food-environment/landscape/fact-sheets/pruning-neglected-apple-trees), says they do. Here they come up anywhere on old wood.
- Disease and rot getting in through a wound.
- Roots, water, soil, weather, frost, summer pruning, tying branches down, the weight of fruit, and how one apple variety differs from the next.
