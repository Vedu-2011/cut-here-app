import type { Answer, Progress } from "./index.ts";
import { run } from "./run.ts";
import type { Task } from "./run.ts";

/** Runs the solver away from the page. Only client.ts talks to it. */

export type Ask = ({ type: "solve" } & Task) | { type: "stop" };
export type Tell = { type: "progress"; progress: Progress } | { type: "answer"; answer: Answer } | { type: "error"; message: string };

const page = self as unknown as { postMessage(m: Tell): void; onmessage: ((e: { data: Ask }) => void) | null };
let stop = false;

page.onmessage = ({ data }) => {
  if (data.type === "stop") {
    stop = true;
    return;
  }
  run(data, (progress) => page.postMessage({ type: "progress", progress }), () => stop).then(
    (answer) => page.postMessage({ type: "answer", answer }),
    (e: unknown) => page.postMessage({ type: "error", message: e instanceof Error ? e.message : String(e) }),
  );
};
