import type { Tree } from "../contract.ts";
import { solving } from "./index.ts";
import type { Answer, Budget, Care, Progress } from "./index.ts";

/** Runs the solver away from the page. Only client.ts talks to it. */

export type Ask = { type: "solve"; tree: Tree; budget: Budget; effort: Care; limitMs?: number } | { type: "stop" };
export type Tell = { type: "progress"; progress: Progress } | { type: "answer"; answer: Answer } | { type: "error"; message: string };

/** Listen for messages and tell the page how it goes at least this often. */
const EVERY = 80;

const page = self as unknown as { postMessage(m: Tell): void; onmessage: ((e: { data: Ask }) => void) | null };
let stop = false;

page.onmessage = ({ data }) => {
  if (data.type === "stop") stop = true;
  else run(data).catch((e: unknown) => page.postMessage({ type: "error", message: e instanceof Error ? e.message : String(e) }));
};

async function run({ tree, budget, effort, limitMs = Infinity }: Extract<Ask, { type: "solve" }>): Promise<void> {
  const steps = solving(tree, budget, effort);
  const start = performance.now();
  let told = -Infinity, hurry = false;
  for (;;) {
    const step = steps.next(hurry);
    if (step.done) return page.postMessage({ type: "answer", answer: step.value });
    const now = performance.now(), { tries, left } = step.value;
    // Keep enough time to work out the reasons. A clock is fine here: it only decides when to wrap up.
    hurry = stop || now - start + (left * (now - start)) / Math.max(1, tries) >= limitMs;
    if (now - told < EVERY) continue;
    told = now;
    page.postMessage({ type: "progress", progress: step.value });
    // A short break lets a "stop" come in.
    await new Promise((go) => setTimeout(go, 0));
    hurry ||= stop;
  }
}
