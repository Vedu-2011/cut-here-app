import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { removedShare } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { allFigures, figures, fillFigures, finalFigures, finalSentence, missFigures, readFinal } from "../src/figures.ts";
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
    for (const name of PAGES) expect(fillFigures(page(name), allFigures(), null), name).not.toContain("{{");
    expect(() => fillFigures("{{nope}}", figures(), null)).toThrow(/nope/);
  });

  it("the fixed words stand beside the result on both pages", () => {
    for (const name of ["index.html", "test.html"]) {
      expect(page(name)).toContain("This is one good way to cut it, by this model's score. After three summers with no more pruning its lead is gone.");
    }
  });
});

describe("the slot for the final result", () => {
  const real = readFinal()!;
  /** The real file with something changed in it. */
  const but = (change: (f: Final) => void): Final => {
    const f = structuredClone(real);
    change(f);
    return f;
  };

  it("is empty in the pages themselves, and stands once on the first screen and once on the method page", () => {
    for (const name of PAGES) {
      const slots = page(name).match(/<p id="final"[^>]* hidden><!-- final:start --><!-- final:end -->/g) ?? [];
      expect(slots, name).toHaveLength(name === "index.html" || name === "method.html" ? 1 : 0);
    }
  });

  it("anything typed into it stops the build, with or without a saved result", () => {
    for (const typed of ["6.1", "It won.", " "]) for (const html of [
      page("index.html").replace("<!-- final:start --><!-- final:end -->", `<!-- final:start -->${typed}<!-- final:end -->`),
      page("index.html").replace("<!-- final:end -->", `<!-- final:end -->${typed}`),
    ]) {
      expect(html).not.toBe(page("index.html"));
      expect(() => fillFigures(html, allFigures(), null)).toThrow(/slot/);
      expect(() => fillFigures(html, allFigures(), real)).toThrow(/slot/);
    }
    const bare = page("index.html").replace(' hidden><!-- final:start --><!-- final:end -->', ">On 240 trees it won by 6.1 points.");
    expect(() => fillFigures(bare, allFigures(), null)).toThrow(/slot/);
  });

  it("says the file's own sentence, and links to the test behind it", () => {
    expect(readFinal("bench/no-such-file.json")).toBeNull();
    expect(finalSentence(real)).toBe(real.sentence);
    expect(readFileSync("docs/RESULT.md", "utf8")).toContain(`> ${real.sentence}`);
    const first = fillFigures(page("index.html"), allFigures(), real);
    expect(first).toContain(`<p id="final" class="small-print">${real.sentence} Computer-grown trees, one summer later. <a href="/method#the-test" target="_blank">How it was tested</a></p>`);
    const method = fillFigures(page("method.html"), allFigures(), real);
    expect(method).toContain(`<p id="final">${real.sentence}</p>`);
    expect(method).toContain('id="the-test"');
    // Without a result the slot stays shut, link and all.
    expect(fillFigures(page("index.html"), allFigures(), null)).toMatch(/<p id="final"[^>]* hidden>/);
  });

  it("refuses a file about other trees, a bar that failed, or a sentence that doesn't fit its numbers", () => {
    expect(() => finalSentence(but((f) => { f.trees = 80; }))).toThrow(/240/);
    expect(() => finalSentence(but((f) => { f.set = "practice"; }))).toThrow(/240/);
    expect(() => finalSentence(but((f) => { f.holds = false; }))).toThrow(/bars/);
    expect(() => finalSentence(but((f) => { f.bars[3]!.pass = false; }))).toThrow(/bars/);
    expect(() => finalSentence(but((f) => { f.bars.pop(); }))).toThrow(/bars/);
    expect(() => finalSentence(but((f) => { f.methods.solver.share30.mean = 76; }))).toThrow(/numbers/);
    expect(() => finalSentence(but((f) => { f.sentence += " It won."; }))).toThrow(/numbers/);
  });

  it("stops the build when a number would make the words around it untrue", () => {
    for (const change of [
      (f: Final) => { f.threeSummers.solverMinus.rule.share30.high = 0.1; },
      (f: Final) => { f.threeSummers.solverMinus.random.share30.high = 0.1; },
      (f: Final) => { f.methods.none.lit30.mean = 340; },
      (f: Final) => { f.solverMinus["greedy-any"].share30.gain = -0.1; },
      (f: Final) => { f.solverMinus.quick.share30.low = -0.1; },
      (f: Final) => { f.solverMinus["plain-ai"].share30.low = Number.NaN; },
    ]) expect(() => finalFigures(but(change))).toThrow(/changed sides/);
  });

  it("every number of the test is the one in docs/RESULT.md", () => {
    const text = readFileSync("docs/RESULT.md", "utf8"), n = finalFigures(real);
    const [now, later] = [text.slice(text.indexOf("## Every method")), text.slice(text.indexOf("**1. Three summers later"))];
    const cells = (from: string, name: string) => from.split("\n").find((l) => l.startsWith(`| ${name} |`))!.split("|").map((c) => c.trim());
    const share = (from: string, name: string) => cells(from, name)[2]!.split(" ")[0];
    const lit = (name: string) => cells(now, name)[4];
    expect([n["test-solver"], n["test-ai"], n["test-quick"]]).toEqual([share(now, "**Solver**"), share(now, "Plain AI"), share(now, "Solver, phone setting")]);
    expect([n["test-solver-lit"], n["test-rule-lit"], n["test-none-lit"]]).toEqual([lit("**Solver**"), lit("Simple rule"), lit("No cuts")]);
    expect([n["test-solver-later"], n["test-rule-later"]]).toEqual([share(later, "**Solver**"), share(later, "Simple rule")]);
    expect(n["test-random-later"]).toBe(share(later, "Random cuts"));
    expect(n["test-none"]).toBe(share(now, "No cuts"));
    expect([n["test-solver-20"], n["test-rule-20"]]).toEqual([cells(now, "**Solver**")[3]!.split(" ")[0], cells(now, "Simple rule")[3]!.split(" ")[0]]);
    expect(text).toContain(`greedy makes ${n["test-any-cuts"]} cuts per tree on living branches, against ${n["test-solver-cuts"]}. The solver minus that greedy: +${n["test-any-behind"]} (`);
    expect(text).toMatch(new RegExp(`the whole 95% interval is above 0 \\| \\+${n["test-gain-low"]!.slice(0, 3)}\\d* to \\+${n["test-gain-high"]!.slice(0, 3)}`));
    for (const name of ["Random cuts", "Simple rule", "Plain AI", "Best greedy, 12 cuts", "Best greedy, no cut limit", "Solver, phone setting", "**Solver**"]) {
      const wood = Number.parseFloat(cells(now, name)[6]!);
      expect(wood).toBeGreaterThanOrEqual(Number(n["test-wood-low"]));
      expect(wood).toBeLessThanOrEqual(Number(n["test-wood-high"]));
    }
  });

  it("what the growth model misses is counted in docs/CALIBRATION.md", () => {
    expect(missFigures()).toEqual({ "miss-out": "5", "miss-checks": "12", "leaf-gain": "5.2", "leaf-gain-fewer": "3.7", "leaf-gain-half": "1.6" });
    expect(readFileSync("docs/CALIBRATION.md", "utf8")).toContain("Twelve whole-tree checks have a published range. Seven fall inside, five outside.");
    expect(() => missFigures("nothing here")).toThrow(/no table/);
  });

  it("the section says every limit, types no result by hand, and never says too much", () => {
    const html = page("method.html");
    const section = html.slice(html.indexOf('<h2 id="the-test">'), html.indexOf('<h2 id="tried">'));
    for (const key of Object.keys(finalFigures(real))) if (key !== "test-solver") expect(section, key).toContain(`{{${key}}}`);
    for (const key of Object.keys(missFigures())) expect(section, key).toContain(`{{${key}}}`);
    const typed = section.replace(/\{\{[^}]*\}\}|<!--[\s\S]*?-->|<[^>]*>/g, "").match(/\d[\d.]*/g);
    expect(typed).toEqual(["95", "20", "30", "200"]);
    for (const tag of ["frozen-plan", "frozen-result"]) expect(section).toContain(`https://github.com/Vedu-2011/cut-here-app/tree/${tag}"`);
    expect(section).toContain("separate light judge, same growth model");
    for (const name of PAGES) expect(fillFigures(page(name), allFigures(), real), name).not.toMatch(/\bindependent|proven|expert approved/i);
  });

  it("the phone's weaker plan is said beside the fixed sentence on both pages, and hidden until a phone made it", () => {
    for (const name of ["index.html", "test.html"]) expect(page(name)).toContain('<p id="good-phone" hidden>Phones get this quicker, slightly weaker plan. In the test, with time to finish, it left {{test-quick}}% in good light, not {{test-solver}}%.</p>');
  });
});
