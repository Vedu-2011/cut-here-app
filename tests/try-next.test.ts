import { describe, expect, it } from "vitest";
import { grow } from "../src/engine/index.ts";
import { branches, shortenPoint } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { makeCut, nextSummer, open } from "../src/view/game.ts";
import type { Moment } from "../src/view/game.ts";
import { TEN } from "../src/view/ten-trees.ts";
import { resultWords, tryNext } from "../src/view/try-next.ts";

const run = (winter: Moment, summer: Moment) => {
  const work = tryNext(engine, winter, summer);
  for (;;) {
    const s = work.next();
    if (s.done) return s.value;
  }
};
const thin = (m: Moment, first: number) => makeCut(engine, m, { node: first, kind: "thin" });

// Four plays on each of the ten trees: nothing, one branch, three branches, one shortened.
const plays = TEN.flatMap(({ seed, shape, years }, i) => {
  const fresh = open(engine, grow(seed, shape, years));
  const some = branches(fresh.tree).filter((b) => b.share > 0.02 && b.share < 0.1);
  const three = [some[1]!, some[2]!, some.at(-1)!].reduce((m, b) => (m.tree.nodes.some((n) => n.id === b.first) ? thin(m, b.first) : m), fresh);
  const short = makeCut(engine, fresh, { node: shortenPoint(fresh.tree, some[0]!.first, -1)!, kind: "head" });
  return [fresh, thin(fresh, some[0]!.first), three, short].map((winter, k) => ({ name: `tree ${i + 1}, play ${k + 1}`, winter, summer: nextSummer(engine, winter) }));
});

describe("the words after each tree on /test", () => {
  it("give both numbers against no cuts, and they add up with the table", () => {
    for (const { name, winter, summer } of plays) {
      const text = resultWords(summer);
      if (winter.wounds.length === 0) {
        expect(text, name).toBe("You cut nothing, so both numbers are the same as with no cuts.");
        continue;
      }
      const light = Math.round(summer.score.lit * 100) - Math.round(summer.uncutScore.lit * 100);
      const spots = summer.score.spots - summer.uncutScore.spots;
      const said = /^Compared with no cuts, good light is (the same|up less than a point|up \d+ points?|down \d+ points?) and lit spots are (the same|up \d+|down \d+)\./.exec(text);
      expect(said, `${name}: ${text}`).not.toBeNull();
      const number = (words: string) => (words === "the same" ? 0 : Number(/\d+/.exec(words)![0]) * (words.startsWith("up") ? 1 : -1));
      if (said![1] !== "up less than a point") expect(number(said![1]!), name).toBe(light);
      expect(number(said![2]!), name).toBe(spots);
      // A tree that doesn't count always says why, and one that counts never says it doesn't.
      expect(/To count,|so not yet/.test(text), `${name}: ${text}`).toBe(!summer.story!.helped);
    }
  });

  it("the win on the page is the old test, word for word", () => {
    for (const { name, summer } of plays) expect(summer.story!.helped, name).toBe(summer.story!.verdict.startsWith("That helped"));
    expect(plays.some((p) => p.summer.story!.helped)).toBe(true);
    expect(plays.some((p) => !p.summer.story!.helped)).toBe(true);
  });

  it("a branch it points at would really have helped, and the number it names is the one that comes out", { timeout: 60_000 }, () => {
    let pointed = 0;
    for (const { name, winter, summer } of plays) {
      const hint = run(winter, summer);
      expect(hint.text.length, name).toBeGreaterThan(20);
      expect(hint.text.length, name).toBeLessThan(190);
      if (!hint.pin?.branch) continue;
      pointed++;
      const first = [...hint.pin.branch].find((id) => !hint.pin!.branch!.has(winter.tree.nodes.find((n) => n.id === id)!.parent!))!;
      const after = nextSummer(engine, thin(winter, first));
      expect(after.story!.helped, `${name}: ${hint.text}`).toBe(true);
      expect(after.score.cut, name).toBeLessThanOrEqual(0.25);
      expect(hint.text, name).toContain(`${Math.round(after.score.lit * 100)}%, not ${Math.round(summer.score.lit * 100)}%`);
    }
    expect(pointed).toBeGreaterThan(5);
  });

  it("only says Remove instead of Shorten when that passes the page's own test, and never counts none or one as many", { timeout: 120_000 }, () => {
    let instead = 0, none = 0, less = 0;
    TEN.forEach(({ seed, shape, years }, i) => {
      const fresh = open(engine, grow(seed, shape, years));
      const tries = branches(fresh.tree).filter((b) => i > 7 && b.share > 0.012 && b.share < 0.25);
      for (const b of tries) {
        const at = shortenPoint(fresh.tree, b.first, -1);
        if (at === null) continue;
        const winter = makeCut(engine, fresh, { node: at, kind: "head" });
        if (winter.score.cut > 0.25) continue;
        const name = `tree ${i + 1}, branch ${b.first}`;
        const { text } = run(winter, nextSummer(engine, winter));
        if (!text.startsWith("Try next: Remove instead")) continue;
        instead++;
        const removed = nextSummer(engine, thin(fresh, b.first));
        expect(removed.story!.helped, `${name}: ${text}`).toBe(true);
        expect(text, name).toContain(`would be ${Math.round(removed.score.lit * 100)}%`);
      }
      // As much as goes under the limit: there is nothing left to try.
      let full = fresh;
      for (const b of branches(fresh.tree)) {
        if (!full.tree.nodes.some((n) => n.id === b.first)) continue;
        const next = thin(full, b.first);
        if (next.score.cut <= 0.25) full = next;
      }
      const summer = nextSummer(engine, full);
      const { text } = run(full, summer);
      if (text.startsWith("Try next: one cut less.")) {
        less++;
        // Play it again without each cut in turn: one of them gives these very numbers, and passes.
        const [, lit, spots] = /: (\d+)% in good light and (\d+) lit spots\.$/.exec(text)!;
        const cuts = full.tree.pastCuts;
        expect(cuts.some((c) => {
          const m = cuts.filter((o) => o !== c).reduce((w, { node }) => (w.tree.nodes.some((n) => n.id === node) ? thin(w, node) : w), fresh);
          const s = nextSummer(engine, m);
          return s.story!.helped && Math.round(s.score.lit * 100) === Number(lit) && s.score.spots === Number(spots);
        }), `tree ${i + 1}: ${text}`).toBe(true);
      }
      expect(text, `tree ${i + 1}`).not.toMatch(/of (no|0|one) more cuts tried/i);
      if (text.includes("would go over the 25% limit")) none++;
    });
    expect(instead).toBeGreaterThan(0);
    expect(none + less).toBeGreaterThan(0);
  });

  it("says the same for the same tree and cuts", () => {
    const { winter, summer } = plays[1]!;
    expect(run(winter, summer).text).toBe(run(winter, summer).text);
  });
});
