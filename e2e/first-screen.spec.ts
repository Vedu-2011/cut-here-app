import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// The first screen: the example, handing over, and "Make it like my tree".
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 60_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;
const SIZES = [{ width: 320, height: 568 }, { width: 375, height: 812 }, { width: 1440, height: 900 }];

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}
const line = (page: Page) => page.locator("#line");
const ready = (page: Page) => page.waitForSelector("body[data-ready=yes]");

for (const size of SIZES) {
  test.describe(`${size.width} wide`, () => {
    test.use({ viewport: size, hasTouch: size.width < 900 });
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${size.width}-${name}.png` });
    };

    test("the example plays by itself, then it's the visitor's turn", async ({ page }) => {
      const errors = watch(page);
      await page.goto("/");
      await expect(line(page)).toHaveText("Watch one cut.");
      await expect(page.locator("#marks .cut")).toHaveCount(1);
      await shot(page, "example-1-mark");
      await expect(line(page)).toHaveText("One cut.");
      await shot(page, "example-2-cut");
      await expect(line(page)).toHaveText("One summer later.");
      await expect(page.locator("#say")).toContainText("lit spots");
      await page.waitForTimeout(2600);
      await shot(page, "example-3-summer");
      await expect(line(page)).toHaveText("Your turn. Tap a branch.", { timeout: 9000 });
      // Both numbers, each beside the same tree with no cut, and how much wood came off.
      await expect(page.locator("#when")).toHaveText("Example");
      for (const id of ["#lit", "#lit-uncut", "#cut"]) await expect(page.locator(id)).toHaveText(/^\d+%$/);
      for (const id of ["#spots", "#spots-uncut"]) await expect(page.locator(id)).toHaveText(/^\d{2,3}$/);
      await expect(page.locator("#say")).toContainText(/^In the example, that helped/);
      await expect(page.locator("body")).toHaveAttribute("data-air", "winter");
      await expect(page.locator("#undo")).toBeDisabled();
      // The one test result, whole and on the screen, with the way to its limits.
      await expect(page.locator("#final")).toHaveText("On 240 trees it had never seen, the app's plan left 74.7% of young wood in good light; the simple pruning rule left 68.4%. Computer-grown trees, one summer later. How it was tested");
      await expect(page.locator("#final")).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector("main")!.scrollHeight - innerHeight])).toEqual([size.width, 0]);
      await shot(page, "example-4-your-turn");
      // Plays once.
      await page.waitForTimeout(1500);
      await expect(line(page)).toHaveText("Your turn. Tap a branch.");
      expect(errors).toEqual([]);
    });

    for (const when of ["Watch one cut.", "One cut.", "One summer later."]) {
      test(`a tap during "${when}" hands over at once`, async ({ page }) => {
        await page.goto("/");
        await expect(line(page)).toHaveText(when);
        // The tap and the answer to it, timed inside the page.
        const took = await page.evaluate(() => {
          const at = document.getElementById("stage")!.getBoundingClientRect();
          const from = performance.now();
          document.getElementById("tree")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: at.left + 5, clientY: at.top + 5, pointerId: 77, button: 2 }));
          return { ms: performance.now() - from, line: document.getElementById("line")!.textContent };
        });
        expect(took.line).toBe("Tap a branch to cut it.");
        expect(took.ms).toBeLessThan(200);
        await expect(page.locator("#whose")).toHaveText("Your tree");
        await expect(page.locator("#marks > *")).toHaveCount(0);
        // The example never comes back.
        await page.waitForTimeout(2500);
        await expect(line(page)).toHaveText("Tap a branch to cut it.");
        await expect(page.locator("body")).toHaveAttribute("data-air", "winter");
      });
    }

    test("one tap on a branch during the example picks that branch", async ({ page }) => {
      await page.goto("/");
      await expect(line(page)).toHaveText("Watch one cut.");
      const at = async () => (await page.locator("#marks .mark b").boundingBox())!;
      // The mark is put in its place on the first frame.
      await expect.poll(async () => (await at()).y).toBeGreaterThan(100);
      const mark = await at();
      await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
      await expect(page.locator("#remove")).toBeVisible();
      await expect(page.locator("#marks .cut")).not.toHaveCount(0);
    });

    test("less motion: before and after side by side", async ({ page }) => {
      const errors = watch(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.locator("#pair")).toBeVisible();
      const [a, b] = [(await page.locator("#pair-before").boundingBox())!, (await page.locator("#pair-after").boundingBox())!];
      expect(a.y).toBe(b.y);
      expect(a.x + a.width).toBeLessThan(b.x);
      expect(Math.min(a.width, a.height)).toBeGreaterThan(100);
      // Both are real pictures: more than a few colours in each.
      for (const id of ["pair-before", "pair-after"]) expect(await page.evaluate((id) => {
        const c = document.getElementById(id) as HTMLCanvasElement;
        const copy = new OffscreenCanvas(c.width, c.height).getContext("2d")!;
        copy.drawImage(c, 0, 0);
        const d = copy.getImageData(0, 0, c.width, c.height).data;
        const seen = new Set<number>();
        for (let i = 0; i < d.length; i += 404) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
        return seen.size;
      }, id), id).toBeGreaterThan(50);
      await expect(page.locator("#say")).toContainText(/^In the example, that helped/);
      await shot(page, "example-still");
      // The press itself hands over and hides the pictures, so this is a plain click at that place.
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await expect(page.locator("#pair")).toBeHidden();
      await expect(line(page)).toHaveText("Tap a branch to cut it.");
      expect(errors).toEqual([]);
    });

    test("How it was tested opens the test and its limits", async ({ page, context }) => {
      await page.goto("/?tree=48");
      await ready(page);
      const opened = context.waitForEvent("page");
      await page.locator("#final a").click();
      const method = await opened;
      await expect(method.locator("#the-test")).toBeInViewport();
      await expect(method.locator("#final")).toBeVisible();
      expect(await method.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width);
    });

    test("Make it like my tree: three choices, the same tree each time, nothing kept", async ({ page }) => {
      const errors = watch(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?tree=48");
      await ready(page);
      const sent: string[] = [];
      page.on("request", (r) => sent.push(r.url()));
      const pick = async (...values: string[]) => {
        await page.locator("#mine-open").click();
        for (const v of values) await page.locator(`#mine label:has(input[value=${v}])`).click();
      };
      const grown = async () => {
        await page.locator("#mine-grow").click();
        await expect(page.locator("#mine")).toBeHidden();
        await expect(page.locator("#say")).toContainText("This is a practice tree shaped like yours, not a scan of your tree.");
        return page.locator("#score .yours").innerText();
      };
      await pick("older", "bowl", "crowded");
      await expect(page.locator("#mine-note")).toHaveText("This is a practice tree shaped like yours, not a scan of your tree.");
      for (const label of await page.locator("#mine label").all()) expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(page.locator("#mine-grow")).toBeInViewport({ ratio: 1 });
      await shot(page, "my-tree-pick");
      const crowded = await grown();
      await shot(page, "my-tree-grown");
      await pick("open");
      const open = await grown();
      expect(open).not.toBe(crowded);
      await pick("crowded");
      expect(await grown()).toBe(crowded);

      // A tree planted this year: the other two questions are off, and the page says why.
      await pick("new");
      await expect(page.locator("#mine .later:disabled")).toHaveCount(2);
      await expect(page.locator("#mine-note")).toContainText("no shape yet");
      await grown();

      expect(new URL(page.url()).search).toBe("");
      expect(sent).toEqual([]);
      expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
      // Undo goes back to the tree from before, address and all.
      for (let i = 0; i < 4; i++) await page.locator("#undo").click();
      await expect(page).toHaveURL(/tree=48/);
      expect(errors).toEqual([]);
    });
  });
}

test("an address that asks for a tree gets no example", async ({ page }) => {
  await page.goto("/?tree=57");
  await ready(page);
  await expect(line(page)).toHaveText("Tap a branch to cut it.");
});

test("a link with a newsletter's words behind it still opens on the example", async ({ page }) => {
  await page.goto("/?utm_source=news");
  await expect(line(page)).toHaveText("Watch one cut.");
});

test("the big button during the example only stops it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#next")).toHaveText("Try it yourself");
  await page.locator("#next").click();
  await expect(page.locator("#next")).toHaveText("See next summer");
  await page.waitForTimeout(800);
  await expect(page.locator("#when")).toHaveText("Last summer");
});
