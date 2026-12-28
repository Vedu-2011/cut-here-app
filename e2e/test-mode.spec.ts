import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { decode } from "../src/view/result-code.ts";
import type { Played } from "../src/view/result-code.ts";

test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }, deviceScaleFactor: 2 });
test.describe.configure({ timeout: 180_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** Everything the page asks for, and everything that goes wrong. */
function watch(page: Page) {
  const seen = { errors: [] as string[], requests: [] as string[] };
  page.on("pageerror", (e) => seen.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && seen.errors.push(m.text()));
  page.on("request", (r) => seen.requests.push(r.url()));
  return seen;
}

async function open(page: Page) {
  await page.goto("/test");
  await page.waitForSelector("body[data-ready=yes]");
}

const progress = (page: Page) => page.locator("#progress");
const next = (page: Page) => page.locator("#next");

/** Picks a branch from the list and takes it off. */
async function cutFromList(page: Page, nth: number) {
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(nth).click();
  await page.locator("#remove").click();
  // The page ignores its big button for half a second here, so a double tap can't grow the summer.
  await page.waitForTimeout(550);
}

async function summer(page: Page) {
  await next(page).click();
  await expect(page.locator("body")).toHaveAttribute("data-air", "summer");
  await expect(page.locator("#line")).toHaveText(/^Next summer(: that helped\.|: not a win yet\.|, with no cuts\.)$/);
  // The words on the tree show up, and the numbers settle, when the growing is over.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForFunction(() => document.getElementById("marks")!.style.visibility === "");
  // The page ignores presses for 0.3 s after its big button gets new words.
  await page.waitForTimeout(350);
}

const row = async (page: Page, id: string) => Number((await page.locator(id).innerText()).replace("%", ""));

test("all ten trees on a phone: the code holds the scores that were shown, and nothing is asked for after the page has loaded", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // Without the growing animation. The other tests here have it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const seen = watch(page);
  await open(page);
  await page.waitForLoadState("networkidle");
  const loaded = seen.requests.length;
  await expect(progress(page)).toHaveText("Tree 1 of 10");
  await shot(page, "375-1-tree-1");

  const shown: Played[] = [];
  const beside: string[][] = [];
  for (let tree = 1; tree <= 10; tree++) {
    await expect(progress(page)).toHaveText(`Tree ${tree} of 10`);
    await expect(next(page)).toHaveText("See next summer");
    await page.waitForTimeout(350);
    await expect(page.locator("#rules-row")).toBeHidden();
    const cuts = 1 + tree % 3;
    for (let i = 0; i < cuts; i++) await cutFromList(page, 12 + i);
    if (tree === 1) await shot(page, "375-2-cut");
    await summer(page);
    await expect(page.locator("#rules-row")).toBeVisible();
    if (tree === 1 || tree === 10) await shot(page, `375-3-summer-${tree}`);
    shown.push({ score: await row(page, "#lit"), spots: await row(page, "#spots"), cut: await row(page, "#cut"), cuts });
    beside.push(await Promise.all(["#lit-uncut", "#spots-uncut", "#lit-rules", "#spots-rules"].map((id) => page.locator(id).innerText())));
    await expect(next(page)).toHaveText(tree < 10 ? "Next tree" : "Get my code");
    await next(page).click();
  }

  await expect(page.locator("#end")).toBeVisible();
  await expect(page.locator("#panel")).toBeHidden();
  const code = await page.locator("#code").innerText();
  expect(decode(code)).toEqual({ version: expect.any(Number), trees: shown, opened: Array(10).fill(false) });
  console.log("sample code:", code);
  for (let i = 0; i < 10; i++) {
    await expect(page.locator("#ten tbody tr").nth(i).locator("td")).toHaveText([`${shown[i]!.score}%`, `${shown[i]!.spots}`, ...beside[i]!, `${shown[i]!.cut}%`]);
  }
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await shot(page, "375-4-end");
  expect(seen.requests.slice(loaded)).toEqual([]);
  expect(seen.errors).toEqual([]);

  // The code is still there after a reload.
  await page.reload();
  await expect(page.locator("#code")).toHaveText(code);
});

test("a reload keeps the cuts, the summer and the tree", async ({ page }) => {
  await open(page);
  await cutFromList(page, 10);
  await cutFromList(page, 14);
  const cut = await page.locator("#cut").innerText();
  await page.reload();
  await expect(page.locator("#cut")).toHaveText(cut);
  await page.locator("#undo").click();
  await page.locator("#undo").click();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#cut")).toHaveText("0%");
  await cutFromList(page, 10);

  await summer(page);
  await expect(page.locator("#undo")).toBeDisabled();
  const lit = await page.locator("#lit").innerText();
  await page.reload();
  await expect(next(page)).toHaveText("Next tree");
  await expect(page.locator("#lit")).toHaveText(lit);
  await next(page).click();
  await expect(progress(page)).toHaveText("Tree 2 of 10");
  await page.reload();
  await expect(progress(page)).toHaveText("Tree 2 of 10");
  await expect(page.locator("#cut")).toHaveText("0%");
  expect(await page.evaluate(() => [Object.keys(localStorage), document.cookie, sessionStorage.length])).toEqual([["cut-here-ten-trees"], "", 0]);
});

test("a browser that refuses storage still plays on", async ({ page }) => {
  await page.addInitScript(() => {
    for (const kind of ["localStorage", "sessionStorage"]) Object.defineProperty(window, kind, { get() { throw new DOMException("no", "SecurityError"); } });
  });
  const seen = watch(page);
  await open(page);
  await cutFromList(page, 10);
  await summer(page);
  await next(page).click();
  await expect(progress(page)).toHaveText("Tree 2 of 10");
  await page.locator("#about-open").click();
  await expect(page.locator("#saved")).toContainText("won't save your progress");
  expect(seen.errors).toEqual([]);
});

test("no more than 25% may go, and leaving a tree alone is asked about once", async ({ page }) => {
  await open(page);
  await next(page).click();
  await expect(page.locator("#say")).toContainText("Nothing cut yet");
  await expect(page.locator("body")).toHaveAttribute("data-air", "winter");
  while (await row(page, "#cut").then((n) => !(n > 25))) await cutFromList(page, 1);
  await next(page).click();
  await expect(page.locator("#say")).toContainText("the limit is 25%. Press Undo");
  await expect(page.locator("body")).toHaveAttribute("data-air", "winter");
  while (!(await page.locator("#undo").isDisabled())) await page.locator("#undo").click();
  await next(page).click();
  await page.waitForTimeout(700);
  await summer(page);
  await expect(page.locator("#lit")).toHaveText(await page.locator("#lit-uncut").innerText());
});

test("a double tap never ends a tree or skips its result", async ({ page }) => {
  await open(page);
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(10).click();
  const at = (await page.locator("#remove").boundingBox())!;
  const twice = async (gap: number) => {
    for (const wait of [gap, 700]) {
      await page.touchscreen.tap(at.x + 60, at.y + at.height / 2);
      await page.waitForTimeout(wait);
    }
  };
  await twice(150);
  await expect(page.locator("body")).toHaveAttribute("data-air", "winter");
  await expect(page.locator("#undo")).toBeEnabled();
  // One tap to grow, then two while it is growing.
  await next(page).click();
  await expect(next(page)).toHaveText("Next tree");
  await page.waitForTimeout(350);
  await twice(150);
  await expect(progress(page)).toHaveText("Tree 1 of 10");
  await expect(next(page)).toHaveText("Next tree");
});

test("without a picture, the task and the way to pick a branch are still there", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await open(page);
  await expect(page.locator("#line")).toHaveText("Pick a branch to cut.");
  await expect(page.locator("#say")).toContainText("Cut up to 25%.");
  await next(page).click();
  await expect(page.locator("#say")).toContainText("Pick one from the branch list");
  await cutFromList(page, 10);
  await expect(page.locator("#cut")).not.toHaveText("0%");
});

test("the code can be copied where the new way to copy is refused", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("no")); });
  await open(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("cut-here-ten-trees")!);
    s.done = Array.from({ length: 10 }, () => ({ score: 60, spots: 300, cut: 9, cuts: 2, none: { score: 50, spots: 310 }, rules: { score: 80, spots: 305 } }));
    localStorage.setItem("cut-here-ten-trees", JSON.stringify(s));
  });
  await page.reload();
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toHaveText("Copied");
  expect(decode(await page.evaluate(() => navigator.clipboard.readText())).trees[0]).toEqual({ score: 60, spots: 300, cut: 9, cuts: 2 });
});

for (const [width, height] of [[320, 568], [375, 667], [375, 812], [812, 375], [1440, 900]] as const) {
  test(`everything fits at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const inside = async (id: string) => {
      const b = (await page.locator(id).boundingBox())!;
      expect(b.x, id).toBeGreaterThanOrEqual(0);
      expect(b.y, id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, id).toBeLessThanOrEqual(width);
      expect(b.y + b.height, id).toBeLessThanOrEqual(height + 0.5);
      return b;
    };
    // The words above the buttons may scroll, the buttons never do. The way to the simple rules comes with the summer.
    const buttons = ["#next", "#light", "#list-open", "#undo", "#about-open", "#turn-left"];
    const stage = async () => expect((await page.locator("#stage").boundingBox())!.height).toBeGreaterThan(height > 500 ? 150 : 100);
    await shot(page, `${width}x${height}-winter`);
    for (const id of buttons) expect(Math.min((await inside(id)).height, 44), id).toBe(44);
    await stage();
    await cutFromList(page, 10);
    await summer(page);
    await shot(page, `${width}x${height}-summer`);
    for (const id of [...buttons, "#rules-open"]) await inside(id);
    // The tree keeps more than a third of a phone, so on a short one the last rows of the table are a scroll away.
    await page.locator("#rules-row").scrollIntoViewIfNeeded();
    await inside("#rules-row");
    await inside("#so-far");
    if (height > width) expect((await page.locator("#stage").boundingBox())!.height).toBeGreaterThan(height * 0.35);
    await stage();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator("#rules-open").click();
    await expect(page.locator("#rules")).toBeVisible();
    await shot(page, `${width}x${height}-rules`);
    await page.locator("#rules [data-close]").click();

    // Straight to the end.
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("cut-here-ten-trees")!);
      s.done = Array.from({ length: 10 }, (_, i) => ({ score: 60 + i, spots: 300 + i, cut: 25, cuts: i, helped: false, none: { score: 50, spots: 480 }, rules: { score: 80, spots: 305 } }));
      localStorage.setItem("cut-here-ten-trees", JSON.stringify(s));
    });
    await page.reload();
    await expect(page.locator("#end")).toBeVisible();
    await shot(page, `${width}x${height}-end`);
    await inside("#code");
    await inside("#copy");
    await page.locator("#ten tfoot").scrollIntoViewIfNeeded();
    await inside("#ten tfoot");
    await page.locator("#end .small-print").last().scrollIntoViewIfNeeded();
    await inside("#end .small-print >> nth=1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
