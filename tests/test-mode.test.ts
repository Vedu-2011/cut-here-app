import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { headEveryShoot } from "../cli/plans.ts";
import type { Cut } from "../src/contract.ts";
import { isYoungWood, removedShare } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";
import { solve } from "../src/solver/index.ts";
import type { Answer } from "../src/solver/index.ts";
import { branches, mapOf, withAllBeyond } from "../src/view/branches.ts";
import { engine } from "../src/view/engine-port.ts";
import { look, makeCut, makeCuts, nextSummer, open } from "../src/view/game.ts";
import { MOST_SPOTS, decode, encode } from "../src/view/result-code.ts";
import type { Result } from "../src/view/result-code.ts";
import { simpleRules } from "../src/view/simple-rules.ts";
import { LIMIT, TEN, TenTrees, VERSION } from "../src/view/ten-trees.ts";
import type { Store } from "../src/view/ten-trees.ts";

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Made-up but repeatable numbers. */
const some = (n: number): Result => ({
  version: 2 + (n * 7) % 30,
  trees: Array.from({ length: 10 }, (_, i) => ({ score: (n * 37 + i * 53) % 101, spots: (n * 211 + i * 97) % 800, cut: (n * 5 + i * 7) % 26, cuts: (n * 11 + i * 17) % 15 })),
});

describe("the result code", () => {
  it("gives the same numbers back", () => {
    for (let n = 0; n < 200; n++) expect(decode(encode(some(n)))).toEqual(some(n));
    for (const tree of [{ score: 0, spots: 0, cut: 0, cuts: 0 }, { score: 100, spots: 799, cut: 25, cuts: 14 }]) {
      const r = { version: 31, trees: Array.from({ length: 10 }, () => tree) };
      expect(decode(encode(r))).toEqual(r);
      expect(encode(r).replaceAll("-", "")).toHaveLength(52);
    }
    // More than fits: the most the code can say.
    const many = { version: 2, trees: Array.from({ length: 10 }, () => ({ score: 50, spots: 5000, cut: 20, cuts: 40 })) };
    expect(decode(encode(many)).trees[9]).toEqual({ score: 50, spots: 799, cut: 20, cuts: 14 });
  });

  it("also holds on which trees the good answer was opened, in two characters more", () => {
    for (let n = 0; n < 1024; n++) {
      const r = { ...some(n), opened: Array.from({ length: 10 }, (_, i) => (n >> i) % 2 === 1) };
      expect(decode(encode(r))).toEqual(r);
      if (n === 0) expect(encode(r).replaceAll("-", "")).toHaveLength(54);
    }
    expect(() => encode({ ...some(1), opened: [true] })).toThrow();
    // Cut short by two, it isn't taken for a code from before the button.
    for (let n = 0; n < 1024; n++) {
      const code = encode({ ...some(n), opened: Array.from({ length: 10 }, (_, i) => (n >> i) % 2 === 1) }).replaceAll("-", "");
      const short = code.slice(0, -2);
      let read = null;
      try { read = decode(short); } catch { continue; }
      // One in 32 gets past a single check character. Even then the ten trees are right, and it says nothing about opening.
      expect(read).toEqual(some(n));
    }
  });

  it("refuses a code with any one character changed, and any two swapped unless they sit 31 apart", () => {
    for (let n = 0; n < 5; n++) for (const more of [{}, { opened: Array.from({ length: 10 }, (_, i) => i % (n + 1) === 0) }]) {
      const code = encode({ ...some(n), ...more }).replaceAll("-", "");
      for (let i = 0; i < code.length; i++) {
        for (const letter of LETTERS) {
          if (letter !== code[i]) expect(() => decode(code.slice(0, i) + letter + code.slice(i + 1)), `${code} ${i} ${letter}`).toThrow();
        }
        for (let j = i + 1; j < code.length; j++) {
          if (code[i] === code[j] || j - i === 31) continue;
          const c = [...code];
          [c[i], c[j]] = [c[j]!, c[i]!];
          expect(() => decode(c.join("")), `${code} ${i} ${j}`).toThrow();
        }
      }
    }
  });

  it("reads a code typed by hand, and refuses one that is too short or too long", () => {
    const code = encode(some(3));
    expect(decode(` ${code.toLowerCase().replaceAll("-", " ")}\n`)).toEqual(some(3));
    expect(decode(code.replaceAll("0", "O").replaceAll("1", "l"))).toEqual(some(3));
    expect(() => decode(code.slice(0, -1))).toThrow(/51 characters/);
    expect(() => decode(`${code}7`)).toThrow(/53 characters/);
    expect(() => decode("")).toThrow();
    expect(() => decode(code.replace(/.$/, "!"))).toThrow(/never used/);
  });

  it("knows a code from version 1 as old, and never as scores", () => {
    const old = "1S0B-31WC-3J0P-83S0-731C-G7GG-E82Z"; // made by version 1 of the page
    expect(() => decode(old)).toThrow(/OLD code, version 1/);
    expect(() => decode(old.replace("Z", "Y"))).toThrow(/damaged/);
    expect(() => encode({ ...some(1), version: 1 })).toThrow();
  });

  it("the script prints the scores, and fails on a damaged code", () => {
    const run = (code: string) => execFileSync("node", ["tools/decode-result.ts", code], { encoding: "utf8", stdio: "pipe" });
    const code = encode({ ...some(1), version: VERSION });
    const out = run(code);
    some(1).trees.forEach((t, i) => expect(out).toMatch(new RegExp(`tree +${i + 1} .*good light +${t.score}% +lit spots +${t.spots} +cut off +${t.cut}% +cuts ${t.cuts}\\b`)));
    expect(() => run(code.slice(0, -1) + (code.endsWith("7") ? "8" : "7"))).toThrow(/REJECTED/);
    // A code comes from somebody else. Signs that steer a terminal are not printed back.
    const steer = spawnSync("node", ["tools/decode-result.ts", `${code}\u001b[31m\u009b2J`], { encoding: "utf8" });
    expect(steer.stdout + steer.stderr).toContain(code);
    expect(steer.stdout + steer.stderr).not.toMatch(/[\u001b\u009b]/);
  });
});

describe("the ten trees", () => {
  it("are the easiest one, then 2 sparse, 4 medium and 3 dense, and none is a reserved tree", () => {
    expect(TEN.map((t) => t.group).join(" ")).toBe("medium sparse sparse medium medium medium medium dense dense dense");
    expect(new Set(TEN.map((t) => t.seed)).size).toBe(10);
    // Only the seeds are read here. No tree from this file is grown.
    const split = JSON.parse(readFileSync("bench/split.json", "utf8")) as Record<"practice" | "test", { seed: number; judgeSeeds: number[] }[]>;
    const reserved = new Set([...split.practice, ...split.test].flatMap((t) => [t.seed, ...t.judgeSeeds]));
    expect(reserved.size).toBeGreaterThan(1000);
    for (const { seed } of TEN) {
      expect(seed).toBeLessThan(1_000_000_000);
      expect(reserved.has(seed)).toBe(false);
    }
  });

  it("still score what they did when VERSION was set", { timeout: 20_000 }, () => {
    const now = TEN.map(({ seed, shape, years }) => {
      const first = open(engine, grow(seed, shape, years));
      const some = branches(first.tree).filter((b) => b.share < 0.08);
      // No cuts, one branch off, one shortened: regrowth after a cut counts too.
      return [first, makeCut(engine, first, { node: some[0]!.first, kind: "thin" }), makeCut(engine, first, { node: some[1]!.first, kind: "head" })]
        .map((m) => nextSummer(engine, m)).map((m) => `${(m.score.lit * 100).toFixed(1)}% of ${m.tree.nodes.length}`).join(", ");
    });
    // Different here? Then the trees or the light changed: raise VERSION in src/view/ten-trees.ts by one, then update this list.
    expect({ version: VERSION, now }).toMatchInlineSnapshot(`
      {
        "now": [
          "59.6% of 468, 61.2% of 435, 59.8% of 442",
          "61.6% of 939, 61.7% of 905, 60.6% of 906",
          "58.3% of 926, 63.3% of 867, 59.4% of 878",
          "71.4% of 595, 70.1% of 576, 72.2% of 583",
          "52.7% of 810, 53.4% of 763, 55.5% of 772",
          "61.3% of 619, 63.2% of 593, 59.7% of 604",
          "51.2% of 763, 50.1% of 726, 53.2% of 742",
          "47.7% of 804, 48.7% of 771, 46.9% of 785",
          "58.5% of 564, 57.8% of 529, 60.0% of 545",
          "57.6% of 522, 56.5% of 499, 61.1% of 506",
        ],
        "version": 3,
      }
    `);
  });

  it("leave room to improve, and a bad plan scores worse than no cuts on at least 7", { timeout: 20_000 }, () => {
    let worse = 0;
    for (const { seed, shape, years } of TEN) {
      const tree = grow(seed, shape, years);
      const after = (cuts: Cut[]) => look(engine, grow(engine.cut(tree, cuts), 1), 0).score;
      const none = after([]);
      expect(after(simpleRules(engine, tree, engine.light(tree))).lit - none.lit, String(seed)).toBeGreaterThanOrEqual(0.05);
      expect(none.spots).toBeLessThanOrEqual(MOST_SPOTS);
      if (none.lit - after(headEveryShoot(tree)).lit >= 0.03) worse++;
    }
    expect(worse).toBeGreaterThanOrEqual(7);
  });

  it("the simple rules never cut more than the limit, and always find something to cut", () => {
    for (const { seed, shape, years } of TEN) {
      const tree = grow(seed, shape, years);
      const cuts = simpleRules(engine, tree, engine.light(tree));
      expect(cuts.length).toBeGreaterThan(0);
      const cut = removedShare(tree, engine.cut(tree, cuts));
      expect(cut).toBeLessThanOrEqual(LIMIT);
      expect(cut).toBeGreaterThan(0.1);
    }
  });
});

describe("tree 1 is the easy one", () => {
  // Every usual branch (2% to 25% of the tree) of every tree, taken off alone.
  const played = TEN.map(({ seed, shape, years }) => {
    const winter = open(engine, grow(seed, shape, years));
    const usual = branches(winter.tree).filter((b) => b.share >= 0.02 && b.share <= 0.25);
    return { winter, usual: usual.map((b) => ({ ...b, summer: nextSummer(engine, makeCut(engine, winter, { node: b.first, kind: "thin" })) })) };
  });
  const good = played.map(({ usual }) => usual.filter((b) => b.summer.story!.helped));
  const part = good.map((g, i) => g.length / played[i]!.usual.length);

  it("a first cut helps there more often than on any other tree, and on about half its branches", () => {
    expect(part[0]).toBeGreaterThan(0.5);
    for (const p of part.slice(1)) expect(part[0]).toBeGreaterThan(p);
  });

  it("the branch that helps most is a shaded one", () => {
    const { winter } = played[0]!;
    const { byId } = mapOf(winter.tree);
    const sun = (ids: Iterable<number>) => {
      const young = [...ids].filter((id) => isYoungWood(winter.tree, byId.get(id)!));
      return young.reduce((sum, id) => sum + (winter.light.get(id) ?? 0), 0) / young.length;
    };
    const best = good[0]!.reduce((a, b) => (b.summer.score.lit > a.summer.score.lit ? b : a));
    expect(sun(withAllBeyond(winter.tree, best.first))).toBeLessThan(sun(byId.keys()));
  });

  it("the plan behind See one tree done well is the solver's own, finished, and passes the page's test", { timeout: 120_000 }, () => {
    const saved = JSON.parse(readFileSync("src/view/tree-one-plan.json", "utf8")) as Answer;
    const { winter } = played[0]!;
    expect(saved.finished).toBe(true);
    const answer = solve(winter.tree);
    expect(saved.cuts.map(({ node, kind, reason }) => ({ node, kind, reason }))).toEqual(answer.cuts.map(({ node, kind, reason }) => ({ node, kind, reason })));
    expect(saved.removed).toBeCloseTo(answer.removed, 6);
    const { story } = nextSummer(engine, makeCuts(engine, winter, saved.cuts));
    expect(story!.helped).toBe(true);
    expect(story!.verdict).toMatch(/^That helped/);
  });

  it("the end screen's number holds: about 1 in 4 of these cuts helps", () => {
    const rate = good.flat().length / played.flatMap((p) => p.usual).length;
    expect(Math.round(1 / rate)).toBe(4);
    expect(readFileSync("src/test.ts", "utf8")).toContain("only about 1 in 4 single cuts helps");
  });
});

describe("a round of ten", () => {
  const memory = (text: string | null = null): Store & { text: string | null } => ({
    text, read() { return this.text; }, write(t) { this.text = t; },
  });
  const cutOne = (game: TenTrees) => {
    const m = game.moments.at(-1)!;
    return makeCut(engine, m, { node: branches(m.tree).find((b) => b.share < 0.05 && b.share > 0)!.first, kind: "thin" });
  };

  it("comes back after a reload: in the middle of a tree, in summer, on the next tree and at the end", () => {
    const store = memory();
    let game = new TenTrees(engine, store);
    const cut = cutOne(game);
    game.keep(cut);
    game = new TenTrees(engine, store);
    expect(game.moments).toHaveLength(2);
    expect(game.moments.at(-1)!.tree).toEqual(cut.tree);
    const summer = nextSummer(engine, cut);
    game.keep(summer);
    game = new TenTrees(engine, store);
    expect(game.moments.at(-1)).toEqual(summer);

    game.next(summer, game.rules());
    game = new TenTrees(engine, store);
    expect(game.number).toBe(2);
    expect(game.moments).toHaveLength(1);
    expect(game.moments[0]!.tree.seed).toBe(TEN[1]!.seed);

    for (let i = 2; i <= 10; i++) game.next(nextSummer(engine, game.moments[0]!), { lit: 0.5, spots: 40, fruit: 1, cut: 0.2 });
    expect(game.finished).toBe(true);
    const again = new TenTrees(engine, store);
    expect(again.code).toBe(game.code);
    expect(decode(again.code)).toEqual({ version: VERSION, trees: game.done.map(({ score, spots, cut, cuts }) => ({ score, spots, cut, cuts })), opened: Array(10).fill(false) });
    expect(game.done[0]!.cuts).toBe(1);
    expect(game.done[0]!.cut).toBe(Math.round(cut.score.cut * 100));
    expect(game.done[0]!.spots).toBe(summer.score.spots);
    expect(game.done[0]!.none).toEqual({ score: Math.round(summer.uncutScore.lit * 100), spots: summer.uncutScore.spots });
    expect(game.done[1]).toMatchObject({ cuts: 0, cut: 0, rules: { score: 50, spots: 40 } });
  });

  it("counts the trees that helped, over a reload too, and can show tree 1 again with the cuts made on it", () => {
    const store = memory();
    let game = new TenTrees(engine, store);
    const winter = game.moments[0]!;
    const wins = branches(winter.tree).filter((b) => b.share >= 0.02 && b.share <= 0.25)
      .map((b) => nextSummer(engine, makeCut(engine, winter, { node: b.first, kind: "thin" }))).find((m) => m.story!.helped)!;
    game.next(wins, game.rules());
    expect(game.helped).toBe(1);
    game.next(nextSummer(engine, game.moments[0]!), game.rules());
    expect(game.helped).toBe(1);
    game = new TenTrees(engine, store);
    expect(game.helped).toBe(1);
    expect(game.done.map((d) => d.helped)).toEqual([true, false]);
    const [bare, cut, summer] = game.firstAgain();
    expect(bare!.tree).toEqual(winter.tree);
    expect(cut!.wounds).toHaveLength(1);
    expect(summer!.score).toEqual(wins.score);
    // Looking changes nothing.
    expect(game.number).toBe(3);

    // With no cuts on tree 1, or with saved cuts that don't fit it, it still opens.
    const saved = JSON.parse(store.text!);
    for (const first of [[], undefined, [{ node: 999999, kind: "thin" }]]) {
      const moments = new TenTrees(engine, memory(JSON.stringify({ ...saved, first }))).firstAgain();
      expect(moments.map((m) => m.phase)).toEqual(["winter", "summer"]);
    }
  });

  it("remembers for each tree if the good answer was opened, over a reload too, and a tab from before the button still loads", () => {
    const store = memory();
    let game = new TenTrees(engine, store);
    const summer = nextSummer(engine, cutOne(game));
    const before = { score: Math.round(summer.score.lit * 100), spots: summer.score.spots };
    game.keep(summer);
    expect(game.opened).toBe(false);
    game.opened = true;
    game.keep(summer);
    game = new TenTrees(engine, store);
    expect(game.opened).toBe(true);
    game.next(game.moments.at(-1)!, game.rules());
    expect(game.done[0]).toMatchObject({ ...before, opened: true });
    expect(game.opened).toBe(false);
    game = new TenTrees(engine, store);
    expect(game.opened).toBe(false);
    for (let i = 2; i <= 10; i++) game.next(nextSummer(engine, game.moments[0]!), { lit: 0.5, spots: 40, fruit: 1, cut: 0.2 });
    expect(decode(new TenTrees(engine, store).code).opened).toEqual([true, ...Array(9).fill(false)]);

    const old = JSON.parse(store.text!);
    delete old.opened;
    for (const d of old.done) delete d.opened;
    const from = new TenTrees(engine, memory(JSON.stringify(old)));
    expect(from.number).toBe(10);
    expect(decode(from.code).opened).toEqual(Array(10).fill(false));
  });

  it("starts at tree 1 when the tab holds nothing, junk, or an older version", () => {
    const old = JSON.stringify({ version: VERSION + 1, done: [{ score: 5, spots: 5, cut: 5, cuts: 1, none: { score: 5, spots: 5 }, rules: { score: 5, spots: 5 } }], cuts: [], seen: false });
    const good = old.replace(`${VERSION + 1}`, `${VERSION}`);
    expect(new TenTrees(engine, memory(good)).number).toBe(2);
    // What version 1 of the page kept.
    const first = JSON.stringify({ version: 1, done: [{ score: 5, cuts: 1, none: 5, rules: 5 }], cuts: [], seen: false });
    for (const text of [null, "", "{", "null", "7", "[]", old, good.replace("5", "500"), good.replace(`"rules":{"score":5`, `"rules":{"score":"5"`), first]) {
      expect(new TenTrees(engine, memory(text)).number, String(text)).toBe(1);
    }
    // Text where a cut belongs: the tree opens uncut, and the text is not saved again.
    let kept = JSON.stringify({ version: VERSION, done: [], cuts: [{ node: 5, kind: "<b>" }], first: [{ node: 5, kind: "thin", junk: "<b>" }], seen: true, more: "<b>" });
    const odd = new TenTrees(engine, { read: () => kept, write: (text) => void (kept = text) });
    expect(odd.moments).toHaveLength(1);
    odd.keep(odd.moments[0]!);
    expect(JSON.parse(kept)).toEqual({ version: VERSION, done: [], cuts: [], seen: false, opened: false, first: [{ node: 5, kind: "thin" }] });
    // Past the limit with a summer: the page can't make that. It opens in winter with the cuts still there, so Undo works.
    const { tree } = new TenTrees(engine, { read: () => null, write: () => {} }).moments[0]!;
    const big = branches(tree).map((b) => ({ node: b.first, kind: "thin" as const })).find((c) => removedShare(tree, engine.cut(tree, [c])) > LIMIT)!;
    const tooMuch = new TenTrees(engine, { read: () => JSON.stringify({ version: VERSION, done: [], cuts: [big], seen: true }), write: () => {} });
    expect(tooMuch.moments.map((m) => m.phase)).toEqual(["winter", "winter"]);
    const wrongCut = JSON.stringify({ version: VERSION, done: [], cuts: [{ node: 999999, kind: "thin" }], seen: true });
    expect(new TenTrees(engine, memory(wrongCut)).moments).toHaveLength(1);
  });
});
