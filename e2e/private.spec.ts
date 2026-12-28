import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { FEEDBACK_ON } from "../playwright.config.ts";

// What the privacy page promises: nothing leaves, nothing extra is fetched, and off is off.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "one screen size is enough"));
const noOn = !!process.env.AT && !process.env.AT_ON;

const open = async (page: Page, url: string) => {
  await page.goto(url);
  await page.waitForSelector("body[data-ready=yes]");
  await page.waitForLoadState("networkidle");
};
const listen = (page: Page) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  return asked;
};
async function cutAndGrow(page: Page) {
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(3).click();
  await page.locator("#remove").click();
  await page.waitForTimeout(550);
  await page.locator("#next").click();
  await expect(page.locator("#line")).toHaveText("This is next summer.");
}

test("letters from other alphabets fetch no other file", async ({ page }) => {
  test.skip(noOn, "needs a build with the flag on");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, `${FEEDBACK_ON}/?tree=48`);
  await cutAndGrow(page);
  await page.locator("#ask summary").click();
  const asked = listen(page);
  for (const text of ["Γειά σου Κόσμε", "Привет, дерево", "Tiếng Việt: cây này tối quá ặ ữ", "Zażółć gęślą jaźń Łódź"]) {
    await page.locator("#ask textarea").fill(text);
    await page.waitForTimeout(150);
  }
  expect(asked).toEqual([]);
});

test("\"Make it like my tree\" sends nothing and puts nothing in the address or in storage", async ({ page, baseURL }) => {
  await open(page, `${baseURL}/`);
  const before = page.url();
  const asked = listen(page);
  await page.locator("#mine-open").click();
  for (const group of await page.locator("#mine fieldset").all()) await group.locator("label").last().click();
  await page.locator("#mine-grow").click();
  await expect(page.locator("#mine")).toBeHidden();
  await cutAndGrow(page);
  expect(asked.filter((url) => !url.startsWith("blob:") && !url.startsWith("data:"))).toEqual([]);
  expect(page.url()).toBe(before);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ""]);
});

test("built with the question off, no file can send anything", () => {
  test.skip(!(process.env.AT ?? "http://localhost").startsWith("http://localhost"), "reads the files built here");
  const files = readdirSync("dist", { recursive: true, encoding: "utf8" }).filter((f) => /\.(js|html)$/.test(f));
  expect(files.length).toBeGreaterThan(4);
  for (const f of files) expect(readFileSync(`dist/${f}`, "utf8"), f).not.toMatch(/api\/feedback|cut-here-asked|Did this help/);
  expect(files.filter((f) => f.endsWith(".map"))).toEqual([]);
});

test("the tree number goes nowhere when a file or another page is asked for", async ({ page }) => {
  const from: (string | undefined)[] = [];
  page.context().on("request", (r) => void r.allHeaders().then((h) => from.push(h.referer), () => {}));
  await open(page, "/?tree=48");
  const [other] = await Promise.all([page.context().waitForEvent("page"), page.locator('a[href="/privacy"]').first().evaluate((a: HTMLElement) => a.click())]);
  await other.waitForLoadState("networkidle");
  expect(from.filter(Boolean).length).toBeGreaterThan(3);
  expect(from.filter((r) => r?.includes("tree"))).toEqual([]);
});

test("/privacy says when the tree number is asked for: a link, a reload, coming back", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest()) asked.push(new URL(r.url()).search); });
  await open(page, "/?tree=48");
  await page.reload();
  await page.goto("/privacy");
  await expect(page.locator("main")).toContainText("when you open a link with a number in it, reload the page or come back to it");
  await page.goBack();
  expect(asked.slice(0, 3)).toEqual(["?tree=48", "?tree=48", ""]);
});

test("robots.txt answers and lists no address", async ({ request, baseURL }) => {
  const reply = await request.get(`${baseURL}/robots.txt`);
  expect(reply.status()).toBe(200);
  expect(await reply.text()).not.toMatch(/\/test|api|Disallow/);
});

for (const size of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 1440, height: 900 }]) {
  test(`the privacy link can be reached and pressed, ${size.width} by ${size.height}`, async ({ page, baseURL }) => {
    await page.setViewportSize(size);
    await page.goto(`${baseURL}/`);
    const link = page.locator('a[href="/privacy"]:visible').last();
    await link.scrollIntoViewIfNeeded();
    const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
    await expect(popup.getByRole("heading", { name: "Privacy" })).toBeVisible();
    // Without the way back and the date, both pages say the same words.
    const words = (await popup.locator("main > :not(h1, .back)").allInnerTexts()).join("\n");
    await popup.close();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);

    // On /test it opens over the tree, so nobody is taken away from their trees.
    await page.goto(`${baseURL}/test`);
    await page.waitForSelector("body[data-ready=yes]");
    // On a phone the tree has the room of the small print, so the way there is "How it works".
    await page.locator("#about-open").click();
    const here = page.locator("#about").getByRole("button", { name: "Privacy" });
    await here.scrollIntoViewIfNeeded();
    await here.click();
    await expect(page.locator("#page-privacy").getByRole("heading", { name: "Privacy" })).toBeVisible();
    expect((await page.locator("#page-privacy > :not(.top)").allInnerTexts()).join("\n")).toBe(words);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
  });
}
