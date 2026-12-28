import { writeFileSync } from "node:fs";
import { grow } from "../src/engine/index.ts";
import { solve } from "../src/solver/index.ts";
import { TEN } from "../src/view/ten-trees.ts";

/**
 * Saves the solver's finished plan for the first of the ten trees, for "See one tree done well" at the end of /test.
 * A phone that runs out of time would show a half finished plan there, and one of those can fail the page's own test.
 * tests/test-mode.test.ts solves the tree again and holds the file against it.
 *
 *   node tools/plan-tree-one.ts
 */
const { seed, shape, years } = TEN[0]!;
writeFileSync(new URL("../src/view/tree-one-plan.json", import.meta.url), `${JSON.stringify(solve(grow(seed, shape, years)), null, 1)}\n`);
