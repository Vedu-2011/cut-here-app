import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { forOverlay, withOverlays } from "../src/overlay.ts";

const read = (name: string) => readFileSync(`${name}.html`, "utf8");

test("no link in the words over the tree leads out of /test, and every place a link names is there", () => {
  const page = withOverlays(read("test"));
  expect(page).not.toMatch(/<!-- page:/);
  expect(page).not.toMatch(/href="\/(?!favicon|fonts|src)/);
  const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for (const [, at] of page.matchAll(/data-at="([^"]+)"/g)) expect(ids).toContain(at);
  for (const [, name] of page.matchAll(/data-page="([^"]+)"/g)) expect(ids).toContain(`page-${name}`);
});

test("a page that can't be fully carried over stops the build", () => {
  expect(() => forOverlay("<p>no main</p>", "x")).toThrow("no <main>");
  expect(() => forOverlay('<main>\n<p><a href="/other">x</a></p>\n</main>', "x")).toThrow("leave /test");
});

test("nothing says there is no contact address, and the page points to GitHub", () => {
  const words = read("privacy");
  expect(words).not.toMatch(/contact address|mailto:|[\w.]+@[\w-]+\.\w/);
  expect(words).toContain('Questions about this page? Reach me through my GitHub profile: <a href="https://github.com/Vedu-2011"');
});
