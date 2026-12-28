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
      const said = /^Next to no cuts, good light is (the same|up less than a point|up \d+ points?|down \d+ points?) and lit spots are (the same|up \d+|down \d+)\./.exec(text);
      expect(said, `${name}: ${text}`).not.toBeNull();
      const number = (words: string) => (words === "the same" ? 0 : Number(/\d+/.exec(words)![0]) * (words.startsWith("up") ? 1 : -1));
      if (said![1] !== "up less than a point") expect(number(said![1]!), name).toBe(light);
      expect(number(said![2]!), name).toBe(spots);
      // A tree that doesn't count always says why, and one that counts never says it doesn't.
      expect(/To count,|doesn't count yet/.test(text), `${name}: ${text}`).toBe(!summer.story!.helped);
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
      if (!hint.pin) continue;
      pointed++;
      const first = [...hint.pin.branch].find((id) => !hint.pin!.branch.has(winter.tree.nodes.find((n) => n.id === id)!.parent!))!;
      const after = nextSummer(engine, thin(winter, first));
      expect(after.story!.helped, `${name}: ${hint.text}`).toBe(true);
      expect(after.score.cut, name).toBeLessThanOrEqual(0.25);
      expect(hint.text, name).toContain(`${Math.round(after.score.lit * 100)}%, not ${Math.round(summer.score.lit * 100)}%`);
    }
    expect(pointed).toBeGreaterThan(5);
  });

  it("says the same for the same tree and cuts", () => {
    const { winter, summer } = plays[1]!;
    expect(run(winter, summer).text).toBe(run(winter, summer).text);
  });
});
