/** What one tap may hold. The page, the server and the count script all use this file, so they can't disagree. */

export const ANSWERS = ["yes", "no", "broke"] as const;
export type Answer = (typeof ANSWERS)[number];

/** Raise it by one, by hand, when a new version of the app goes out to people. Every answer and every short code carries it. */
export const APP_VERSION = 1;
/** The most letters somebody can write about what confused them. */
export const NOTE_MOST = 200;
/** The most bytes a request may have. 200 letters fit in any alphabet. */
export const BODY_MOST = 1024;

/** Exactly what the browser sends. */
export interface Sent { answer: Answer; version: number; note?: string }
/** Exactly what is saved, in a place named after the day. */
export type Saved = Sent;

export const isAnswer = (x: unknown): x is Answer => (ANSWERS as readonly unknown[]).includes(x);
const isVersion = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= APP_VERSION;

/** Null for anything that isn't an answer, a real version and maybe a note. A field nobody asked for also gives null. */
export function readSent(x: unknown): Sent | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const { answer, version, note, ...rest } = x as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || !isAnswer(answer) || !isVersion(version)) return null;
  if (note === undefined) return { answer, version };
  if (typeof note !== "string") return null;
  const clean = cleanNote(note);
  return clean ? { answer, version, note: clean } : { answer, version };
}

const GONE = "[removed]";
/** Email addresses, also "name at mail dot com" and "name (at) mail.com". */
const EMAILS = [/[^\s@]+@[^\s@]+/g, /[^\s@]+\s?@\s?[^\s@]+\.[^\s@]+/g, /\S+\s*[([{]\s*at\s*[)\]}]\s*\S+/gi, /\S+\s+at\s+\S+(?:\s+dot\s+\S+)+/gi];
/** Links and @names lead to a person too. */
const LINKS = [/\b(?:https?:\/\/|www\.)\S+/gi, /@[\p{L}\p{N}_.]+/gu];
/** Seven digits or more, with the marks people put between them. */
const PHONE = /[+(]*\p{Nd}(?:[\s().\-/+]*\p{Nd}){6,}/gu;

/** Takes out what looks like a way to reach somebody, then cuts to 200 letters. */
export function cleanNote(text: string): string {
  let t = text.normalize("NFKC")
    // Letters nobody can see could split an address so the rules below miss it.
    .replace(/[\p{Cf}\p{Cs}]/gu, "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-");
  for (const rule of [...EMAILS, ...LINKS, PHONE]) t = t.replace(rule, GONE);
  return [...t.trim()].slice(0, NOTE_MOST).join("").trim();
}
