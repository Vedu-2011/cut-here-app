import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// The graphics chip draws the tree. Without these, headless Chromium draws it on the processor, a frame a second.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 90_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;
const SIZES = [
  { width: 320, height: 568, touch: true },
  { width: 375, height: 812, touch: true },
  { width: 1440, height: 900, touch: false },
];

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}

/**
 * The page says it is ready just before its first picture. A tap is measured against the picture on the screen, so wait for that
 * picture: it was asked for before the page said ready, so it is drawn before a frame asked for now comes round.
 */
const ready = async (page: Page) => {
  await page.waitForSelector("body[data-ready=yes]");
  await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
};
const score = (page: Page) => page.locator("#score .yours").innerText();

/** After a cut the page ignores its big button for half a second, so a double tap can't grow the summer. */
const afterCut = (page: Page) => page.waitForTimeout(550);

/** Taps across the crown until a branch that can also be shortened lights up. */
async function tapABranch(page: Page, touch: boolean) {
  const box = (await page.locator("#stage").boundingBox())!;
  for (const down of [0.5, 0.4, 0.6]) {
    for (const across of [0.36, 0.62, 0.3, 0.68, 0.42]) {
      const [x, y] = [box.x + box.width * across, box.y + box.height * down];
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      if (await page.locator("#marks .cut").count() === 2) return;
    }
  }
  throw new Error("no branch under any of the taps");
}

for (const { width, height, touch } of SIZES) {
  test.describe(`${width} wide`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });

    test("load, tap a branch, cut, grow, undo, light view", async ({ page }) => {
      const errors = watch(page);
      const shot = async (name: string) => {
        if (!SHOTS) return;
        mkdirSync(SHOTS, { recursive: true });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/${width}-${name}.png` });
      };
      await page.goto("/?tree=48");
      await ready(page);
      await expect(page.locator("#line")).toHaveText("Tap a branch to cut it.");
      await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Make it like my tree" })).toBeEnabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const before = await score(page);
      await shot("1-start");

      // Tap: two marks on the tree, two big buttons.
      await tapABranch(page, touch);
      await expect(page.locator("#marks .cut")).toHaveCount(2);
      for (const id of ["#remove", "#shorten", "#bigger", "#cancel", "#undo", "#new-tree", "#about-open", "#turn-left", "#turn-right"]) {
        const b = (await page.locator(id).boundingBox())!;
        expect(Math.min(b.height, b.width), id).toBeGreaterThanOrEqual(44);
      }
      await shot("2-picked");

      // A mis-tap is one tap to undo.
      await page.locator("#cancel").click();
      await expect(page.locator("#marks .cut")).toHaveCount(0);
      expect(await score(page)).toBe(before);

      // Cut.
      await tapABranch(page, touch);
      await page.getByRole("button", { name: /^Shorten it/ }).click();
      await expect(page.locator("#say")).toContainText(/^You cut off (under 1%|\d+%) of the tree/);
      expect(await score(page)).not.toBe(before);
      await shot("3-cut");

      // Undo the cut, then cut again.
      await page.getByRole("button", { name: "Undo" }).click();
      expect(await score(page)).toBe(before);
      await tapABranch(page, touch);
      await page.getByRole("button", { name: /^Remove whole branch/ }).click();
      const cutScore = await score(page);
      await afterCut(page);

      // Grow: about two seconds, then the sentence, the score and the colour key.
      await page.getByRole("button", { name: "See next summer" }).click();
      await expect(page.locator("#line")).toHaveText("This is next summer.");
      await expect(page.locator("#when")).toHaveText("This summer");
      await expect(page.locator("#key-summer")).toBeVisible();
      await expect(page.locator("#say")).toContainText(/^(That was over 25%, more than Purdue's guide allows in one winter\. )?(Taking that branch off|You took that branch off|With that branch gone)/);
      await page.waitForTimeout(3500);
      expect(await score(page)).not.toBe(cutScore);
      expect(await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const covers = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return [...document.querySelectorAll("#marks .tag")].filter((t) => [...document.querySelectorAll(".round:not([hidden])")].some((b) => covers(box(t), box(b)))).length;
      }), "a tag covers a turn button").toBe(0);
      await expect(page.locator("#lit-uncut")).toHaveText(/^\d+%$/);
      const summer = await score(page);
      await shot("4-summer");

      // Light view.
      const light = page.getByRole("button", { name: "Light view" });
      await light.click();
      await expect(light).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#key-light")).toBeVisible();
      await shot("5-light");
      await light.click();
      await expect(page.locator("#key-light")).toBeHidden();
      expect(await score(page)).toBe(summer);

      // Undo the summer, then the cut.
      await page.getByRole("button", { name: "Undo" }).click();
      expect(await score(page)).toBe(cutScore);
      await page.getByRole("button", { name: "Undo" }).click();
      expect(await score(page)).toBe(before);
      await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
      expect(errors).toEqual([]);
    });
  });
}

test.describe("without a mouse or a finger", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("keys alone: pick from the list, cut, grow, undo", async ({ page }) => {
    const errors = watch(page);
    await page.goto("/?tree=48");
    await ready(page);
    await page.getByRole("button", { name: "Branch list" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Branches, biggest first" })).toBeVisible();
    const rows = page.locator("#list li button");
    expect(await rows.count()).toBeGreaterThan(10);
    const names = await rows.locator("span:first-child").allInnerTexts();
    expect(new Set(names).size).toBe(names.length);
    await rows.nth(2).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#remove")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#next")).toBeFocused();
    await expect(page.locator("#live")).toContainText("You cut off");
    await afterCut(page);
    await page.keyboard.press("Enter");
    await expect(page.locator("#live")).toContainText(/that branch (off|gone)/);
    await page.locator("#undo").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(page.locator("#undo")).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test("Escape lets go of a branch, and closes the list without picking", async ({ page }) => {
    await page.goto("/?tree=48");
    await ready(page);
    await page.locator("#list-open").click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#list")).toBeHidden();
    await expect(page.locator("#marks .cut")).toHaveCount(0);
    await tapABranch(page, false);
    await page.keyboard.press("Escape");
    await expect(page.locator("#marks .cut")).toHaveCount(0);
    await expect(page.locator("#next")).toBeFocused();
  });

  test("every button has a name", async ({ page }) => {
    await page.goto("/?tree=48");
    await ready(page);
    const nameless = await page.locator("button").evaluateAll((all) =>
      all.filter((b) => !(b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).map((b) => b.id));
    expect(nameless).toEqual([]);
  });
});

test("the words on the tree cut too, and old wood never claims a light number", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?tree=48");
  await ready(page);
  await tapABranch(page, false);
  await page.locator(".tag.press", { hasText: "Remove" }).click();
  await expect(page.locator("#say")).toContainText("You cut off");
  await afterCut(page);
  await page.locator("#next").click();
  await page.waitForTimeout(3000);
  const box = (await page.locator("#stage").boundingBox())!;
  for (let up = 40; up < 140; up += 12) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - up);
    if ((await page.locator("#say").innerText()).startsWith("This is old wood")) return;
  }
  throw new Error("never hit the trunk");
});

test("without WebGL the list still works and no marks pile up", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto("/?tree=48");
  await ready(page);
  await expect(page.locator("#live")).toContainText("can't draw the tree");
  await expect(page.locator("#light")).toBeHidden();
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(2).click();
  await expect(page.locator("#say")).toContainText("Take the whole branch off, or shorten it.");
  await page.locator("#remove").click();
  await afterCut(page);
  await page.locator("#next").click();
  await expect(page.locator("#say")).toContainText(/that branch (off|gone)/);
  await expect(page.locator("#marks > *")).toHaveCount(0);
});

for (const [width, height] of [[568, 320], [667, 375], [427, 300], [320, 400]] as const) {
  test(`every button can be reached at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?tree=48");
    await ready(page);
    for (const id of ["#next", "#light", "#list-open", "#mine-open", "#undo", "#about-open", "#turn-left"]) {
      await page.locator(id).scrollIntoViewIfNeeded();
      await expect(page.locator(id)).toBeInViewport({ ratio: 0.95 });
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/small-${width}x${height}.png` });
  });
}

test.describe("reduced motion", () => {
  test.use({ viewport: { width: 375, height: 812 }, contextOptions: { reducedMotion: "reduce" } });

  test("the summer is there at once, nothing moves", async ({ page }) => {
    await page.goto("/?tree=48");
    await ready(page);
    const before = await page.locator("#spots").innerText();
    await page.locator("#next").click();
    await expect(page.locator("#when")).toHaveText("This summer", { timeout: 400 });
    // The first tree's lit spots change in a summer, so this fails if the score is not written.
    await expect(page.locator("#spots")).not.toHaveText(before, { timeout: 400 });
    await expect(page.locator("#spots")).toHaveText(await page.locator("#spots-uncut").innerText(), { timeout: 400 });
    const frames = await page.evaluate(() => new Promise<number>((done) => {
      let n = 0;
      const real = window.requestAnimationFrame;
      window.requestAnimationFrame = (f) => { n++; return real.call(window, f); };
      setTimeout(() => done(n), 800);
    }));
    expect(frames).toBe(0);
  });
});

test("a second press never skips the summer, and five summers end in a new tree", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const wait of [0, 60, 180, 250]) {
    await page.goto("/?tree=48");
    await ready(page);
    const box = (await page.locator("#next").boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(x, y);
    await page.waitForTimeout(wait);
    await page.mouse.click(x, y);
    await page.waitForTimeout(400);
    await expect(page.locator("#when"), `second press after ${wait} ms`).toHaveText("This summer");
  }
  for (let summer = 1; summer < 5; summer++) {
    await page.locator("#next").click();
    await expect(page.locator("#next")).toHaveText("See next summer");
    await page.locator("#next").click();
    await expect(page.locator("#when")).toHaveText("This summer");
    await page.waitForTimeout(350);
  }
  await expect(page.locator("#next")).toHaveText("Start a new tree");
  await page.locator("#next").click();
  await expect(page).toHaveURL(/tree=31/);
  await expect(page.locator("#next")).toHaveText("See next summer");
});

test("every result shows both numbers beside no cuts, in the same size", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?tree=48");
  await ready(page);
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(4).click();
  await page.locator("#remove").click();
  await afterCut(page);
  await page.locator("#next").click();
  await expect(page.locator("#when")).toHaveText("This summer");
  await expect(page.locator("#lit")).toHaveText(/^\d+%$/);
  for (const id of ["#spots", "#spots-uncut"]) await expect(page.locator(id)).toHaveText(/^\d{2,3}$/);
  await expect(page.locator("#cut")).toHaveText(/^\d+%$/);
  const size = (id: string) => page.locator(id).evaluate((e) => getComputedStyle(e).font);
  expect(await size("#spots")).toBe(await size("#lit"));
  await expect(page.locator("#practice")).toHaveCount(0);
});

for (const width of [320, 375, 1440]) {
  test(`the method page says what the score can't show, at ${width}`, async ({ page }) => {
    const errors = watch(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/method");
    await expect(page.getByRole("heading", { name: "What this score can't show" })).toBeVisible();
    await expect(page.locator("main")).toContainText("only 1.2 points");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/method-${width}.png`, fullPage: true });
    await page.getByRole("link", { name: "Cut Here", exact: true }).click();
    await ready(page);
    await page.locator("#about-open").click();
    await page.locator("#about a[href='/method']").click();
    await expect(page).toHaveURL(/method/);
    expect(errors).toEqual([]);
  });
}

test("nothing is stored and nothing leaves the page", async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on("request", (r) => !r.url().startsWith(baseURL!) && !r.url().startsWith("data:") && !r.url().startsWith("blob:") && elsewhere.push(r.url()));
  await page.goto("/");
  await ready(page);
  await page.locator("#next").click();
  await page.waitForTimeout(500);
  expect(elsewhere).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
});
