import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * A new look must not change a word. e2e/words-page-2.json holds what the page said before the new look, screen by screen,
 * with every line break and space made the same. This reads the page again and fails on any difference.
 * The words of /test and /privacy changed on purpose after the first tester (Dec 27, 2026), and were saved again then.
 * Saved once more the same day, when the test result went on / and /method.
 * /privacy alone was saved again on Dec 28, 2026, when it said more exactly what /test keeps.
 * The line under the code, after a summer, was changed by hand the same day: it no longer speaks of an email.
 * Saved once more on Dec 28, 2026: building and testing are no longer told as "I", and /method says who made the app.
 * And again that evening: the good answer says which of its cuts aren't at a side branch or bud, and /method lists that limit
 * and the first tester's second try.
 *
 * To save the words of another build: WRITE_WORDS=1 AT=http://localhost:3411 npx playwright test e2e/same-words.spec.ts
 */
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 180_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const FILE = new URL("words-page-2.json", import.meta.url);
const WRITE = process.env.WRITE_WORDS === "1";
type Words = { seen: string; labels: string[] };
const saved: Record<string, Words> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

/** Every word somebody can see, and every name a screen reader hears. */
const read = (page: Page): Promise<Words> => page.evaluate(() => ({
  seen: document.body.innerText.replace(/\s+/g, " ").trim(),
  labels: [...document.querySelectorAll<HTMLElement>("[aria-label]")].filter((e) => e.checkVisibility()).map((e) => e.getAttribute("aria-label")!),
}));

async function same(page: Page, name: string) {
  // Tags on the tree get their places with the next picture.
  await page.waitForTimeout(700);
  const words = await read(page);
  expect(words.seen.length, name).toBeGreaterThan(20);
  if (WRITE) saved[name] = words;
  else expect(words, name).toEqual(saved[name]);
}
test.afterAll(() => {
  if (WRITE) writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.entries(saved).sort()), null, 1)}\n`);
});

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForSelector("body[data-ready=yes]");
};
const pickFromList = async (page: Page, n: number) => {
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(n).click();
};
const dialog = async (page: Page, name: string, opener: string, id: string) => {
  await page.locator(opener).click();
  await same(page, name);
  await page.locator(`${id} [data-close]`).click();
};

for (const [width, height] of [[320, 568], [375, 812], [1440, 900]] as const) {
  test.describe(`${width} wide`, () => {
    test.use({ viewport: { width, height }, contextOptions: { reducedMotion: "reduce" } });

    test("the main page says what it said", async ({ page }) => {
      await open(page, "/");
      await same(page, `${width} example`);
      await open(page, "/?tree=48");
      await same(page, `${width} start`);
      for (const [name, opener, id] of [["list", "#list-open", "#list"], ["mine", "#mine-open", "#mine"], ["about", "#about-open", "#about"]] as const) await dialog(page, `${width} ${name}`, opener, id);
      await pickFromList(page, 4);
      await same(page, `${width} picked`);
      await page.locator("#remove").click();
      await same(page, `${width} cut`);
      await page.locator("#next").click();
      await expect(page.locator("#when")).toHaveText("This summer");
      await same(page, `${width} summer`);
      await page.locator("#light").click();
      await same(page, `${width} light`);
    });

    test("/test says what it said", async ({ page }) => {
      await open(page, "/test");
      await same(page, `${width} test start`);
      await dialog(page, `${width} test about`, "#about-open", "#about");
      await pickFromList(page, 10);
      await page.locator("#remove").click();
      await page.waitForTimeout(600);
      await page.locator("#next").click();
      await expect(page.locator("#next")).toHaveText("Next tree");
      await expect(page.locator("#say")).not.toContainText("Looking for one thing", { timeout: 20_000 });
      await same(page, `${width} test summer`);
      await dialog(page, `${width} test rules`, "#rules-open", "#rules");
      for (const wins of [3, 0]) {
        await page.evaluate((wins) => {
          const s = JSON.parse(localStorage.getItem("cut-here-ten-trees")!);
          s.done = Array.from({ length: 10 }, (_, i) => ({ score: 60 + i, spots: 300 + i, cut: 25, cuts: i, helped: i < wins, none: { score: 50, spots: 480 }, rules: { score: 80, spots: 305 } }));
          localStorage.setItem("cut-here-ten-trees", JSON.stringify(s));
        }, wins);
        await page.reload();
        await expect(page.locator("#end")).toBeVisible();
        await same(page, `${width} test end, ${wins} helped`);
      }
    });

    for (const path of ["/method", "/privacy"]) test(`${path} says what it said`, async ({ page }) => {
      await page.goto(path);
      await same(page, `${width} ${path}`);
    });
  });
}

test.describe("the good answer", () => {
  // The long search always ends in the same plan. A phone's quick one can run out of time, so only a wide screen is compared.
  test.use({ viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "reduce" } });
  test("the plan, one cut, and the three trees say what they said", async ({ page }) => {
    await open(page, "/?tree=48");
    await page.locator("#good").click();
    await expect(page.locator("#do-plan")).not.toHaveAttribute("inert", { timeout: 120_000 });
    await same(page, "1440 plan");
    await page.locator("#good-step").click();
    await same(page, "1440 plan, cut 1");
    await dialog(page, "1440 plan, all cuts", "#good-list", "#cuts");
    await page.locator("#good-next").click();
    await expect(page.locator("body")).toHaveClass(/compare/, { timeout: 30_000 });
    await same(page, "1440 three trees");
  });
});
