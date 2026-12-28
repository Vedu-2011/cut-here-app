import { devices, expect, test } from "@playwright/test";
import type { CDPSession, Page } from "@playwright/test";

// What the first tester ran into on a phone, played back with real touch events: thrown out, missed branches, lost while zoomed.
const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];
test.use({ ...phone, launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 120_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "phones only"));

const SIZES = [{ width: 320, height: 568 }, { width: 375, height: 812 }];
const KEY = "cut-here-ten-trees";

async function open(page: Page) {
  await page.goto("/test");
  await page.waitForSelector("body[data-ready=yes]");
}
const progress = (page: Page) => page.locator("#progress");
const saved = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), KEY);

/** A finger: down, some moves, up. Two points = two fingers. */
type Point = { x: number; y: number };
async function touch(cdp: CDPSession, path: Point[][], hold = 0) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: path[0]! });
  for (const points of path.slice(1)) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points });
  if (hold) await new Promise((r) => setTimeout(r, hold));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const line = (from: Point, to: Point, steps = 12): Point[][] => Array.from({ length: steps + 1 }, (_, i) => [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }]);
const middle = async (page: Page, id: string): Promise<Point> => {
  const b = (await page.locator(id).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Cuts one branch from the list, grows the summer and goes on to the next tree, all by touch. */
async function playTree(page: Page, nth = 10) {
  await page.locator("#list-open").tap();
  await page.locator("#list li button").nth(nth).tap();
  await page.locator("#remove").tap();
  await page.waitForTimeout(550);
  await page.locator("#next").tap();
  await expect(page.locator("body")).toHaveAttribute("data-air", "summer");
  await page.waitForTimeout(400);
  await page.locator("#next").tap();
}

for (const viewport of SIZES) test.describe(`${viewport.width} wide`, () => {
  test.use({ viewport, contextOptions: { reducedMotion: "reduce" } });

  test("the tab dies at tree 4: a new one opens on tree 4 with the first three results and the cuts", async ({ page, context }) => {
    await open(page);
    await expect(page.locator("#again")).toBeHidden();
    for (let tree = 1; tree <= 3; tree++) {
      await expect(progress(page)).toHaveText(`Tree ${tree} of 10`);
      await page.waitForTimeout(350);
      await playTree(page);
    }
    await expect(progress(page)).toHaveText("Tree 4 of 10");
    await page.waitForTimeout(350);
    await page.locator("#list-open").tap();
    await page.locator("#list li button").nth(12).tap();
    await page.locator("#remove").tap();
    const before = await saved(page);
    const cut = await page.locator("#cut").textContent();
    expect(before.done).toHaveLength(3);
    expect(before.cuts).toHaveLength(1);
    // As when a phone drops the page from memory: no goodbye, nothing is run.
    await page.close({ runBeforeUnload: false });

    const again = await context.newPage();
    await open(again);
    await expect(again.locator("#again")).toBeVisible();
    await expect(again.locator("#carry-on")).toHaveText("Carry on at tree 4");
    await expect(again.locator("#again button").last()).toHaveText("Start over");
    await again.locator("#carry-on").tap();
    await expect(again.locator("#again")).toBeHidden();
    await expect(progress(again)).toHaveText("Tree 4 of 10");
    await expect(again.locator("#cut")).toHaveText(cut!);
    expect(await saved(again)).toEqual(before);
    // The cut is really on the tree: Undo takes it back.
    await again.locator("#undo").tap();
    await expect(again.locator("#cut")).toHaveText("0%");
  });

  test("starting over takes two presses, and a touch beside the question carries on", async ({ page }) => {
    await open(page);
    await playTree(page);
    await expect(progress(page)).toHaveText("Tree 2 of 10");
    await page.goto("about:blank");
    await open(page);
    await page.touchscreen.tap(viewport.width / 2, 60);
    await expect(page.locator("#again")).toBeHidden();
    await expect(progress(page)).toHaveText("Tree 2 of 10");
    await page.goto("about:blank");
    await open(page);
    await page.locator("#start-over").tap();
    await expect(page.locator("#start-over")).toHaveText("Press again to erase your 1 tree");
    expect((await saved(page)).done).toHaveLength(1);
    await page.locator("#start-over").tap();
    await expect(progress(page)).toHaveText("Tree 1 of 10");
    expect(await saved(page)).toMatchObject({ done: [], cuts: [], seen: false });
  });

  test("a second tab that played on is not overwritten by the first", async ({ page, context }) => {
    await open(page);
    const other = await context.newPage();
    await open(other);
    await playTree(other);
    await expect(progress(other)).toHaveText("Tree 2 of 10");
    await other.close();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(progress(page)).toHaveText("Tree 2 of 10");
  });

  test("the back gesture closes what is open, then asks, and never throws anybody out by itself", async ({ page }) => {
    await page.goto("/privacy");
    await open(page);
    await page.locator("#about-open").tap();
    await page.goBack();
    await expect(page.locator("#about")).toBeHidden();
    await expect(page).toHaveURL(/\/test$/);
    // Again, with nothing touched in between.
    await page.goBack();
    await expect(page.locator("#leave")).toBeVisible();
    await expect(page.locator("#leave-says")).toContainText("You are on tree 1 of 10. Your trees are saved on this device");
    await page.locator("#leave .main").tap();
    await expect(page.locator("#leave")).toBeHidden();
    await expect(page).toHaveURL(/\/test$/);
    await page.goBack();
    await page.locator("#leave-now").tap();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("links to other pages open over the tree, with no new tab and nothing fetched", async ({ page, context }) => {
    await open(page);
    await page.waitForLoadState("networkidle");
    const asked: string[] = [];
    page.on("request", (r) => asked.push(r.url()));
    expect(await page.locator('a[href^="/"]').count(), "links that would leave the page").toBe(0);
    await page.locator("#about-open").tap();
    for (const [button, over] of [["What this score can't show", "#page-method"], ["Privacy", "#page-privacy"]] as const) {
      await page.locator("#about").getByRole("button", { name: button }).tap();
      await expect(page.locator(over)).toBeVisible();
      expect(await page.locator(over).evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
      await page.locator(`${over} [data-close]`).tap();
      await expect(page.locator(over)).toBeHidden();
      await page.locator("#about-open").tap();
    }
    expect(context.pages()).toHaveLength(1);
    expect(asked).toEqual([]);
    expect(await progress(page).textContent()).toBe("Tree 1 of 10");
  });

  test("two fingers zoom the tree and never the page, a pull down reloads nothing, a long press opens no menu", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const stage = await middle(page, "#stage");
    const pinch = (y: number) => Array.from({ length: 11 }, (_, i) => [{ x: stage.x - 20 - i * 6, y }, { x: stage.x + 20 + i * 6, y }]);
    const scale = () => page.evaluate(() => visualViewport!.scale);
    // On the panel, where the page itself used to zoom.
    await touch(cdp, pinch((await middle(page, "#panel")).y));
    expect(await scale()).toBe(1);
    await expect(page.locator("body")).not.toHaveClass(/near/);
    await touch(cdp, pinch(stage.y));
    expect(await scale()).toBe(1);
    await expect(page.locator("body")).toHaveClass(/near/);

    // A pull from the top. The browser's own reload can't be played back here, so check that the page refuses the pull, too.
    let loads = 0;
    page.on("load", () => loads++);
    for (const id of ["#line", "#stage", "#panel"]) {
      const at = await middle(page, id);
      await touch(cdp, line(at, { x: at.x, y: Math.min(at.y + 300, viewport.height - 5) }));
    }
    expect(loads).toBe(0);
    expect(await page.evaluate(() => [scrollY, getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.body).overscrollBehaviorY])).toEqual([0, "none", "none"]);

    await page.evaluate(() => {
      const w = window as unknown as { menus: boolean[] };
      w.menus = [];
      addEventListener("contextmenu", (e) => w.menus.push(e.defaultPrevented));
    });
    for (const id of ["#tree", "#list-open", "#say", "#turn-left"]) await page.locator(id).dispatchEvent("contextmenu", { bubbles: true, cancelable: true });
    expect(await page.evaluate(() => (window as unknown as { menus: boolean[] }).menus)).toEqual([true, true, true, true]);
  });
});
