import { Worker as Thread } from "node:worker_threads";
import { afterEach, describe, expect, test, vi } from "vitest";
import { grow } from "../src/engine/index.ts";
import { askSolver, Cancelled } from "../src/solver/client.ts";
import type { Question } from "../src/solver/client.ts";
import { EFFORTS, BUDGET, solve } from "../src/solver/index.ts";
import type { Progress } from "../src/solver/index.ts";

/** The real worker.ts in a real thread. This only gives it the names a browser has. */
function inThread() {
  const url = new URL("../src/solver/worker.ts", import.meta.url).href;
  const thread = new Thread(`
    const { parentPort } = require("node:worker_threads");
    globalThis.self = { postMessage: (m) => parentPort.postMessage(m), onmessage: null };
    const early = [];
    parentPort.on("message", (data) => self.onmessage ? self.onmessage({ data }) : early.push(data));
    import(${JSON.stringify(url)}).then(() => early.forEach((data) => self.onmessage({ data })));
  `, { eval: true });
  const gone = new Promise<number>((done) => thread.on("exit", done));
  const page = {
    onmessage: null, onerror: null,
    postMessage: (m: unknown) => thread.postMessage(m),
    terminate: () => void thread.terminate(),
  } as unknown as ReturnType<NonNullable<Question["worker"]>>;
  thread.on("message", (data) => page.onmessage?.call(null as never, { data } as MessageEvent));
  return { page, gone };
}

const tree = grow(601, "neglected", 7);
const endless = { ...EFFORTS.full, rounds: 100_000 };

test("the worker gives the same answer as solve(), and progress on the way", async () => {
  const seen: Progress[] = [];
  const { page, gone } = inThread();
  const answer = await askSolver(tree, { effort: "quick", worker: () => page, onProgress: (p) => seen.push(p) }).answer;
  expect(answer).toEqual(solve(tree, BUDGET, EFFORTS.quick));
  expect(answer.finished).toBe(true);
  expect(seen.length).toBeGreaterThan(1);
  for (let i = 1; i < seen.length; i++) expect(seen[i]!.done).toBeGreaterThanOrEqual(seen[i - 1]!.done);
  await gone;
}, 30_000);

test("cancel ends the thread, and the answer fails as Cancelled", async () => {
  const { page, gone } = inThread();
  let after = 0, cancelled = false;
  const asked: ReturnType<typeof askSolver> = askSolver(tree, {
    effort: endless, worker: () => page,
    onProgress: (p) => {
      if (cancelled) after++;
      if (p.best && !cancelled) {
        cancelled = true;
        asked.cancel();
      }
    },
  });
  await expect(asked.answer).rejects.toBeInstanceOf(Cancelled);
  await gone;
  expect(after).toBe(0);
}, 30_000);

test("stop gives the best plan so far", async () => {
  const { page, gone } = inThread();
  const asked: ReturnType<typeof askSolver> = askSolver(tree, { effort: endless, worker: () => page, onProgress: (p) => p.best && asked.stop() });
  const answer = await asked.answer;
  expect(answer.finished).toBe(false);
  expect(answer.cuts.length).toBeGreaterThan(0);
  await gone;
}, 30_000);

test("a time limit too short for any plan still gives a whole one, in a few tries", async () => {
  const { page, gone } = inThread();
  const answer = await askSolver(tree, { effort: endless, limitMs: 1, worker: () => page }).answer;
  expect(answer.finished).toBe(false);
  expect(answer.tries).toBeLessThan(8);
  expect(answer.removed).toBeGreaterThan(BUDGET.least - 1e-9);
  await gone;
}, 30_000);

test("a time limit ends a search that would go on for hours", async () => {
  const { page, gone } = inThread();
  const start = performance.now();
  const answer = await askSolver(tree, { effort: endless, limitMs: 3000, worker: () => page }).answer;
  expect(answer.finished).toBe(false);
  expect(performance.now() - start).toBeLessThan(6000);
  await gone;
}, 30_000);

test("a tree with nothing to cut gives a plain error", async () => {
  const { page, gone } = inThread();
  await expect(askSolver(grow(1, "one-trunk", 1), { worker: () => page }).answer).rejects.toThrow("no way to cut this tree");
  await gone;
}, 30_000);

/** A worker that starts and then never says a word, unless the test speaks for it. */
function mute() {
  const page = { onmessage: null, onerror: null, postMessage: vi.fn(), terminate: vi.fn() } as unknown as ReturnType<NonNullable<Question["worker"]>>;
  return page;
}

describe("a worker that is gone", () => {
  afterEach(() => void vi.useRealTimers());

  test("a minute without a word ends it, so the page never waits for good", async () => {
    vi.useFakeTimers();
    const page = mute();
    const failed = expect(askSolver(tree, { worker: () => page }).answer).rejects.toThrow(/went quiet/);
    await vi.advanceTimersByTimeAsync(55_000);
    expect(page.terminate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    await failed;
    expect(page.terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a long search that still talks is left alone, and leaves no clock running at its end", async () => {
    vi.useFakeTimers();
    const page = mute();
    const asked = askSolver(tree, { worker: () => page });
    const say = (data: unknown) => page.onmessage!.call(null as never, { data } as MessageEvent);
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(50_000);
      say({ type: "progress", progress: { done: i / 20, tries: i, left: 1, best: null } });
    }
    expect(page.terminate).not.toHaveBeenCalled();
    say({ type: "answer", answer: { cuts: [] } });
    await expect(asked.answer).resolves.toEqual({ cuts: [] });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("a browser that refuses to start one fails the answer, and stop and cancel do no harm", async () => {
    const asked = askSolver(tree, { worker: () => { throw new Error("refused"); } });
    asked.stop();
    asked.cancel();
    await expect(asked.answer).rejects.toThrow("refused");
  });
});
