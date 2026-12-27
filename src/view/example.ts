import type { Moment } from "./game.ts";

/**
 * The example a new visitor sees before touching anything: one cut, one summer, the result. Nothing in it is written
 * by hand. The same engine works it out on the visitor's device, in a worker, so a tap is always answered at once.
 */

/** Of the single cuts tried on the five opening trees, the one that helped most plainly (tools/pick-example.ts). method.html says so. */
export const EXAMPLE = { seed: 57, first: 34 } as const;

/** Milliseconds each picture stays: the marked branch, the falling branch, and the summer with its result. About 6 seconds in all. */
export const TIMES = { mark: 1000, fall: 900, summer: 4100 } as const;

export interface Worked { cut: Moment; summer: Moment }

interface Shown {
  cut(m: Moment): void;
  summer(m: Moment): void;
  /** null = the example couldn't be worked out. */
  over(m: Moment | null): void;
}

/** Plays the example once and returns a way to stop it. If the worker can't run, nothing happens: the page is ready anyway. */
export function playExample(show: Shown, still: ((w: Worked) => void) | null): () => void {
  const worker = new Worker(new URL("./example-worker.ts", import.meta.url), { type: "module" });
  let stopped = false;
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const worked = new Promise<Worked>((done, fail) => {
    worker.onmessage = (e: MessageEvent<Worked>) => done(e.data);
    worker.onerror = fail;
  });
  const play = async () => {
    const [all] = await Promise.all([worked, still ? null : wait(TIMES.mark)]);
    worker.terminate();
    if (stopped) return;
    if (still) return still(all);
    for (const [step, ms] of [["cut", TIMES.fall], ["summer", TIMES.summer]] as const) {
      show[step](all[step]);
      await wait(ms);
      if (stopped) return;
    }
    show.over(all.summer);
  };
  play().catch(() => show.over(null));
  return () => {
    stopped = true;
    worker.terminate();
  };
}
