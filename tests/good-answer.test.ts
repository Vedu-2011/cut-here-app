import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removedShare } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { figures, fillFigures, finalSentence, readFinal } from "../src/figures.ts";
import type { Final } from "../src/figures.ts";
import { EFFORTS, BUDGET, solve } from "../src/solver/index.ts";
import { branches, mapOf } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { backToWinter, lostTo, makeCut, makeCuts, nextSummer, open, startOfWinter } from "../src/view/game.ts";

const PAGES = ["index.html", "test.html", "method.html", "privacy.html"];
const page = (name: string) => readFileSync(name, "utf8");

describe("the plan on the visitor's tree", () => {
  const bare = open(engine, grow(601, "neglected", 4));
  const answer = solve(bare.tree, BUDGET, EFFORTS.quick);

  it("the page's cuts take off exactly what the solver said, and its summer stands beside the same uncut tree", () => {
    const cut = makeCuts(engine, bare, answer.cuts);
    expect(cut.tree).toEqual(engine.cut(bare.tree, answer.cuts));
    expect(removedShare(bare.tree, cut.tree)).toBeCloseTo(answer.removed, 9);
    expect(cut.score.cut).toBeCloseTo(answer.removed, 9);
    expect(cut.score.cut).toBeLessThanOrEqual(0.25);
    expect(cut.wounds).toHaveLength(answer.cuts.length);
    const kept = new Set(cut.tree.nodes.map((n) => n.id));
    for (const c of answer.cuts) for (const id of lostTo(bare, c)) expect(kept.has(id)).toBe(false);
    // The visitor's side by side: with no cuts at all, both uncut rows say the same.
    expect(nextSummer(engine, cut).uncutScore).toEqual(nextSummer(engine, bare).score);
  });

  it("one cut at a time still gives what it always gave", () => {
    const first = branches(bare.tree).find((b) => b.share < 0.1)!.first;
    expect(makeCut(engine, bare, { node: first, kind: "thin" })).toEqual(makeCuts(engine, bare, [{ node: first, kind: "thin" }]));
  });

  it("shortening keeps the piece it cuts at, taking off doesn't", () => {
    const node = branches(bare.tree).find((b) => (mapOf(bare.tree).kids.get(b.first) ?? []).length > 0)!.first;
    expect(lostTo(bare, { node, kind: "thin" }).has(node)).toBe(true);
    expect(lostTo(bare, { node, kind: "head" }).has(node)).toBe(false);
    expect(lostTo(bare, { node, kind: "head" }).size).toBe(lostTo(bare, { node, kind: "thin" }).size - 1);
  });

  it("starts from this winter's tree, before the visitor's own cuts, in winter and in summer", () => {
    const node = branches(bare.tree).find((b) => b.share < 0.05)!.first;
    const cut = makeCut(engine, bare, { node, kind: "thin" });
    const summer = nextSummer(engine, cut);
    expect(startOfWinter({ now: bare, past: [] })).toBe(bare);
    expect(startOfWinter({ now: cut, past: [bare] })).toBe(bare);
    expect(startOfWinter({ now: summer, past: [bare, cut] })).toBe(bare);
    const second = backToWinter(summer);
    const again = makeCut(engine, second, { node: branches(second.tree).find((b) => b.share < 0.05)!.first, kind: "thin" });
    expect(startOfWinter({ now: second, past: [bare, cut, summer] })).toBe(second);
    expect(startOfWinter({ now: again, past: [bare, cut, summer, second] })).toBe(second);
  });
});

describe("the numbers on the pages", () => {
  it("are the ones in docs/SOLVER.md", () => {
    const text = readFileSync("docs/SOLVER.md", "utf8");
    const n = figures();
    const line = (start: string, from: string) => text.slice(text.indexOf(from)).split("\n").find((l) => l.startsWith(start))!;
    expect(text).toContain(`| Plan: ${n.trees} split practice trees, solver against the simple rule | at least 3 points more young wood in good light | +${n.gain} points |`);
    expect(text).toContain(`| at least as many lit spots per tree | ${n["solver-lit"]} against ${n["rule-lit"]} |`);
    expect(line("| **Solver**", "## The 80 split practice trees")).toContain(`| ${n.solver} (`);
    expect(line("| Simple rule", "## The 80 split practice trees")).toContain(`| ${n.rule} (`);
    expect(line("| **Solver**", "## Three summers later")).toContain(`| ${n["solver-later"]} (`);
    expect(line("| Simple rule", "## Three summers later")).toContain(`| ${n["rule-later"]} (`);
    expect(line("| No cuts", "## Three summers later")).toContain(`| ${n["none-later"]} (`);
    expect(text).toContain(`## ${n["quick-trees"]} practice trees`);
    // The gap, straight from the two means it comes from.
    expect(Math.abs(Number(n["rule-later"]) - Number(n["solver-later"]) - Number(n.behind))).toBeLessThan(0.11);
  });

  it("are never typed by hand: a page asks for them by name, and an unknown name stops the build", () => {
    for (const name of ["index.html", "test.html"]) for (const key of ["trees", "gain", "behind"]) expect(page(name), name).toContain(`{{${key}}}`);
    for (const name of PAGES) expect(fillFigures(page(name), figures(), null), name).not.toContain("{{");
    expect(() => fillFigures("{{nope}}", figures(), null)).toThrow(/nope/);
  });

  it("the fixed words stand beside the result on both pages", () => {
    for (const name of ["index.html", "test.html"]) {
      expect(page(name)).toContain("This is one good way to cut it, by this model's score. After three summers with no more pruning its lead is gone.");
    }
  });
});

describe("the slot for the final result", () => {
  const made = (gain: [number, number, number], lit: [number, number] = [300, 290], worst = 1): Final => ({
    a: "solver", b: "rule", trees: 240,
    share30: { a: 70, b: 70 - gain[0], gain },
    lit30: { a: lit[0], b: lit[1], gain: [lit[0] - lit[1], 0, 0] },
    worst: ["ups down", worst, 10],
  });

  it("is empty in the pages themselves, and stands once on the first screen and once on the method page", () => {
    for (const name of PAGES) {
      const slots = page(name).match(/<p id="final"[^>]* hidden><!-- final:start --><!-- final:end --><\/p>|<p id="final" hidden><!-- final:start --><!-- final:end --><\/p>/g) ?? [];
      expect(slots, name).toHaveLength(name === "index.html" || name === "method.html" ? 1 : 0);
    }
  });

  it("anything typed into it stops the build, with or without a saved result", () => {
    for (const typed of ["6.1", "It won.", " "]) {
      const html = page("index.html").replace("<!-- final:start --><!-- final:end -->", `<!-- final:start -->${typed}<!-- final:end -->`);
      expect(html).not.toBe(page("index.html"));
      expect(() => fillFigures(html, figures(), null)).toThrow(/slot/);
      expect(() => fillFigures(html, figures(), made([5, 4, 6]))).toThrow(/slot/);
    }
    const bare = page("index.html").replace(' hidden><!-- final:start --><!-- final:end -->', ">On 240 trees it won by 6.1 points.");
    expect(() => fillFigures(bare, figures(), null)).toThrow(/slot/);
  });

  it("says nothing without bench/FINAL.json, and only what that file holds with it", () => {
    expect(readFinal("bench/no-such-file.json")).toBeNull();
    const final = readFinal();
    for (const name of ["index.html", "method.html"]) {
      const built = fillFigures(page(name), figures(), final);
      if (final) expect(built).toContain(finalSentence(final));
      else {
        expect(built).toMatch(/<p id="final"[^>]* hidden><!-- final:start --><!-- final:end --><\/p>/);
        expect(built.replace(/<!--[\s\S]*?-->/g, "")).not.toMatch(/\b240\b/);
      }
    }
    const filled = fillFigures(page("index.html"), figures(), made([5.04, 4, 6.26]));
    expect(filled).toContain("On 240 trees kept back until the end, the long search beat simple rules by 5.0 points of good light (95% interval 4.0 to 6.3), with 300 lit spots a tree, not 290.");
    expect(filled).not.toMatch(/<p id="final"[^>]*hidden/);
  });

  it("tells it as it went: a win only by the frozen bars, a loss as a loss", () => {
    expect(finalSentence(made([5, 4, 6]))).toContain("beat simple rules by 5.0 points");
    for (const f of [made([2.9, 1, 4]), made([5, -0.1, 9]), made([5, 4, 6], [280, 290]), made([-0.5, -2, 1])]) expect(finalSentence(f)).toContain("did not clearly beat");
    // The fourth bar: ahead in the worst shaken setting too.
    const shaky = finalSentence(made([5, 4, 6], [300, 290], -0.2));
    expect(shaky).toContain("did not clearly beat simple rules: +5.0 points");
    expect(shaky).toContain("With one growth number moved by a quarter, the gain was gone.");
    expect(finalSentence(made([5, 4, 6]))).not.toContain("moved by a quarter");
    expect(finalSentence(made([-2, -3, -1]))).toContain("did worse than simple rules, by 2.0 points");
    for (const f of [made([5, 4, 6]), made([1, 0, 2]), made([-2, -3, -1])]) {
      expect(finalSentence(f)).toContain("Separate light judge, same growth model.");
      expect(finalSentence(f)).not.toMatch(/independent|proven|first/i);
    }
  });

  it("refuses a file about other trees or other methods", () => {
    expect(() => finalSentence({ ...made([5, 4, 6]), trees: 80 })).toThrow(/240/);
    expect(() => finalSentence({ ...made([5, 4, 6]), a: "greedy" })).toThrow();
    expect(() => finalSentence(made([Number.NaN, 4, 6]))).toThrow();
    // Without the shaken run nobody can say who won.
    const { worst: _, ...unshaken } = made([5, 4, 6]);
    expect(() => finalSentence(unshaken as Final)).toThrow(/worst/);
  });
});
