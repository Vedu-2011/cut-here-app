/**
 * The solver in a real browser: how long it takes on a phone slowed down 4 times, whether the page keeps moving while the
 * worker runs, whether the browser finds the same plan as Node, and whether cancel ends the worker.
 *
 *   node cli/solver-phone.ts [OUT.json]
 *
 * A browser can slow down a page but not a worker. So the times come from the worker's own loop (run.ts) on a slowed page,
 * and the freezing is measured with the real worker.
 */
import { writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";
import { createServer } from "vite";
import type * as Engine from "../src/engine/index.ts";
import { grow } from "../src/engine/index.ts";
import type * as Client from "../src/solver/client.ts";
import type * as Solver from "../src/solver/index.ts";
import { BUDGET, EFFORTS, solve } from "../src/solver/index.ts";
import type * as Run from "../src/solver/run.ts";

const SLOWER = 4, LIMIT = 5000;
const TREES = [["open-center", 6], ["one-trunk", 7], ["neglected", 7], ["leaning", 8], ["neglected", 9], ["leaning", 10]] as const;
const port = Number(process.env.PORT ?? 3410);
const server = await createServer({ logLevel: "error", server: { host: "127.0.0.1", port, strictPort: true, watch: null } });
await server.listen();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext(devices["Pixel 7"]);
const page = await context.newPage();
page.on("pageerror", (e) => {
  throw e;
});
await page.goto(`http://127.0.0.1:${port}/`);
const cdp = await context.newCDPSession(page);

const rows = [];
let same = true;
for (const [shape, years] of TREES) {
  const seed = 77;
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  const worker = await page.evaluate(async ({ seed, shape, years }) => {
    const [client, engine] = ["/src/solver/client.ts", "/src/engine/index.ts"];
    const { askSolver } = (await import(client!)) as typeof Client;
    const { grow } = (await import(engine!)) as typeof Engine;
    const tree = grow(seed, shape, years);
    let frozen = 0, last = performance.now(), going = true;
    const frame = () => {
      const now = performance.now();
      frozen = Math.max(frozen, now - last);
      last = now;
      if (going) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    let told = 0;
    const answer = await askSolver(tree, { effort: "quick", onProgress: () => told++ }).answer;
    going = false;
    return { answer, frozen, told };
  }, { seed, shape, years });
  same &&= JSON.stringify(worker.answer) === JSON.stringify(solve(grow(seed, shape, years), BUDGET, EFFORTS.quick));
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
  const slow = await page.evaluate(async ({ seed, shape, years, limitMs }) => {
    const [engine, solver, loop] = ["/src/engine/index.ts", "/src/solver/index.ts", "/src/solver/run.ts"];
    const { grow } = (await import(engine!)) as typeof Engine;
    const { BUDGET, EFFORTS } = (await import(solver!)) as typeof Solver;
    const { run } = (await import(loop!)) as typeof Run;
    const tree = grow(seed, shape, years);
    const start = performance.now();
    let first = 0;
    const answer = await run({ tree, budget: BUDGET, effort: EFFORTS.quick, limitMs }, (p) => {
      if (p.best && !first) first = performance.now() - start;
    }, () => false);
    return { first, all: performance.now() - start, finished: answer.finished, tries: answer.tries, share: answer.planned.share, pieces: tree.nodes.length };
  }, { seed, shape, years, limitMs: LIMIT });
  rows.push({
    shape, years, seed, pieces: slow.pieces, firstPlanMs: Math.round(slow.first), answerMs: Math.round(slow.all), finished: slow.finished, tries: slow.tries,
    share: slow.share, shareWithoutLimit: worker.answer.planned.share, longestFrameMs: Math.round(worker.frozen), messages: worker.told,
  });
  console.log(JSON.stringify(rows.at(-1)));
}

// Cancel a search that would go on for hours. Its worker has to be gone.
const cancelled = await page.evaluate(async () => {
  const [client, engine, solver] = ["/src/solver/client.ts", "/src/engine/index.ts", "/src/solver/index.ts"];
  const { askSolver } = (await import(client!)) as typeof Client;
  const { grow } = (await import(engine!)) as typeof Engine;
  const { EFFORTS } = (await import(solver!)) as typeof Solver;
  const asked: Client.Asked = askSolver(grow(77, "neglected", 7), { effort: { ...EFFORTS.full, rounds: 100_000 }, onProgress: (p) => p.best && asked.cancel() });
  return asked.answer.then(() => "answered", (e: Error) => e.name);
});
await page.waitForTimeout(300);
const gone = cancelled === "Cancelled" && page.workers().length === 0;
console.log(gone ? "Cancel ends the worker in the browser." : `CANCEL DID NOT WORK: ${cancelled}, ${page.workers().length} workers left`);
console.log(same ? "The worker in the browser and Node give the same answer on every tree." : "THE BROWSER AND NODE DIFFER");
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ slower: SLOWER, limitMs: LIMIT, sameAsNode: same, cancelEndsWorker: gone, rows }, null, 1) + "\n");
await browser.close();
await server.close();
if (!same || !gone) process.exitCode = 1;
