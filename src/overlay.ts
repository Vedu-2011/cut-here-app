import { readFileSync } from "node:fs";

/**
 * Puts the words of /method and /privacy into /test, so a link there opens over the tree and never leaves it.
 * vite.config.ts runs it before the flag and the saved figures are filled in: both pages say the same thing, always.
 */
const SLOT = /[ \t]*<!-- page:(method|privacy) -->\n?/g;

/** The words of one page, ready to sit inside a dialog of another. */
export function forOverlay(html: string, name: string): string {
  const main = /<main>\n?([\s\S]*?)[ \t]*<\/main>/.exec(html)?.[1];
  if (main === undefined) throw new Error(`${name}.html has no <main>.`);
  const words = main
    // The way back and the title belong to the page. The dialog has its own.
    .replace(/[ \t]*<p class="back">.*?<\/p>\n?/g, "")
    .replace(/[ \t]*<h1>.*?<\/h1>\n?/, "")
    .replace(/<(\/?)h2\b/g, "<$1h3")
    // The build looks for this name to fill in the final result. Every other name gets its page in front.
    .replace(/ id="(?!final")/g, ` id="${name}-`)
    .replace(/<a href="\/test">(.*?)<\/a>/g, "$1")
    .replace(/<a href="\/(method|privacy)(?:#([\w-]+))?">(.*?)<\/a>/g, (_, to: string, at: string | undefined, text: string) => overlayLink(to, at, text))
    .replace(/<a href="(https:[^"]*)"[^>]*>/g, '<a href="$1" rel="noreferrer" target="_blank">');
  if (/href="\/|<h1/.test(words)) throw new Error(`${name}.html still has a link that would leave /test.`);
  return words;
}

const overlayLink = (to: string, at: string | undefined, text: string) =>
  `<button type="button" class="link" data-page="${to}"${at ? ` data-at="${to}-${at}"` : ""}>${text}</button>`;

export function withOverlays(html: string, read: (name: string) => string = (name) => readFileSync(new URL(`../${name}.html`, import.meta.url), "utf8")): string {
  return html.replace(SLOT, (_, name: string) => forOverlay(read(name), name));
}
