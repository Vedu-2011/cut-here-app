import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { FEEDBACK_ON } from "../playwright.config.ts";
import { decodeOne } from "../src/view/result-code.ts";

// What comes after somebody's own first summer: "Did this help?" in the build with the flag on, a code to send back in the build with it off.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;
const SIZES = [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 375, height: 812 }, { width: 1440, height: 900 }];
const noOn = !!process.env.AT && !process.env.AT_ON;

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}
const open = async (page: Page, url: string) => {
  await page.goto(url);
  await page.waitForSelector("body[data-ready=yes]");
};
/** The third branch of the list comes off. */
async function cutOne(page: Page) {
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(3).click();
  await page.locator("#remove").click();
  await page.waitForTimeout(550);
}
async function summer(page: Page) {
  await page.locator("#next").click();
  await expect(page.locator("#line")).toHaveText("This is next summer.");
}
const again = async (page: Page) => {
  await page.waitForTimeout(400);
  await page.locator("#next").click();
  await expect(page.locator("#line")).toHaveText("Tap a branch to cut it.");
};

for (const size of SIZES) {
  test.describe(`${size.width} by ${size.height}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 900 });
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/${size.width}x${size.height}-${name}.png` });
    };
    /** The page doesn't scroll sideways, the tree still has room, and the big button can be reached. */
    const fits = async (page: Page) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
      expect((await page.locator("#stage").boundingBox())!.height).toBeGreaterThanOrEqual(110);
      await page.locator("#next").scrollIntoViewIfNeeded();
      await expect(page.locator("#next")).toBeInViewport({ ratio: 1 });
    };

    test("flag on: one question after the first full try, one tap, thanks, never again", async ({ page }) => {
      test.skip(noOn, "needs a build with the flag on");
      const errors = watch(page);
      const sent: Request[] = [];
      await page.route("**/api/feedback", (route) => {
        sent.push(route.request());
        return route.fulfill({ status: 204 });
      });
      await open(page, `${FEEDBACK_ON}/?tree=48`);
      const ask = page.locator("#ask");
      await expect(ask).toBeHidden();
      // A summer with no cut is not a full try.
      await summer(page);
      await page.waitForTimeout(3500);
      await expect(ask).toBeHidden();
      await again(page);
      await cutOne(page);
      await expect(ask).toBeHidden();
      await summer(page);
      // Not while the summer still plays.
      await expect(ask).toBeHidden();
      await expect(ask).toBeVisible({ timeout: 9000 });
      await expect(ask).toContainText("Did this help?");
      await expect(ask.locator(".answers button")).toHaveText(["Yes", "No", "It broke"]);
      await fits(page);
      for (const b of await ask.locator(".answers button").all()) {
        await expect(b).toBeInViewport({ ratio: 1 });
        expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
      await expect(page.locator("#live")).toContainText("Did this help? Three buttons");
      await shot(page, "ask");
      await ask.locator("summary").click();
      await expect(ask).toContainText("Please don't write names or contact details.");
      await ask.locator("textarea").fill("Why did it get darker? ".repeat(20));
      expect((await ask.locator("textarea").inputValue()).length).toBeLessThanOrEqual(200);
      await ask.locator(".answers").scrollIntoViewIfNeeded();
      await shot(page, "ask-note");
      expect(sent).toHaveLength(0);
      await ask.locator("[data-answer=no]").click();
      await expect(ask).toHaveText("Thanks.");
      await shot(page, "ask-thanks");
      expect(sent).toHaveLength(1);
      // Only the allowed fields, and nothing extra around them.
      const body = sent[0]!.postDataJSON() as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual(["answer", "note", "version"]);
      expect(body).toMatchObject({ answer: "no", version: 1 });
      expect((body.note as string).length).toBeLessThanOrEqual(200);
      const headers = await sent[0]!.allHeaders();
      expect([headers.cookie, headers.referer]).toEqual([undefined, undefined]);
      expect(sent[0]!.url()).toBe(`${FEEDBACK_ON}/api/feedback`);
      // Another full try: no second question.
      await again(page);
      await expect(ask).toBeHidden();
      await cutOne(page);
      await summer(page);
      await page.waitForTimeout(3500);
      await expect(ask).toBeHidden();
      expect(sent).toHaveLength(1);
      // One mark in this tab says the question was asked. Nothing else is kept, and a reload doesn't ask again.
      expect(await page.evaluate(() => [localStorage.length, document.cookie, JSON.stringify(sessionStorage)])).toEqual([0, "", '{"cut-here-asked":"yes"}']);
      await page.reload();
      await page.waitForSelector("body[data-ready=yes]");
      await cutOne(page);
      await summer(page);
      await page.waitForTimeout(3500);
      await expect(ask).toBeHidden();
      expect(sent).toHaveLength(1);
      expect(errors).toEqual([]);
    });

    test("flag off: a short code to send back, and nothing leaves the page", async ({ page, baseURL }) => {
      const errors = watch(page);
      await open(page, `${baseURL}/?tree=48`);
      await page.waitForLoadState("networkidle");
      const asked: string[] = [];
      page.on("request", (r) => asked.push(r.url()));
      await expect(page.locator("#ask")).toHaveCount(0);
      await expect(page.locator("#reply")).toBeHidden();
      await cutOne(page);
      await summer(page);
      await expect(page.locator("#reply")).toBeVisible({ timeout: 9000 });
      await expect(page.locator("#reply")).toContainText("This code is your result. If you were asked to try the app, send the code back with one thing that confused you.");
      const held = decodeOne(await page.locator("#reply-code").innerText());
      const number = async (id: string) => parseInt(await page.locator(id).innerText(), 10);
      expect(held).toEqual({ version: 1, score: await number("#lit"), spots: await number("#spots"), cut: await number("#cut"), cuts: 1, tree: 1 });
      await fits(page);
      await shot(page, "reply-code");
      await page.locator("#reply-copy").click();
      await expect(page.locator("#reply-copy")).toHaveText(/Copied|Hold the code/);
      await again(page);
      await expect(page.locator("#reply")).toBeHidden();
      // A new code is not "Copied" yet.
      await cutOne(page);
      await summer(page);
      await expect(page.locator("#reply")).toBeVisible({ timeout: 9000 });
      await expect(page.locator("#reply-copy")).toHaveText("Copy");
      await expect(page.locator("#live")).toContainText("Your code is ready");
      expect(asked).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("the privacy page fits, and says what this build does", async ({ page, baseURL }) => {
      for (const [at, on] of [[baseURL!, false], [FEEDBACK_ON, true]] as const) {
        if (on && noOn) continue;
        const errors = watch(page);
        await page.goto(`${at}/privacy`);
        await expect(page.getByRole("heading", { name: "Privacy" })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
        const text = await page.locator("main").innerText();
        expect(text.includes("Did this help?")).toBe(on);
        // Only the page of a build with the question on tells how a sent answer is kept.
        expect(text.includes("Each answer gets a running number for its day")).toBe(on);
        expect(text.includes("One thing can be sent")).toBe(on);
        expect(errors).toEqual([]);
        await shot(page, `privacy-${on ? "on" : "off"}`);
      }
    });
  });
}

test("flag on, with the real server code: the tap arrives", async ({ page }) => {
  test.skip(noOn, "needs a build with the flag on");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, `${FEEDBACK_ON}/?tree=48`);
  await cutOne(page);
  await summer(page);
  const reply = page.waitForResponse("**/api/feedback");
  await page.locator("[data-answer=yes]").click();
  expect((await reply).status()).toBe(204);
  await expect(page.locator("#ask")).toHaveText("Thanks.");
});

test("flag on, and the store is down: it says so quietly and the tree still works", async ({ page }) => {
  test.skip(noOn, "needs a build with the flag on");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/feedback", (route) => route.fulfill({ status: 503 }));
  await open(page, `${FEEDBACK_ON}/?tree=48`);
  await cutOne(page);
  await summer(page);
  await page.locator("[data-answer=broke]").click();
  await expect(page.locator("#ask")).toContainText("didn't get through");
  await again(page);
  await cutOne(page);
  await summer(page);
});

test("the ten-tree page never asks", async ({ page }) => {
  test.skip(noOn, "needs a build with the flag on");
  await page.goto(`${FEEDBACK_ON}/test`);
  await expect(page.locator("#ask, #reply")).toHaveCount(0);
});

test("flag off: there is no route that answers", async ({ request, baseURL }) => {
  const post = await request.post(`${baseURL}/api/feedback`, { headers: { origin: baseURL! }, data: { answer: "yes", version: 1 } });
  expect(post.status()).toBe(404);
  expect((await request.get(`${baseURL}/api/feedback`)).status()).toBe(404);
});

test("every page has a way to the privacy page", async ({ page, baseURL }) => {
  for (const path of ["/", "/test", "/method"]) {
    await page.goto(`${baseURL}${path}`);
    // On /test it is a button: the page opens over the tree.
    await expect(page.locator('a[href="/privacy"], button[data-page=privacy]')).not.toHaveCount(0);
  }
});
