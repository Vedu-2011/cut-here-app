/** Trees the page can open. All far below the seeds kept for the test (those are above one billion), so they never meet. */

export const TOO_BIG = 1_000_000_000;

/** The most crowded of seeds 1 to 69, picked before the growth was calibrated. docs/CALIBRATION.md measures its single cuts on these five. The first one is what a new visitor sees, and the example in example.ts is a cut on it. */
export const GOOD_ONES = [57, 48, 31, 49, 3] as const;

/** The tree asked for in the address (`?tree=12`), or the first good one. */
export function seedFrom(search: string): number {
  const text = new URLSearchParams(search).get("tree") ?? "";
  return /^\d{1,9}$/.test(text) ? Number(text) : GOOD_ONES[0];
}

export function nextSeed(seed: number): number {
  const at = (GOOD_ONES as readonly number[]).indexOf(seed);
  return at < 0 ? GOOD_ONES[0] : GOOD_ONES[(at + 1) % GOOD_ONES.length]!;
}
