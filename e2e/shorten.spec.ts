import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// "Shorten" when a branch has no side branch or young bud to cut back to, and the good answer's own cuts that aren't at one.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }, contextOptions: { reducedMotion: "reduce" } });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;
const OFF = "Shorten is off: too short, or no side branch or young bud to cut back to.";
const NOT_HERE = "On a real tree, cut just above a side branch or bud, not here.";
const SOME = "Some of these cuts aren't at a side branch or bud, as they should be on a real tree.";

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForSelector("body[data-ready=yes]");
};
/** Picks from the branch list until one can't be shortened, starting far enough down to be a real branch and not a twig. */
async function pickOneWithout(page: Page, from: number) {
  for (let n = from; n < from + 12; n++) {
    await page.locator("#list-open").click();
    await page.locator("#list li button").nth(n).click();
    // The branch is picked when the list has closed, a moment after the press.
    await expect(page.locator("#marks .cut").first()).toBeAttached();
    if (await page.locator("#shorten").isDisabled()) return;
    if (await page.locator("#cancel").isVisible()) await page.locator("#cancel").click();
    else await page.keyboard.press("Escape");
    await expect(page.locator("#marks .cut")).toHaveCount(0);
  }
  throw new Error("every one of them can be shortened");
}
/** The words are all on the screen once their box is scrolled to, no word is cut off, and nothing sticks out sideways. */
async function reads(page: Page, id: string, width: number) {
  await page.locator(id).scrollIntoViewIfNeeded();
  const b = (await page.locator(id).boundingBox())!;
  expect(b.x, id).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width, id).toBeLessThanOrEqual(width);
  expect(await page.locator(id).evaluate((e) => e.scrollWidth <= e.clientWidth + 1), id).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

for (const { width, height, touch } of [{ width: 320, height: 568, touch: true }, { width: 390, height: 844, touch: true }, { width: 1440, height: 900, touch: false }]) {
  test.describe(`${width} wide`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}/${width}-${name}.png` });
    };

    test("a branch with no good spot: Shorten is off, the reason fits, and Remove still works", async ({ page }) => {
      for (const [path, from, small, name] of [["/?tree=48", 37, "No good spot", "off"], ["/test", 14, "no spot", "off-test"]] as const) {
        await open(page, path);
        await pickOneWithout(page, from);
        await expect(page.locator("#say")).toContainText(OFF);
        await expect(page.locator("#shorten small")).toHaveText(small);
        await expect(page.getByRole("button", { name: /^Shorten .*no (good )?spot$/i })).toBeDisabled();
        await expect(page.locator("#marks .cut")).toHaveCount(1);
        await reads(page, "#say", width);
        await reads(page, "#shorten", width);
        await shot(page, name);
        await expect(page.locator("#remove")).toBeEnabled();
      }
    });

    test("the good answer says which of its cuts aren't at a side branch or bud", async ({ page }) => {
      await open(page, "/?tree=48");
      await page.locator("#good").click();
      if (!touch) {
        await expect(page.locator("#say")).toContainText("The red branches are the best one", { timeout: 60_000 });
        await page.locator("#good-stop").click();
      }
      await expect(page.locator("#do-plan")).not.toHaveAttribute("inert", { timeout: 120_000 });
      await page.waitForTimeout(550);
      const count = await page.locator("#marks .tag.number").count();
      const all = await page.locator("#say").innerText();
      let marked = 0;
      for (let i = 0; i < count; i++) {
        await page.locator("#good-step").click();
        await expect(page.locator("#line")).toHaveText(`Cut ${i + 1} of ${count}`);
        const words = await page.locator("#say").innerText();
        expect(words.split(NOT_HERE).length).toBeLessThanOrEqual(2);
        if (!words.includes(NOT_HERE)) continue;
        // Only a cut that shortens can be marked. A whole branch comes off where it grows.
        expect(words).toMatch(/shorten/i);
        if (marked++ === 0) {
          await reads(page, "#say", width);
          await shot(page, "marked");
        }
      }
      console.log(`${width}: ${marked} of ${count} cuts marked`);
      expect(all.split(SOME)).toHaveLength(marked > 0 ? 2 : 1);
      expect(marked).toBeGreaterThan(0);
      expect(marked).toBeLessThan(count);
    });
  });
}
