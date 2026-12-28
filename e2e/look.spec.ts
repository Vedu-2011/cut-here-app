import { expect, test, type Page } from "@playwright/test";

// The look has a few moving parts of its own. None of them may say something the numbers don't.

const open = async (page: Page, path = "/?tree=48") => {
  await page.goto(path);
  await page.waitForSelector("body[data-ready=yes]");
  await page.waitForTimeout(400);
};
const cutOne = async (page: Page) => {
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(4).click();
  await page.locator("#remove").click();
  await page.waitForTimeout(800);
  await page.locator("#next").click();
  await expect(page.locator("#when")).toHaveText("This summer", { timeout: 20_000 });
  await page.waitForTimeout(1200);
};
/** For each row: the number, and how many of its dots are orange. */
const rows = (page: Page) => page.locator("#score .dots").evaluateAll((all) =>
  all.map((d) => ({ share: parseInt(d.previousElementSibling!.textContent!, 10), on: d.querySelectorAll(".on").length, of: d.children.length, quiet: d.getAttribute("aria-hidden") }))
    .filter((r) => !Number.isNaN(r.share)));

test("each row has twenty dots, one orange dot for each 5%, and only the number is read out", async ({ page }) => {
  await open(page);
  const check = async () => {
    const all = await rows(page);
    expect(all.length).toBeGreaterThanOrEqual(2);
    for (const r of all) expect(r).toEqual({ share: r.share, on: Math.round(r.share / 5), of: 20, quiet: "true" });
  };
  await check();
  await cutOne(page);
  await check();
  await expect(page.locator(".counting")).toHaveCount(0);
});

test("the headline is two colours of the same sentence", async ({ page }) => {
  await open(page);
  await expect(page.locator("#line")).toHaveText("Tap a branch to cut it.");
  await expect(page.locator("#line span")).toHaveText(["Tap a branch", "to cut it."]);
});

test("a mouse over the tree becomes the cut, and lets go of it over the panel and in summer", async ({ page, hasTouch }) => {
  test.skip(!!hasTouch, "a mouse only");
  await open(page);
  await page.mouse.move(900, 300);
  await page.mouse.move(950, 400);
  await expect(page.locator("#aim")).toHaveClass(/show/);
  await expect(page.locator("#aim")).toHaveAttribute("aria-hidden", "true");
  await page.mouse.move(200, 750);
  await expect(page.locator("#aim")).not.toHaveClass(/show/);
  await cutOne(page);
  await page.mouse.move(900, 300);
  await page.mouse.move(950, 400);
  await expect(page.locator("#aim")).not.toHaveClass(/show/);
});

test("a finger never sees the cut mark", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "a finger only");
  await open(page);
  await page.touchscreen.tap(190, 250);
  await page.waitForTimeout(300);
  await expect(page.locator("#aim")).toHaveCount(0);
});

test("with less motion the numbers and dots change at once", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await open(page);
  await page.evaluate(() => {
    const w = window as unknown as { counted: number };
    w.counted = 0;
    new MutationObserver(() => { w.counted += document.querySelectorAll(".counting").length; }).observe(document.getElementById("score")!, { attributes: true, subtree: true });
  });
  await cutOne(page);
  expect(await page.evaluate(() => (window as unknown as { counted: number }).counted)).toBe(0);
  expect(await page.locator(".dots i").first().evaluate((d) => getComputedStyle(d).transitionProperty)).toBe("none");
  await page.context().close();
});

for (const [width, height] of [[1366, 768], [1280, 720]] as const) {
  test(`the three trees and every button fit a ${width} x ${height} laptop`, async ({ page, hasTouch }) => {
    test.skip(!!hasTouch, "a laptop only");
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await open(page);
    await page.locator("#good").click();
    await expect(page.locator("#good-next")).toBeEnabled({ timeout: 60_000 });
    await page.waitForFunction(() => !document.getElementById("do-plan")!.inert, null, { timeout: 60_000 });
    await page.waitForTimeout(1000);
    await page.locator("#good-next").click();
    await expect(page.locator("body")).toHaveClass(/compare/, { timeout: 20_000 });
    const over = await page.locator("#panel").evaluate((p) => ({ hidden: p.scrollHeight - p.clientHeight, below: p.getBoundingClientRect().bottom - innerHeight }));
    expect(over.hidden).toBeLessThanOrEqual(0);
    expect(over.below).toBeLessThanOrEqual(0);
  });
}
