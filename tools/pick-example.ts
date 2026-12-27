/**
 * The cuts behind the example on the first screen. Run: node tools/pick-example.ts
 * It tries every single cut of 2% to 25% on the five opening trees, by the same rule the page uses, and says how many helped.
 * The example is the one that helped most plainly. method.html quotes the two totals.
 */
import { branches } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { makeCut, nextSummer, start } from "../src/view/game.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";
import { percent } from "../src/view/story.ts";

let tried = 0, helped = 0;
for (const seed of GOOD_ONES) {
  const first = start(engine, seed);
  for (const b of branches(first.tree).filter((b) => b.share > 0.02 && b.share < 0.25)) {
    const m = nextSummer(engine, makeCut(engine, first, { node: b.first, kind: "thin" }));
    tried++;
    if (!m.story!.verdict.includes("That helped")) continue;
    helped++;
    console.log(`tree ${seed}, branch ${b.first}: ${percent(b.share)} off, good light ${percent(m.score.lit)} v ${percent(m.uncutScore.lit)}, lit spots ${m.score.spots} v ${m.uncutScore.spots}`);
  }
}
console.log(`${helped} of ${tried} single cuts helped.`);
