/**
 * How long one cut, one summer and the light take, on a phone browser slowed down 4 times, and trees per second in Node.
 *   node cli/speed.ts
 */
import { chromium, devices } from "@playwright/test";
import { build } from "vite";
import { cut, grow, regrow } from "../src/engine/index.ts";
import { light } from "../src/engine/light.ts";
import { marks } from "../src/engine/marks.ts";
import { fruit, score } from "../src/engine/score.ts";
import { SHAPES } from "../src/contract.ts";
import type { Shape } from "../src/contract.ts";

const inPage = { SHAPES, cut, grow, regrow, light, marks, fruit, score };

/** Runs in Node and in the page. Times in milliseconds: the middle one of all runs, and the slowest 1 in 20. */
function measure(engine: typeof inPage, shape: Shape, years: number, seeds: number) {
  const { cut, grow, regrow, light, fruit, score } = engine;
  const times: number[] = [];
  let branches = 0, pieces = 0;
  for (let seed = 0; seed < seeds; seed++) {
    const tree = grow(seed, shape, years);
    const sides = tree.nodes.filter((n) => n.axis === "side" && n.alive);
    branches += sides.length / seeds;
    pieces += tree.nodes.length / seeds;
    for (let k = 0; k < 3; k++) {
      const start = performance.now();
      const next = regrow(cut(tree, sides[(k * 7) % sides.length]!.id, "thin"), { seed, years: 1 });
      const sun = light(next);
      score(next, sun);
      fruit(next, sun);
      times.push(performance.now() - start);
    }
  }
  times.sort((a, b) => a - b);
  return { shape, years, branches: Math.round(branches), pieces: Math.round(pieces), middle: times[times.length >> 1]!, slow: times[Math.floor(times.length * 0.95)]! };
}

const out = await build({
  configFile: false, logLevel: "error",
  build: { write: false, lib: { entry: "cli/speed-page.ts", formats: ["iife"], name: "CutHere" } },
});
const code = (Array.isArray(out) ? out[0]! : (out as { output: object[] })).output.map((o) => ("code" in o ? o.code : "")).join("");
const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext(devices["Pixel 7"])).newPage();
await page.addScriptTag({ content: code });
await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
const show = (where: string, r: ReturnType<typeof measure>) =>
  console.log(`${where} | ${r.shape}, year ${r.years} | ${r.branches} branches | ${r.pieces} pieces | ${r.middle.toFixed(0)} ms | ${r.slow.toFixed(0)} ms`);
console.log("where | tree | side branches | pieces | middle | slowest 1 in 20");
for (const years of [6, 7, 8, 9]) {
  for (const shape of ["one-trunk", "neglected"] as const) {
    show("phone, 4x slower", await page.evaluate(`(${measure.toString()})(CutHere, "${shape}", ${years}, 6)`));
  }
}
await browser.close();
for (const years of [6, 8, 10]) show("Node", measure(inPage, "neglected", years, 6));

for (const years of [6, 8, 10]) {
  let trees = 0;
  const start = performance.now();
  while (performance.now() - start < 3000) {
    const t = regrow(grow(trees % 40, SHAPES[trees % 4]!, years), { seed: 1, years: 1 });
    score(t);
    trees++;
  }
  console.log(`Node: ${(trees / ((performance.now() - start) / 1000)).toFixed(1)} trees per second, grown ${years} years from seed, one more summer, and scored`);
}
