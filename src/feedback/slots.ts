import type { Saved } from "./answer.ts";

/** A place that only takes new things. `put` must refuse a name that is already used, even when two arrive together. */
export interface Slots {
  /** Names in use that start with this. */
  names(start: string): Promise<string[]>;
  /** false when the name was taken. */
  put(name: string, text: string): Promise<boolean>;
  read(name: string): Promise<string | null>;
}

/** The most answers kept for one day, from everybody together. */
export const DAY_MOST = 300;
/** How often to try the next number when somebody else just took this one. */
const TRIES = 30;

/**
 * Saves one answer as the next number of its day: 2026-12-27/0001, 0002 and so on. A number past the cap doesn't exist,
 * so the cap holds even when many answers arrive at once. A number whose answer I deleted isn't used again.
 * "busy" when too many others took the next numbers just now.
 */
export async function save(slots: Slots, day: string, what: Saved): Promise<"saved" | "full" | "busy"> {
  const first = Math.max(0, ...(await slots.names(`${day}/`)).map((name) => Number(name.slice(-4)) || 0)) + 1;
  for (let n = first; n < first + TRIES; n++) {
    if (n > DAY_MOST) return "full";
    if (await slots.put(`${day}/${String(n).padStart(4, "0")}`, JSON.stringify(what))) return "saved";
  }
  return "busy";
}
