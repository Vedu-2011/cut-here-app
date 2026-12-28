import type { Tree } from "../contract.ts";
import { solving } from "./index.ts";
import type { Answer, Budget, Care, Progress } from "./index.ts";

/** Tell how it goes, and let new messages in, at least this often. */
const EVERY = 80;

/** Aim to be done at this share of the time limit. The time the reasons take is a guess, and a busy phone can be slower than that. */
const AIM = 0.85;

export interface Task {
  tree: Tree;
  budget: Budget;
  effort: Care;
  limitMs?: number;
}

/** What the worker does: solve in small steps, with a short break now and then, and wrap up when asked or when time is nearly up. */
export async function run({ tree, budget, effort, limitMs = Infinity }: Task, tell: (p: Progress) => void, stopped: () => boolean): Promise<Answer> {
  const steps = solving(tree, budget, effort);
  const start = performance.now();
  let told = -Infinity, hurry = false;
  for (;;) {
    const step = steps.next(hurry);
    if (step.done) return step.value;
    const now = performance.now(), { tries, left } = step.value;
    if (now - told >= EVERY) {
      told = now;
      tell(step.value);
      await new Promise((go) => setTimeout(go, 0));
    }
    // Keep enough time to work out the reasons. A clock is fine here: it only decides when to wrap up.
    hurry = stopped() || now - start + (left * (now - start)) / Math.max(1, tries) >= AIM * limitMs;
  }
}
