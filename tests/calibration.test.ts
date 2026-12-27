import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { leafFor } from "../cli/calibration-tables.ts";
import { LEAF } from "../src/engine/light.ts";
import { RULES } from "../src/engine/season.ts";
import { FRUIT } from "../src/engine/score.ts";

const read = (path: string) => readFileSync(path, "utf8");

describe("the numbers set on the practice trees", () => {
  test("the leaf amount is the measured one, not the old stand-in", () => {
    const file = JSON.parse(read("bench/leafsize.json"));
    expect(file.status).toBe("frozen");
    expect(LEAF.leafAreaPerMeter).toBe(file.leafAreaPerMeter);
    expect(LEAF.leafAreaPerMeter).not.toBe(0.1);
    // 29% of the leaves in the dark, read off the saved results.
    expect(LEAF.leafAreaPerMeter).toBe(Math.round(100 * leafFor()) / 100);
  });

  test("numbers read from a source still say what the source says", () => {
    expect(1 + RULES.upright).toBeCloseTo(160.5 / 84.7, 1); // Tromp 1968, table 1
    expect(FRUIT.onFlat).toBeCloseTo(0.304, 2); // table 2
    expect(FRUIT.onUpright).toBeCloseTo(0.243, 2);
    expect(RULES.woundCloses).toBeCloseTo(0.0254 / 2 / 2, 3); // Neely 1979
    expect(RULES.tooMuch).toBe(0.25); // RHS
  });

  test("every saved result was made with today's leaf amount and growth rules", () => {
    for (const job of ["leaf", "tree", "rules", "sensitivity", "cuts"]) {
      const { about } = JSON.parse(read(`docs/calibration/${job}.json`));
      expect(about.leaf, job).toEqual(LEAF);
      expect(about.rules, job).toEqual(RULES);
    }
  });

  test("every rule number is on one of the two lists in docs/CALIBRATION.md", () => {
    const doc = read("docs/CALIBRATION.md");
    for (const name of [...Object.keys(RULES), "leafReach"]) expect(doc, name).toContain(`\`${name}\``);
  });
});
