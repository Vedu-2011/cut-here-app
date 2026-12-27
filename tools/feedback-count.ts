/**
 * The true counts of "Did this help?", by day and app version. The page and the write-up may only quote this. Zero is printed as zero.
 *
 *   npm run feedback-count -- --at live         reads the answers given on the published site. --at previews reads those from all previews.
 *                                               Needs NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN, never written in a file.
 *   npm run feedback-count -- --from <folder>   reads answers saved by tools/serve-local.ts
 *   add --notes                                 also writes what people wrote to feedback-notes.csv (not in git, for my eyes only)
 *
 * To delete a note somebody asks about, look up its place in that file, then: netlify blobs:delete did-this-help <place>
 * For a note from a preview the store is did-this-help-previews: the same place can be in both, and is somebody else's there.
 * Then delete feedback-notes.csv too, or make it again, so the note is really gone.
 */
import { existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { getStore } from "@netlify/blobs";
import { STORES, blobSlots } from "../src/feedback/blobs.ts";
import { count, notesFile, table } from "../src/feedback/count.ts";
import type { Slots } from "../src/feedback/slots.ts";
import { fileSlots } from "./file-slots.ts";

const { values } = parseArgs({ options: { at: { type: "string" }, from: { type: "string" }, notes: { type: "boolean" } } });

function live(): Slots {
  const { NETLIFY_SITE_ID: siteID, NETLIFY_AUTH_TOKEN: token } = process.env;
  if (!siteID || !token) throw new Error("Set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN, or use --from <folder>.");
  if (values.at !== "live" && values.at !== "previews") throw new Error("Say what to count: --at live or --at previews.");
  return blobSlots(getStore({ name: STORES[values.at], siteID, token }));
}

try {
  if (values.from && !existsSync(values.from)) throw new Error(`There is no folder ${values.from}.`);
  const { rows, notes, odd } = await count(values.from ? fileSlots(values.from) : live());
  console.log(`Answers, not people, from ${values.from ?? values.at}`);
  console.log(table(rows, odd));
  if (values.notes) {
    writeFileSync("feedback-notes.csv", notesFile(notes), { mode: 0o600 });
    console.log(`${notes.length} notes written to feedback-notes.csv. Never publish them.`);
  }
} catch (e) {
  // A count that couldn't be read is not a zero.
  console.error(`NO COUNT. ${(e as Error).message}`);
  process.exitCode = 1;
}
