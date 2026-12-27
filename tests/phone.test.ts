import { chromium, devices, firefox, webkit } from "@playwright/test";
import type { BrowserType } from "@playwright/test";
import { createHash } from "node:crypto";
import { build } from "vite";
import { beforeAll, expect, test } from "vitest";
import { everything } from "./everything.ts";

/**
 * Same seed, same tree, on every device. Builds the engine for the browser, runs it in three different browser engines
 * dressed as phones, and compares every byte with Node. WebKit is what an iPhone runs.
 */
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
let bundle = "";
beforeAll(async () => {
  const out = await build({
    configFile: false, logLevel: "error",
    build: { write: false, lib: { entry: "tests/everything.ts", formats: ["iife"], name: "CutHere" } },
  });
  bundle = (Array.isArray(out) ? out[0]! : (out as { output: { type: string; code: string }[] })).output.map((o) => ("code" in o ? o.code : "")).join("");
}, 60_000);

const phones: [string, BrowserType, object][] = [
  ["Chromium as a Pixel 7", chromium, devices["Pixel 7"]!],
  ["WebKit as an iPhone 15", webkit, devices["iPhone 15"]!],
  ["Firefox at phone size", firefox, { viewport: { width: 375, height: 812 } }],
];
test.each(phones)("%s grows the same trees and scores as Node, byte for byte", async (_, kind, device) => {
  const browser = await kind.launch({ headless: true });
  try {
    const page = await (await browser.newContext(device)).newPage();
    await page.addScriptTag({ content: bundle });
    const text = await page.evaluate(() => (globalThis as unknown as { CutHere: { everything(): string } }).CutHere.everything());
    const here = everything();
    expect(text.length).toBeGreaterThan(100_000);
    expect(hash(text)).toBe(hash(here));
  } finally {
    await browser.close();
  }
}, 120_000);
