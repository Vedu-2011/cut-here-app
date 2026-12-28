import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { VERSION } from "../src/view/ten-trees.ts";

// Things that arrive broken: a damaged save, a solver that doesn't start. No script runs, and the page still works.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }, contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 90_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "one screen size is enough"));

const KEY = "cut-here-ten-trees";
const ready = (page: Page) => page.waitForSelector("body[data-ready=yes]");
const EVIL = `<img src=x onerror="window.hit=1"><script>window.hit=1</script>`;
const fine = { score: 50, spots: 300, cut: 10, cuts: 2, none: { score: 45, spots: 310 }, rules: { score: 52, spots: 305 }, opened: false, helped: true };

const DAMAGED: [string, unknown][] = [
  ["cut off text", `{"version":${VERSION},"done":[{"sco`],
  ["a page of HTML", EVIL],
  ["HTML where cuts belong", { version: VERSION, done: [], cuts: [{ node: EVIL, kind: EVIL }], first: [EVIL], seen: true, opened: EVIL }],
  ["HTML beside good numbers", { version: VERSION, done: [{ ...fine, opened: EVIL, helped: EVIL, name: EVIL }], cuts: [], first: [{ node: EVIL, kind: "thin" }], seen: false }],
  ["HTML inside a cut that fits", { version: VERSION, done: [], cuts: [{ node: 5, kind: EVIL }], first: [{ node: 5, kind: "thin", junk: EVIL }], seen: true }],
  ["HTML where a number belongs", { version: VERSION, done: [{ ...fine, score: EVIL }], cuts: [], seen: false }],
  ["a hundred thousand cuts", { version: VERSION, done: [], cuts: Array(100_000).fill({ node: 5, kind: "thin" }), seen: true }],
  ["ten done trees and broken cuts", { version: VERSION, done: Array(10).fill({ ...fine, helped: false }), cuts: [null], first: [null, 7], seen: true }],
  ["an old version", { version: 1, done: [{ score: 5, cuts: 1, none: 5, rules: 5 }], cuts: [], seen: false }],
];

for (const [name, value] of DAMAGED) {
  test(`a damaged save opens the page anyway: ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/privacy");
    await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [KEY, typeof value === "string" ? value : JSON.stringify(value)]);
    await page.goto("/test");
    await ready(page);
    expect(await page.evaluate(() => (window as unknown as { hit?: number }).hit)).toBeUndefined();
    expect(await page.locator("img, body script:not([src])").count()).toBe(0);
    if (await page.locator("#end").isVisible()) {
      await expect(page.locator("#code")).not.toBeEmpty();
      await page.locator("#one-well").click();
      await expect(page.locator("#progress")).toHaveText("Tree 1 again");
    } else {
      if (await page.locator("#again").isVisible()) await page.locator("#carry-on").click();
      await expect(page.locator("#progress")).toHaveText(/^Tree [12] of 10$/);
      // Saved whole again, so the next visit is fine too.
      const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), KEY);
      expect(kept).toMatchObject({ version: VERSION, cuts: [] });
    }
    // Nothing strange is left in the save either.
    if (await page.locator("#progress").innerText() !== "Tree 1 again") expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).not.toMatch(/<|junk/);
    expect(errors).toEqual([]);
  });
}

const SORRY = "That didn't work, and your tree is still here. Try the button once more.";
test("a solver file that is broken gives a plain message, and the tree is still there", async ({ page }) => {
  await page.route(/\/assets\/worker-.*\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: "throw new Error('broken')" }));
  await page.goto("/?tree=48");
  await ready(page);
  await page.locator("#good").click();
  await expect(page.locator("#say")).toHaveText(SORRY);
  await expect(page.locator("#next")).toBeVisible();
});

test("a browser that refuses to start the solver gives the same message", async ({ page }) => {
  await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error("refused"); } } as unknown as typeof Worker; });
  await page.goto("/?tree=48");
  await ready(page);
  await page.locator("#good").click();
  await expect(page.locator("#say")).toHaveText(SORRY);
  await expect(page.locator("#next")).toBeVisible();
});

test("every page asks this site only, and for one font", async ({ page, baseURL }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  for (const path of ["/", "/test", "/method", "/privacy"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(asked.filter((u) => !u.startsWith(baseURL!) && !/^(blob|data):/.test(u))).toEqual([]);
  expect([...new Set(asked.filter((u) => u.endsWith(".woff2")))]).toEqual([`${baseURL}/fonts/bricolage-grotesque-latin-opsz-wght.woff2`]);
});

test("the pages over the tree close by key and by button, and hold no script", async ({ page }) => {
  await page.goto("/test");
  await ready(page);
  for (const name of ["method", "privacy"]) {
    const over = page.locator(`#page-${name}`);
    const show = () => over.evaluate((d: HTMLDialogElement) => d.showModal());
    await show();
    await expect(over).toHaveAccessibleName(/.+/);
    await page.keyboard.press("Escape");
    await expect(over).toBeHidden();
    await show();
    const close = over.getByRole("button", { name: "Close" });
    await close.focus();
    await page.keyboard.press("Enter");
    await expect(over).toBeHidden();
    expect(await over.evaluate((d) => d.querySelectorAll("script, iframe, form").length)).toBe(0);
  }
});
