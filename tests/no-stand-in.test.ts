import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { expect, test } from "vitest";

/** Every file a page pulls in, its own scripts and everything those import. */
function reached(from: string, seen = new Set<string>()): Set<string> {
  if (seen.has(from)) return seen;
  seen.add(from);
  const text = readFileSync(from, "utf8");
  // "worker.ts?worker&url" is worker.ts, built as a worker. It counts like any other file.
  for (const [, path] of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) reached(resolve(dirname(from), path!.replace(/\?.*$/, "")), seen);
  return seen;
}

test("no page reaches the stand-in engine, or anything else made for tests", () => {
  for (const page of ["index.html", "test.html"]) {
    const scripts = [...readFileSync(page, "utf8").matchAll(/<script[^>]+src="\/([^"]+)"/g)].map((m) => m[1]!);
    expect(scripts, page).toHaveLength(1);
    const files = [...reached(resolve(scripts[0]!))].map((f) => relative(".", f));
    // The real engine is in there, so the walk went all the way.
    expect(files).toContain("src/engine/index.ts");
    expect(files).toContain("src/solver/worker.ts");
    expect(files.filter((f) => !f.startsWith("src/") || /stand-?in|mock|stub/i.test(f)), page).toEqual([]);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/stand-?in engine|practice model/i);
  }
  expect(existsSync("tests/stand-in-engine.ts")).toBe(true);
});
