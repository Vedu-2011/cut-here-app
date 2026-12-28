import type { Tree } from "../contract.ts";
import { BUDGET, EFFORTS } from "./index.ts";
import type { Answer, Budget, Care, Progress } from "./index.ts";
import type { Ask, Tell } from "./worker.ts";

/**
 * "Show me a good answer", for the page. The solver runs in its own worker, so the page never freezes.
 *
 *   const asked = askSolver(tree, { effort: "quick", limitMs: 5000, onProgress: (p) => bar(p.done, p.best) });
 *   const answer = await asked.answer;   // answer.cuts: [{ node, kind, reason, ... }], ready for cut(tree, answer.cuts)
 *   asked.stop();     // "good enough": answer comes soon, with the best plan so far
 *   asked.cancel();   // forget it: answer fails with a Cancelled error
 */
export interface Question {
  budget?: Budget;
  /** full is for a laptop, quick for a phone. */
  effort?: keyof typeof EFFORTS | Care;
  /** Wrap up after about this long. There is always a whole plan first, so a very short limit can run over. Without it, the same tree always gets the same answer. */
  limitMs?: number;
  onProgress?: (progress: Progress) => void;
  /** Only for tests. */
  worker?: () => Pick<Worker, "postMessage" | "terminate" | "onmessage" | "onerror">;
}

export interface Asked {
  answer: Promise<Answer>;
  stop(): void;
  cancel(): void;
}

export class Cancelled extends Error {
  override name = "Cancelled";
}

/** The worker says something several times a second. This many looks in a row without a word means it is gone. */
const LOOK_MS = 5000;
const QUIET_LOOKS = 12;

export function askSolver(tree: Tree, { budget = BUDGET, effort = "full", limitMs, onProgress, worker: make }: Question = {}): Asked {
  let worker: ReturnType<NonNullable<Question["worker"]>> | null = null;
  let looking: ReturnType<typeof setInterval> | undefined;
  const send = (m: Ask) => worker?.postMessage(m);
  let fail: (e: Error) => void;
  const answer = new Promise<Answer>((done, bad) => {
    const end = () => {
      clearInterval(looking);
      if (!worker) return;
      worker.onmessage = null;
      worker.terminate();
    };
    fail = (e) => {
      end();
      bad(e);
    };
    // A browser can refuse to start a worker. That fails the answer like anything else, so the page can say so.
    worker = make ? make() : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    // Looks are counted, not time: a phone that slept for an hour comes back to one look, not to a failure.
    let quiet = 0;
    looking = setInterval(() => { if (++quiet >= QUIET_LOOKS) fail(new Error("The solver went quiet.")); }, LOOK_MS);
    worker.onmessage = ({ data }: MessageEvent<Tell>) => {
      quiet = 0;
      if (data.type === "progress") return onProgress?.(data.progress);
      if (data.type === "error") return fail(new Error(data.message));
      end();
      done(data.answer);
    };
    worker.onerror = (e) => fail(new Error(e.message || "The solver could not start."));
    send({ type: "solve", tree, budget, effort: typeof effort === "string" ? EFFORTS[effort] : effort, limitMs });
  });
  return { answer, stop: () => send({ type: "stop" }), cancel: () => fail(new Cancelled("The solver was cancelled.")) };
}
