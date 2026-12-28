# Where the tree's rules come from

Every rule here has a published source, opened on Sun Dec 27, 2026. "Built in" means the rule is written straight into the code. "Comes out by itself" means nobody wrote it in: the tree does it because of the other rules.

The sources say what happens. They rarely say how much. So the size of each number is a guess unless a line says it was read from a source. [docs/CALIBRATION.md](docs/CALIBRATION.md) lists every number that has a source, every one that is a guess, and what changes when they are moved. All the numbers sit in one place each: `RULES` in `src/engine/season.ts`, `FRUIT` and the two light marks in `src/engine/score.ts`, and the growth numbers in `src/engine/shapes.ts`.

## The behaviors

### 1. A heading cut wakes the buds just below it
Built in (`tipHold`, `lessPerPiece`). In a cut made in the middle of last summer's shoot, the buds right below grow hard. A cut into older wood wakes much less (`sleeping`). `lessPerPiece` is set so 3 to 4 strong shoots grow, like the first source says.
- UMass, [Apple tree training and pruning](https://www.umass.edu/agriculture-food-environment/fruit/fact-sheets/fr-h-2-2020-apple-tree-training-pruning): "Cutting into juvenile (1 year old) wood on a leader or one year growth on side branch will cause the 3-4 buds below the cut to break and grow vigorously." Cuts into mature wood "will not spark the vegetative regrowth that a heading cut will."
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Heading cuts stimulate shoot development below the cut."

### 2. A thinning cut takes the whole branch and wakes no cluster
Comes out by itself: the cut takes the branch at its start, and no rule wakes anything there.
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Thinning cuts induce little vigorous shoot growth."
- Penn State, [Peach tree pruning](https://extension.psu.edu/peach-tree-pruning-managing-light-and-crop-load): "Thinning cuts do not induce vegetative growth near the pruning cut".

### 3. Too much off in one winter brings water sprouts
Built in (`tooMuch` = 25%, read from the first source here). Past that share, sleeping buds on old wood wake and shoot straight up. How many wake is a choice made for this app, not a sourced number.
- RHS, [Renovating old trees](https://www.rhs.org.uk/fruit/apples/renovating-old-trees): "You can remove up to 25 per cent of the canopy in any one year." and "trees respond to excessive pruning by producing lots of upright vigorous watershoots". RHS is a garden charity, not a university.
- Others draw the line a little higher. Kansas State, [MF3450](https://bookstore.ksre.ksu.edu/pubs/MF3450.pdf): "Stop when no more than 30% of the tree has been removed. Dead branches do not count in the 30%." Cornell, [Pruning](https://blogs.cornell.edu/fruition/2023/04/10/pruning/): "you should never remove more than ⅓ of the tree. Exceeding this can cause excessive vegetative growth."
- Live branch length is what's counted, trunk included. The sources talk about "the canopy" or "the tree", so the 25% here is not exactly theirs.

### 4. The top bud leads, upright wood grows, flat wood fruits
Built in (`tipHold`, `upright`, `FRUIT`).
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "Most of the shoot growth on a vertically oriented branch develops from the terminal shoot bud."
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "The steeper the angle of a branch, the more vigorously it will grow, provided all the other conditions are identical." and "Flat limbs or limbs that form a wide angle with the trunk in general are productive limbs."

- How much more upright wood grows is read from J. Tromp, [Flower-bud formation and shoot growth in apple as affected by shoot orientation](https://natuurtijdschriften.nl/pub/539507/ABN1968017003007.pdf), 1968. Page 214, table 1: 160.5 cm of growth on upright trees, 84.7 cm on flat ones. That is 1.9 times, so `upright` is 0.9. That was 1965. In 1966 the trees hardly grew, and it was 1.6 times with fruit and 2.7 times without. The table is about whole small trees, and here it is used for one bud.
- So is how often wood carries fruit buds. Page 215, table 2, flowers of 1967 on trees that had fruit in 1966: 30.4% on flat wood, 24.3% on upright wood. The gap was bigger in other years and on trees without fruit. These were one-year-old Golden Delicious trees in pots.

### 5. Fruit needs light
Built in. The two marks are read from the sources: 30% of full sun (`GOOD_LIGHT`) and 20% (`FAIR_LIGHT`). A branch in deep shade that can't feed itself dies (`shedBelow`).
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "In general, at least 30% full sun is required to produce large well-colored fruit with high sugar levels and for flower bud development."
- Penn State, [Peach tree pruning](https://extension.psu.edu/peach-tree-pruning-managing-light-and-crop-load): "Flower bud development requires about 20% full sun, especially during June and July." and "Shoots developing in very shaded regions of the canopy tend to die during the growing season." This page is about peach. This tree is an apple.

### 6. Branches that rub, die or grow inward cost the tree, and get marked
Rubbing is built in: the thinner branch loses part of its energy, once, however many places are rubbed (`rubLoss`). Inward and crossing branches cost light, and that comes out by itself. Dead branches are only marked: they give nothing, still throw shade, and fall off after a few years (`deadFalls`).
- Cornell, [Pruning](https://blogs.cornell.edu/fruition/2023/04/10/pruning/): "Crossed branches can result in rubbing and injury particularly in high winds or when weighed down by fruit so eliminate one of them. Any branches that are growing toward the center of the tree will not serve the tree's need for sunlight and airflow."
- RHS, [Renovating old trees](https://www.rhs.org.uk/fruit/apples/renovating-old-trees): crossing branches "tend to rub together and get damaged."

### 7. A cut leaves a wound, and a big one costs more
Built in (`woundLoss`, `woundCloses`). The loss goes with the wound's area. A wound closes from its rim, so a small one is gone in a year or two and a big one stays open for years. A thinning cut's wound counts where the branch joined. A heading cut's wound counts three pieces down from the cut, so it costs the new shoots there; the three was chosen for this app, not read from a source.
- UNH, [Pruning deciduous trees](https://extension.unh.edu/resource/pruning-deciduous-trees-fact-sheet): "Woundwood is able to overgrow small cuts quickly during the active growing season, but large cuts may never develop a layer of woundwood over the entire wound."
- Mississippi State, [Understanding pruning and injury wounds](https://extension.msstate.edu/publications/understanding-pruning-and-injury-wounds-fruit-trees): "size of the wound is important. Therefore, try to minimize wound size when pruning."
- How fast a wound closes is read from D. Neely, [Tree wounds and wound closure](https://auf.isa-arbor.com/content/5/6/135), 1979: "Wounds 1 inch wide usually required two seasons to close." That is 6 mm a year from each side. In an older trial in the same paper wider wounds closed about twice as fast. These were shade trees, not apples.
- That a wound takes energy from the wood past it is a simple way, made up for this app, to give it a price. The sources warn about slow healing and rot, not about energy.

### 8. Harder pruning gives a smaller tree
Comes out by itself. Energy kept in the roots feeds fewer buds, so each one that is left grows more. The tree still ends up smaller.
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "The more severely a tree is pruned, the smaller that tree will be."

## Leaves and light
- University of Vermont, [Light interception by apple tree canopies](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf), page 5: "29-0% FS 29% of total leaf area" (FS is full sun). The leaf number, 0.27 m² on a meter of young wood, is set so uncut practice trees match this. Page 6 has less shade in small trees, 12% at 4 m and 1.6% at 2.5 m. Next to those, this 3 m tree is too dark inside.
- Virginia Tech, [422-021](https://pubs.ext.vt.edu/422/422-021/422-021.html): "The interior portion of the tree receives less than 30% full sun." Figure 1: "about one third of the tree volume receives inadequate light (0-29% full sun)".
- M. Penzel and others, [2020](https://doi.org/10.31545/intagr/12754), page 413: "The canopy's light extinction coefficient (k)" is "assumed to be 0.5". This tree uses 0.5 too. Page 416, table 2: 2.5 to 7.6 m² of leaf on one tree.
- C. Poblete-Echeverría and others, [2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4367337/), section 3.1: that coefficient went "from a minimum of 0.25 to a maximum of 0.95". The mean was 0.68.
- S. Middleton and others, [2002](https://era.dpi.qld.gov.au/id/eprint/8115/1/page43.pdf), tables 3 to 5: leaf area over ground 0.48 to 3.78, and 3.0 to 57.1 m² of leaf on one tree.
- A. N. Atay and E. Atay, [2022](http://doi.org/10.16882/HortiS.1067242), page 1: "These primary spur leaves can usually make up 30 to 60 percent of the total leaf area on an apple tree". They quote Van den Ende 2018.
- Stephan and others, [2007](https://pmc.ncbi.nlm.nih.gov/articles/PMC3244342/), table 5: long shoots were 14.97 to 21.11 on average, by variety and training. The table shows no unit. It was read as cm, like its table 6.

## How the tree grows at all
- W. Palubicki and others, [Self-organizing tree models for image synthesis](https://www.algorithmicbotany.org/papers/selforg.sig2009.small.pdf), SIGGRAPH 2009, sections 4.1 to 4.5: shade in cubes under each leaf, energy down to the trunk and back up to the buds, shedding, and wood that thickens with what it carries. The code here was written new from the paper. `alpha` and `lambda` start from its values. The energy kept in the roots, the pruning rules above and the shapes were added.

## What did not match
- UMass, [Rules of shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth): "Branches closer to the central leader grow more vigorously than those further from it." This tree does **not** do this. On 200 trees, tips further out grew slightly more. The rule held in 17, and in 7 once steepness was held equal. It was left that way instead of being forced.

- Our trees are smaller than the ones in the sources, and get dark faster at the rim. The table is in [docs/CALIBRATION.md](docs/CALIBRATION.md).

## Not modelled, because no source with a number was found, or it was left out
- Water sprouts crowding around big wounds and along the top of limbs. UMass, [Pruning neglected apple trees](https://www.umass.edu/agriculture-food-environment/landscape/fact-sheets/pruning-neglected-apple-trees), says they do. Here they come up anywhere on old wood.
- Disease and rot getting in through a wound.
- Roots, water, soil, weather, frost, summer pruning, tying branches down, the weight of fruit, and how one apple variety differs from the next.
