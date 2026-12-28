import { readSent } from "./answer.ts";
import type { Answer } from "./answer.ts";
import type { Slots } from "./slots.ts";

export interface Row { day: string; version: number; yes: number; no: number; broke: number }
/** `place` is where it is saved, for when somebody asks me to delete theirs. */
export interface Note { place: string; day: string; version: number; answer: Answer; note: string }

/** Every saved answer, by day and version. `odd` = saved things that aren't an answer. They are never counted as one. */
export async function count(slots: Slots): Promise<{ rows: Row[]; notes: Note[]; odd: number }> {
  const rows = new Map<string, Row>();
  const notes: Note[] = [];
  let odd = 0;
  for (const name of (await slots.names("")).sort()) {
    const day = /^(\d{4}-\d\d-\d\d)\/\d{4}$/.exec(name)?.[1];
    const text = await slots.read(name);
    let sent = null;
    try {
      sent = readSent(JSON.parse(text ?? ""));
    } catch { /* counted as odd below */ }
    if (!day || !sent) {
      odd++;
      continue;
    }
    const { answer, version, note } = sent;
    const key = `${day} ${version}`;
    const row = rows.get(key) ?? { day, version, yes: 0, no: 0, broke: 0 };
    row[answer]++;
    rows.set(key, row);
    if (note) notes.push({ place: name, day, version, answer, note });
  }
  return { rows: [...rows.values()].sort((a, b) => a.day.localeCompare(b.day) || a.version - b.version), notes, odd };
}

export function table(rows: readonly Row[], odd: number): string {
  const total = (part: "yes" | "no" | "broke") => rows.reduce((sum, r) => sum + r[part], 0);
  const line = (first: string, second: string, r: { yes: number; no: number; broke: number }) =>
    [first.padEnd(12), second.padEnd(8), ...[r.yes, r.no, r.broke, r.yes + r.no + r.broke].map((n) => String(n).padStart(8))].join("");
  return [
    ["day (UTC)".padEnd(12), "version".padEnd(8), ...["yes", "no", "broke", "all"].map((w) => w.padStart(8))].join(""),
    ...rows.map((r) => line(r.day, String(r.version), r)),
    line("total", "", { yes: total("yes"), no: total("no"), broke: total("broke") }),
    ...(odd ? [`${odd} saved things are not answers. They are not counted.`] : []),
  ].join("\n");
}

/**
 * One cell of a file for a spreadsheet. A cell that starts like a formula gets a ' in front, so it stays text.
 * In many countries spreadsheets split at ; and not at , so what stands behind a mark that may split gets one too.
 */
export const cell = (x: string | number) => {
  const text = String(x).replace(/([;,|\t\r\n"]\s*)(?=[=+\-@])/g, "$1'");
  return `"${(/^\s*[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const notesFile = (notes: readonly Note[]) =>
  [["place", "day", "version", "answer", "note"], ...notes.map((n) => [n.place, n.day, n.version, n.answer, n.note])].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
