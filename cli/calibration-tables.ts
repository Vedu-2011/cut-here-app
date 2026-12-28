/** Turns the files in docs/calibration/ into the tables of docs/CALIBRATION.md. Nothing here measures anything. */
import { readFileSync, writeFileSync } from "node:fs";
import type { Results } from "./calibrate.ts";

const DOC = new URL("../docs/CALIBRATION.md", import.meta.url);
const load = <K extends keyof Results>(job: K) =>
  JSON.parse(readFileSync(new URL(`../docs/calibration/${job}.json`, import.meta.url), "utf8")) as { about: { leaf: { leafAreaPerMeter: number }; steps: number[]; changes: string[] }; rows: Results[K] };

const here = (list: (number | null)[]) => list.filter((x) => x !== null);
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const pct = (x: number) => `${Math.round(100 * x)}%`;
const points = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(100 * x).toFixed(1)}`;
const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
/** Mean of paired gaps, and the 95% range of that mean. */
const gap = (list: number[]) => {
  const m = mean(list);
  const off = 1.96 * Math.sqrt(mean(list.map((x) => (x - m) ** 2)) / (list.length - 1));
  return { m, low: m - off, high: m + off };
};

/** The leaf amount where the dark share meets `dark`, read off between two steps. */
export function leafFor(dark = 0.29): number {
  const { about, rows } = load("leaf");
  const at = about.steps.map((_, i) => mean(rows.map((r) => r.zones[i]![2])));
  const i = at.findIndex((x) => x >= dark);
  return about.steps[i - 1]! + ((dark - at[i - 1]!) / (at[i]! - at[i - 1]!)) * (about.steps[i]! - about.steps[i - 1]!);
}

function leafTable(): string {
  const { about, rows } = load("leaf");
  return `${table(["Leaf area on a meter of young wood", "Bright (over 60%)", "Middle (30 to 60%)", "Dark (under 30%)"], [
    ["**Published: large apple tree, share of its leaf area (Vermont)**", "33%", "38%", "**29%**"],
    ...about.steps.flatMap((s, i) => (i % 2 ? [] : [[`${s.toFixed(2)} m²`, ...[0, 1, 2].map((z) => pct(mean(rows.map((r) => r.zones[i]![z]!))))]])),
  ])}\n\nThe dark share is 29% at **${leafFor().toFixed(3)} m²**, so the number used is **${about.leaf.leafAreaPerMeter} m²** per meter. ${rows.length} uncut practice trees, 256 rays.`;
}

function treeTable(): string {
  const { rows } = load("tree");
  type Key = Exclude<keyof (typeof rows)[number], "shape">;
  const row = (what: string, key: Key, show: (x: number) => string, published: string, range: [number, number] | null, note = "", some = rows) => {
    const all = here(some.map((r) => r[key]));
    const m = mean(all);
    return [what, `${show(m)} (${show(Math.min(...all))} to ${show(Math.max(...all))})`, published, range === null ? "nothing to compare" : m >= range[0] && m <= range[1] ? "inside" : "**outside**", note];
  };
  const eight = rows.filter((r) => r.years === 8), dense = rows.filter((r) => r.shape === "neglected");
  const m1 = (x: number) => x.toFixed(1), cm = (x: number) => `${x.toFixed(0)} cm`, m = (x: number) => `${x.toFixed(1)} m`;
  const uvm = "[Vermont](https://www.uvm.edu/d10-files/documents/2024-06/Lightinterceptionbyappletreecanopies.pdf)";
  const vt = "[Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html)";
  const aus = "[Middleton 2002](https://era.dpi.qld.gov.au/id/eprint/8115/1/page43.pdf)";
  return `${table(["What", "Ours: mean (lowest to highest)", "Published", "Our mean is", "Why, or what to know"], [
    row("Leaf area of the tree, m²", "leaves", m1, `2.5 to 57.1: 2.5 to 7.6 in [Penzel 2020](https://doi.org/10.31545/intagr/12754), table 2; 3.0 to 57.1 in ${aus}, table 5`, [2.5, 57.1], `${rows.filter((r) => r.leaves < 2.5).length} of our ${rows.length} trees are below it, all 6 or 7 years old.`),
    row("Leaf area over the ground it covers", "lai", m1, `0.5 to 3.8 (${aus}, tables 3 to 5)`, [0.48, 3.78], "Not the same ground: theirs is the tree's whole plot, gaps included. Ours is only under the tree. Over a plot ours would be lower."),
    row("Leaves on wood 2 and 3 years old", "olderLeaf", pct, "30 to 60% on spurs ([Atay 2022](http://doi.org/10.16882/HortiS.1067242), p. 1, quoting Van den Ende 2018)", [0.3, 0.6], "We have no spurs. Older young wood stands in for them. Nobody set this one."),
    row("New shoot, mean length", "newShoot", cm, "15 to 21 cm ([Stephan 2007](https://pmc.ncbi.nlm.nih.gov/articles/PMC3244342/), long shoots)", [14.97, 21.11]),
    row("Height at 8 years", "height", m, `4.5 to 4.6 m (${vt}, table 1, 8-year-old Delicious)`, [4.45, 4.6], "Ours are small trees, more like the 3.0 m ones in Middleton 2002. The growth numbers were set before this check, and were left as they were.", eight),
    row("Width at 8 years", "spread", m, `4.4 to 4.9 m (${vt}, table 1)`, [4.42, 4.88], "Same reason. Ours is the width of a circle with the same ground.", eight),
    row("Leaves in bright light (over 60%)", "bright", pct, `33% (${uvm}, p. 5)`, [0.31, 0.35], "One leaf number can't fit all three zones. Our trees have a thinner bright rim."),
    row("Leaves in middle light", "half", pct, `38% (${uvm}, p. 5)`, [0.36, 0.4], "The other side of the same miss."),
    row("Leaves in the dark (under 30%)", "dark", pct, `29% (${uvm}, p. 5); about a third of the tree (${vt}, figure 1)`, [0.27, 0.34], "Set on 80 other trees to be 29%, so this row only shows that it carries over. Vermont's p. 6 gives less shade in small trees: 24% at 5 m, 12% at 4 m, 1.6% at 2.5 m. Next to those ours is too dark."),
    row("Light 2 feet (0.6 m) in from the edge, a third of the way up", "in2", pct, `78 to 99% (${uvm}, p. 13 to 19)`, [0.78, 0.99], `Ours gets dark faster at the rim. Our trees are smaller and hold their leaves closer together. ${here(rows.map((r) => r.in2)).length} trees are that wide.`),
    row("Light 4 feet (1.2 m) in, same height", "in4", pct, `20% in an unpruned standard tree, 48% on M26, 92 to 98% in a slender spindle (${uvm}, p. 13 to 19)`, [0.2, 0.98], `Only ${here(rows.map((r) => r.in4)).length} trees are that wide.`),
    row("Light beside the trunk, half way up", "center", pct, "No number was found for a tree this small", null, "Vermont has 3 to 90% at 6 feet in, by tree. Ours aren't 6 feet deep."),
    row("Light at the lowest fifth of the leaves", "low", pct, `3 to 78% through the lower part of an unpruned standard tree (${uvm}, p. 19)`, [0.03, 0.78], "A very wide range, so an easy one."),
  ])}\n\n${rows.length} uncut trees, seeds 10000 to 10199, 6 to 10 years old, 50 of each shape. None of them was used to set the leaf number.\n\nThe dense ones only, the ${dense.length} neglected trees: leaf area over ground ${mean(dense.map((r) => r.lai)).toFixed(1)}, ${pct(mean(dense.map((r) => r.dark)))} of the leaves in the dark, ${pct(mean(dense.map((r) => r.center)))} of full sun beside the trunk, ${pct(mean(dense.map((r) => r.low)))} at the lowest fifth.`;
}

function rulesTable(): string {
  const { rows } = load("rules");
  type Key = keyof (typeof rows)[number];
  const col = (k: Key) => here(rows.map((r) => r[k]));
  const m = (k: Key) => mean(col(k));
  const both = (a: Key, b: Key, is: (x: number, y: number) => boolean) => {
    const pairs = rows.filter((r) => r[a] !== null && r[b] !== null);
    return `${pairs.filter((r) => is(r[a]!, r[b]!)).length} of ${pairs.length}`;
  };
  const up = (k: Key) => `${col(k).filter((x) => x > 0).length} of ${rows.length}`;
  const two = (x: number) => x.toFixed(2).replace("-", "−");
  const link = (k: Key, held: Key, what: string) => `They go together at ${two(m(held))} with ${what} held equal (1 is always, 0 is not at all). ${two(m(k))} without that`;
  const a = "[UMass, training](https://www.umass.edu/agriculture-food-environment/fruit/fact-sheets/fr-h-2-2020-apple-tree-training-pruning)";
  const b = "[UMass, shoot growth](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/pruning-fruit-trees-rules-of-shoot-growth)";
  const vt = "[Virginia Tech](https://pubs.ext.vt.edu/422/422-021/422-021.html)";
  const strong = m("headStrong");
  return table(["Rule", "Source", "What our trees do", "Trees where it holds", "Match", "Written into the code?"], [
    ["1. A heading cut makes the 3 to 4 buds below it grow hard", a, `${strong.toFixed(1)} strong shoots (15 cm or more) below the cut, ${m("uncutStrong").toFixed(1)} without it. The weaker buds under those open too, ${m("headShoots").toFixed(1)} in all`, both("headStrong", "uncutStrong", (x, y) => x > y), strong >= 3 && strong <= 4.05 ? "yes" : "partly", "yes"],
    ["2. A thinning cut wakes less than a heading cut", vt, `${m("thinCm").toFixed(0)} cm of new wood starts by a thinning cut, ${m("uncutThinCm").toFixed(0)} cm in the same spot without it. ${m("headCm").toFixed(0)} cm below a heading cut, ${m("uncutHeadCm").toFixed(0)} cm without it`, both("thinCm", "headCm", (x, y) => x < y), "yes", "no"],
    ["3. Steeper wood grows more", b, link("steep", "steepOnly", "height"), up("steepOnly"), "yes", "yes"],
    ["4. Higher wood grows more", b, link("high", "highOnly", "steepness"), up("highOnly"), "yes", "no"],
    ["5. Thicker branches grow more", b, link("thick", "thickOnly", "the number of tips"), up("thickOnly"), "yes", "no"],
    ["6. Branches closer to the trunk grow more", b, `${link("near", "nearOnly", "steepness")}. So it is the other way round`, up("nearOnly"), "**no**", "no"],
    ["7. Harder pruning gives a smaller tree", b, `With a quarter off, ${pct(m("hard"))} of the uncut tree's wood after 3 summers`, `${col("hard").filter((x) => x < 1).length} of ${rows.length}`, "yes", "no"],
  ]);
}

const NAMES = ["no cuts", "random", "simple rule", "head everything"];
function sensitivityTable(): string {
  const { about, rows } = load("sensitivity");
  const line = (name: string, list: number[][][]) => {
    const share = NAMES.map((_, p) => mean(list.map((r) => r[p]![0]!)));
    const order = NAMES.map((_, p) => p).sort((x, y) => share[y]! - share[x]!);
    return { name, share, order, list, simple: gap(list.map((r) => r[2]![0]! - r[1]![0]!)), none: gap(list.map((r) => r[1]![0]! - r[0]![0]!)), lit: NAMES.map((_, p) => mean(list.map((r) => r[p]![1]!))) };
  };
  const small = rows.filter((r) => r.next.every((x) => x !== null));
  const all = [...about.changes.map((name, i) => line(name, rows.map((r) => r.next[i]!).filter((x) => x !== null))), line(`as set, the ${small.length} trees of the guess rows`, small.map((r) => r.next[0]!)), line("as set, after 3 summers", rows.map((r) => r.third))];
  const base = all[0]!;
  const same = (l: (typeof all)[number]) => l.order.join() === base.order.join();
  const g = (x: ReturnType<typeof gap>) => `${points(x.m)} (${points(x.low)} to ${points(x.high)})`;
  const out = table(["What was moved", "No cuts", "Random", "Simple rule", "Head everything", "Simple rule against random, points", "Order"], all.map((l) => [
    l.name, ...l.share.map((x) => `${(100 * x).toFixed(1)}%`), g(l.simple), same(l) ? "same" : `**changes:** ${l.order.map((p) => NAMES[p]).join(", ")}`,
  ]));
  const flips = all.filter((l) => !same(l));
  return `${out}\n\nOrder as set, best first: ${base.order.map((p) => NAMES[p]).join(", ")}. It changes in ${flips.length} of the other ${all.length - 1} rows. Lit pieces per tree as set: ${NAMES.map((n, p) => `${n} ${Math.round(base.lit[p]!)}`).join(", ")}. Wood taken off: ${NAMES.map((n, p) => `${n} ${pct(mean(rows.map((r) => r.off[p]!)))}`).join(", ")}. The most in one tree is ${pct(Math.max(...rows.flatMap((r) => r.off)))}. ${rows.length} trees, and the first ${small.length} of them for the guesses. In brackets: 95% range of the mean.`;
}

function cutsTable(): string {
  const { rows } = load("cuts");
  const five = rows.slice(0, 5);
  const change = (list: typeof rows, plan: "good" | "small" | "bad", when: "now" | "next" | "fewer", what: "light" | "share" | "lit") =>
    here(list.map((r) => (r[plan] ? r[plan][when][what] - r.none[when][what] : null)));
  const line = (name: string, plan: "good" | "small" | "bad") => [five, rows].map((list, i) => [
    i ? `the same, all ${list.length} trees` : `${name}, the 5 trees on the page`, pct(mean(here(list.map((r) => r[plan]?.off ?? null)))),
    points(mean(change(list, plan, "now", "share"))), points(mean(change(list, plan, "next", "light"))), points(mean(change(list, plan, "next", "share"))),
    `${change(list, plan, "next", "share").filter((x) => x > 0).length} of ${list.length}`, mean(change(list, plan, "next", "lit")).toFixed(0).replace("-", "−"),
  ]);
  const none = (list: typeof rows, when: "now" | "next" | "fewer") => `${pct(mean(list.map((r) => r.none[when].share)))}`;
  return `${table(["Cut", "Wood taken off", "Lit share that winter, points", "Mean light next summer, points", "**Lit share next summer, points**", "Trees where it went up", "Lit pieces next summer"], [
    ...line("One good thinning cut", "good"), ...line("One bad heading cut", "bad"), ...line("One tiny thinning cut", "small"),
  ])}\n\nEverything is against the same tree with no cut. With no cut, the lit share goes from ${none(five, "now")} to ${none(five, "next")} on the page's 5 trees, and from ${none(rows, "now")} to ${none(rows, "next")} on all ${rows.length}.\n\nThe same with fewer leaves, 0.15 m² on a meter, which fits Vermont's shade for small trees, all ${rows.length} trees: no cut ${none(rows, "fewer")} lit next summer, good thinning cut ${points(mean(change(rows, "good", "fewer", "share")))} points, bad heading cut ${points(mean(change(rows, "bad", "fewer", "share")))}.`;
}

export function writeTables(): void {
  let doc = readFileSync(DOC, "utf8");
  for (const [name, make] of Object.entries({ leaf: leafTable, tree: treeTable, rules: rulesTable, sensitivity: sensitivityTable, cuts: cutsTable })) {
    const start = `<!-- ${name}: written by cli/calibrate.ts -->`, end = `<!-- end ${name} -->`;
    const a = doc.indexOf(start), b = doc.indexOf(end);
    if (a < 0 || b < 0) throw new Error(`docs/CALIBRATION.md has no place for the table "${name}"`);
    doc = `${doc.slice(0, a + start.length)}\n${make()}\n${doc.slice(b)}`;
  }
  writeFileSync(DOC, doc);
}
