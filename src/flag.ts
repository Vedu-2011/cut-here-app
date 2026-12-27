/** Keeps the parts of a page marked `feedback:on` or `feedback:off`, whichever fits, and drops the others. vite.config.ts runs it on every page. */
export function keepFlagged(html: string, on: boolean): string {
  const [keep, drop] = on ? ["on", "off"] : ["off", "on"];
  const left = html
    .replace(new RegExp(`[ \\t]*<!-- feedback:${drop} -->[\\s\\S]*?<!-- /feedback:${drop} -->\\n?`, "g"), "")
    .replace(new RegExp(`[ \\t]*<!-- /?feedback:${keep} -->\\n?`, "g"), "");
  if (left.includes("feedback:")) throw new Error("A feedback:on or feedback:off mark in this page has no partner.");
  return left;
}
