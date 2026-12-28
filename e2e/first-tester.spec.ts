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
    // The second half of a double tap is not a second answer.
    await page.evaluate(() => { document.getElementById("start-over")!.blur(); document.getElementById("start-over")!.click(); document.getElementById("start-over")!.click(); });
    await expect(page.locator("#start-over")).toHaveText("Press again to erase your 1 tree");
    expect((await saved(page)).done).toHaveLength(1);
    await page.waitForTimeout(750);
    await page.locator("#start-over").tap();
    await expect(progress(page)).toHaveText("Tree 1 of 10");
    await expect(page.locator("#next")).toBeFocused();
    expect(await saved(page)).toMatchObject({ done: [], cuts: [], seen: false });
  });

  test("two windows side by side: the one that waits follows the one that plays", async ({ page, context }) => {
    await open(page);
    const other = await context.newPage();
    await open(other);
    await playTree(other);
    await expect(progress(other)).toHaveText("Tree 2 of 10");
    await expect(progress(page)).toHaveText("Tree 2 of 10");
    await page.waitForSelector("body[data-ready=yes]");
    // And back, without the two of them reloading each other for ever.
    await playTree(page);
    await expect(progress(other)).toHaveText("Tree 3 of 10");
    await other.waitForSelector("body[data-ready=yes]");
    let loads = 0;
    for (const p of [page, other]) p.on("load", () => loads++);
    await page.waitForTimeout(1500);
    expect(loads).toBe(0);
    expect((await saved(page)).done).toHaveLength(2);
  });

  test("a browser that stops saving half way never reloads the trees away", async ({ page }) => {
    await open(page);
    await playTree(page);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
    await page.waitForTimeout(350);
    await playTree(page);
    await expect(progress(page)).toHaveText("Tree 3 of 10");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(500);
    await expect(progress(page)).toHaveText("Tree 3 of 10");
    await page.goBack();
    await expect(page.locator("#leave-says")).toContainText("This browser won't save your trees");
  });

  test("a second tab that played on is not overwritten by the first", async ({ page, context }) => {
    // A tab in the background may sleep and hear nothing from the other one.
    await page.addInitScript(() => addEventListener("storage", (e) => e.stopImmediatePropagation(), true));
    await open(page);
    const other = await context.newPage();
    await open(other);
    await playTree(other);
    await expect(progress(other)).toHaveText("Tree 2 of 10");
    await other.close();
    await expect(progress(page)).toHaveText("Tree 1 of 10");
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

  // ---- Easy to tap ----

  const BUTTONS = ["#remove", "#shorten", "#beside", "#bigger", "#next", "#light", "#list-open"];
  const boxes = (page: Page, ids = BUTTONS) => page.evaluate((all) => all.map((id) => {
    const { x, y, width, height } = document.querySelector(id)!.getBoundingClientRect();
    return `${id} ${[x, y, width, height].map(Math.round).join(" ")}`;
  }), ids);
  /** A pressed button dips by one pixel for a moment, so look until it is still. */
  const same = (page: Page, before: string[], ids = BUTTONS) => expect.poll(() => boxes(page, ids), { timeout: 1500 }).toEqual(before);
  const NAME = /^(Low|Middle|High|Top) branch |^The trunk/;

  test("a tap anywhere on the tree's side picks a branch, and says which", async ({ page }) => {
    await open(page);
    const stage = (await page.locator("#stage").boundingBox())!;
    for (const [across, down] of [[0.04, 0.05], [0.9, 0.05], [0.05, 0.6], [0.95, 0.65], [0.5, 0.97], [0.35, 0.4], [0.62, 0.55]] as const) {
      await page.touchscreen.tap(stage.x + stage.width * across, stage.y + stage.height * down);
      await expect(page.locator("#line"), `a tap at ${across}, ${down}`).toHaveText(NAME);
      // Escape lets go, so every tap starts from nothing.
      await page.keyboard.press("Escape");
      await expect(page.locator("#line")).toHaveText("Tap a branch to cut it.");
    }
  });

  test("a slow, shaky press picks a branch, and a drag still turns the tree", async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const at = await middle(page, "#stage");
    await touch(cdp, [[0, 0], [5, 3], [-4, 5], [6, -3], [-5, -4], [4, 5], [-3, 2]].map(([x, y]) => [{ x: at.x - 40 + x!, y: at.y + y! }]), 1200);
    await expect(page.locator("#line")).toHaveText(NAME);
    await page.keyboard.press("Escape");
    await touch(cdp, line({ x: at.x - 60, y: at.y }, { x: at.x + 60, y: at.y }));
    await expect(page.locator("#line")).toHaveText("Tap a branch to cut it.");
  });

  test("no button moves when a branch is picked, cut or let go, and the big one stays put in summer", async ({ page }) => {
    await open(page);
    const start = await boxes(page);
    const at = await middle(page, "#stage");
    await page.touchscreen.tap(at.x - 40, at.y);
    await expect(page.locator("#line")).toHaveText(NAME);
    await same(page, start);
    for (const id of ["#beside", "#bigger", "#beside"]) {
      if (await page.locator(id).isEnabled()) await page.locator(id).tap();
      await same(page, start);
    }
    await page.locator("#beside").tap();
    await page.locator("#remove").tap();
    await same(page, start);
    // Twice on the same spot: the second tap of a double tap does nothing new.
    await expect(page.locator("#remove")).toBeDisabled();
    await page.locator("#light").tap();
    await same(page, start);
    await page.locator("#light").tap();
    await page.waitForTimeout(550);
    await page.locator("#next").tap();
    await expect(page.locator("body")).toHaveAttribute("data-air", "summer");
    const still = ["#next", "#light", "#list-open"];
    await same(page, start.filter((b) => still.includes(b.split(" ")[0]!)), still);
    for (const id of ["#next", "#good", "#rules-open", "#light"]) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
  });

  test("a double tap on a branch cuts nothing", async ({ page }) => {
    await open(page);
    const at = await middle(page, "#stage");
    await page.touchscreen.tap(at.x - 30, at.y);
    const tag = (await page.locator(".tag.press").first().boundingBox())!;
    await page.touchscreen.tap(tag.x + tag.width / 2, tag.y + tag.height / 2);
    await expect(page.locator("#cut")).toHaveText("0%");
    await page.waitForTimeout(700);
    await expect(page.locator(".tag.press").first()).toBeVisible();
    // A finger just beside the word means the tree there. It picks, and never cuts.
    const word = (await page.locator(".tag.press").first().boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const beside = { x: word.x + word.width / 2, y: word.y - 9, radiusX: 14, radiusY: 14 };
    await touch(cdp, [[beside]]);
    await page.waitForTimeout(300);
    await expect(page.locator("#cut")).toHaveText("0%");
    await page.waitForTimeout(700);
    await page.locator(".tag.press").first().tap();
    await expect(page.locator("#cut")).not.toHaveText("0%");
  });

  test("Next branch and Bigger branch reach the branches with no tap on the tree at all", async ({ page }) => {
    await open(page);
    await expect(page.locator("#bigger")).toBeDisabled();
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await page.locator("#beside").tap();
      await expect(page.locator("#line")).toHaveText(NAME);
      seen.add(`${await page.locator("#line").textContent()} ${await page.locator("#remove small").textContent()} ${await page.locator(".mark.cut").first().getAttribute("style")}`);
    }
    expect(seen.size).toBeGreaterThanOrEqual(5);
    await page.locator("#remove").tap();
    await expect(page.locator("#cut")).not.toHaveText("0%");
  });

  // ---- Zoom ----

  test("the tree has the room while somebody picks, and zoom keeps a small whole tree with the picked branch", async ({ page }) => {
    await open(page);
    const stage = (await page.locator("#stage").boundingBox())!;
    // It was 158 and 398 before.
    expect(stage.height).toBeGreaterThan(viewport.width === 320 ? 250 : 450);
    await expect(page.locator("#zoom-out")).toBeHidden();
    await expect(page.locator("#farther")).toBeDisabled();
    await page.locator("#beside").tap();
    await page.locator("#beside").tap();
    const map = () => page.locator("#map").evaluate((c) => {
      const canvas = c as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const count = { wood: 0, picked: 0, seen: 0 };
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 200) continue;
        const near = (r: number, g: number, b: number) => Math.abs(data[i]! - r) + Math.abs(data[i + 1]! - g) + Math.abs(data[i + 2]! - b) < 30;
        if (near(0x1e, 0x15, 0x24)) count.wood++;
        if (near(0xc9, 0x1f, 0x35)) count.picked++;
        if (near(0xf2, 0x62, 0x0f)) count.seen++;
      }
      return count;
    });
    for (let i = 0; i < 4 && await page.locator("#nearer").isEnabled(); i++) {
      await page.locator("#nearer").tap();
      await expect(page.locator("#zoom-out")).toBeVisible();
      await expect(page.locator("#line")).toBeInViewport();
      await page.waitForTimeout(120);
      const seen = await map();
      expect(seen.wood).toBeGreaterThan(100);
      expect(seen.picked).toBeGreaterThan(10);
      expect(seen.seen).toBeGreaterThan(50);
      // The picked branch is on the screen, clear of the small map.
      const cut = (await page.locator(".mark.cut b").first().boundingBox())!;
      expect(cut.x).toBeGreaterThan(stage.x);
      expect(cut.x + cut.width).toBeLessThan(stage.x + stage.width);
      expect(cut.y).toBeGreaterThan(stage.y - 10);
      expect(cut.y + cut.height).toBeLessThan(stage.y + stage.height);
    }
    await expect(page.locator("#nearer")).toBeDisabled();
    // Round and round while zoomed: the picture follows, and no word hides under the map.
    for (let i = 0; i < 5; i++) {
      await page.locator("#beside").tap();
      await page.waitForTimeout(80);
      const over = (await page.locator("#zoom-out").boundingBox())!;
      for (const tag of await page.locator(".tag.press").all()) {
        const t = (await tag.boundingBox())!;
        expect(t.x + t.width > over.x && t.y < over.y + over.height && t.y + t.height > over.y, "a tag under the map").toBe(false);
      }
    }
    await page.locator("#zoom-out").tap();
    await expect(page.locator("#zoom-out")).toBeHidden();
    await expect(page.locator("#farther")).toBeDisabled();
    // Whole tree keeps the picked branch.
    await expect(page.locator("#line")).toHaveText(NAME);
    // Summer comes with the whole tree on the screen.
    await page.locator("#nearer").tap();
    await page.locator("#remove").tap();
    await page.waitForTimeout(550);
    await page.locator("#next").tap();
    await expect(page.locator("body")).toHaveAttribute("data-air", "summer");
    await expect(page.locator("#zoom-out")).toBeHidden();
  });

  // ---- The goal, and a win somebody can see ----

  /** The numbers of ten finished trees, with this many wins, as if somebody had played them. */
  const finish = (page: Page, wins: number) => page.evaluate(([key, wins]) => {
    const s = JSON.parse(localStorage.getItem(key as string)!);
    s.done = Array.from({ length: 10 }, (_, i) => ({ score: 60, spots: 300, cut: 9, cuts: 1, opened: false, helped: i < (wins as number), none: { score: 61, spots: 310 }, rules: { score: 80, spots: 305 } }));
    localStorage.setItem(key as string, JSON.stringify(s));
  }, [KEY, wins] as const);
  const hintReady = (page: Page) => expect(page.locator("#say")).not.toContainText("Looking for one thing", { timeout: 20_000 });

  test("the goal stands on the first screen, and How it works opens the rules over the tree", async ({ page }) => {
    await open(page);
    await expect(page.locator("#say")).toHaveText("Goal: next summer, more of the tree in good light, without losing lit spots. Cut up to 25%.");
    await expect(page.locator("#say")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#so-far")).toBeHidden();
    await expect(page.locator("#about-open")).toHaveText("How it works");
    await page.locator("#about-open").tap();
    await expect(page.locator("#about")).toContainText("How it works");
    await expect(page.locator("#about")).toBeInViewport();
    await expect(page.getByText("About", { exact: true })).toHaveCount(0);
  });

  test("Light view keeps the picked branch, and a hint that comes late leaves a tapped spot alone", async ({ page, context }) => {
    await open(page);
    await page.locator("#list-open").tap();
    await page.locator("#list li button").nth(10).tap();
    await expect(page.locator("#marks .tag")).not.toHaveCount(0);
    const name = await page.locator("#line").innerText();
    const words = await page.locator("#say").innerText();
    const pins = await page.locator("#marks .tag").count();
    for (const on of ["true", "false"]) {
      await page.locator("#light").tap();
      await expect(page.locator("#light")).toHaveAttribute("aria-pressed", on);
      await expect(page.locator("#line")).toHaveText(name);
      await expect(page.locator("#say")).toHaveText(words);
      await expect(page.locator("#marks .tag")).toHaveCount(pins);
      await expect(page.locator("#remove")).toBeEnabled();
    }
    await page.locator("#remove").tap();
    await page.waitForTimeout(550);
    // As slow as an old phone, so the tap comes before the hint.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    await page.locator("#next").tap();
    await expect(page.locator("#say")).toContainText("Looking for one thing");
    const s = (await page.locator("#stage").boundingBox())!;
    const about = /This spot gets|old wood|wood is dead/;
    for (const [x, y] of [[0.5, 0.5], [0.45, 0.4], [0.55, 0.45], [0.5, 0.6]] as const) {
      await page.touchscreen.tap(s.x + s.width * x, s.y + s.height * y);
      if (about.test(await page.locator("#say").innerText())) break;
    }
    const told = await page.locator("#say").innerText();
    expect(told).toMatch(about);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.waitForTimeout(2500);
    await expect(page.locator("#say")).toHaveText(told);
    // A tap beside the tree brings the result back, now with the hint.
    await page.touchscreen.tap(s.x + 6, s.y + s.height - 125);
    await expect(page.locator("#say")).toContainText(/Try (next|one like it)/);
  });

  test("each summer says if it helped, both numbers, one thing to try, and how many helped so far", async ({ page }) => {
    await open(page);
    let helped = 0;
    for (let tree = 1; tree <= 3; tree++) {
      await page.locator("#list-open").tap();
      await page.locator("#list li button").nth(8 + tree).tap();
      await page.locator("#remove").tap();
      await page.waitForTimeout(550);
      await page.locator("#next").tap();
      await expect(page.locator("#when")).toHaveText("This summer");
      await hintReady(page);
      // The summer grows for two seconds, and a press before that only skips to its end. The hint can be quicker.
      await page.waitForTimeout(2100);
      const line = await page.locator("#line").innerText();
      expect(line.replace(/\s+/g, " ")).toMatch(/^Next summer: (that helped|not a win yet)\.$/);
      if (line.includes("that helped")) helped++;
      const [result, hint] = (await page.locator("#say").innerText()).split("\n");
      const num = async (id: string) => Number((await page.locator(id).innerText()).replace("%", ""));
      const light = await num("#lit") - await num("#lit-uncut"), spots = await num("#spots") - await num("#spots-uncut");
      const way = (n: number) => (n === 0 ? "the same" : `${n > 0 ? "up" : "down"} ${Math.abs(n)}`);
      if (!result!.includes("less than a point")) expect(result).toContain(`good light is ${way(light)}`);
      expect(result).toContain(`lit spots are ${way(spots)}`);
      expect(hint).toMatch(/Try (next|one like it)/);
      await expect(page.locator("#so-far")).toHaveText(`Helped on ${helped} of ${tree} so far`);
      // What it says is on the screen without scrolling.
      const say = (await page.locator("#say").boundingBox())!, stack = (await page.locator(".stack").boundingBox())!;
      expect(say.y + say.height).toBeLessThanOrEqual(stack.y + 1);
      await page.locator("#next").tap();
      await expect(progress(page)).toHaveText(`Tree ${tree + 1} of 10`);
      await expect(page.locator("#so-far")).toHaveText(`Helped on ${helped} of ${tree} so far`);
      await page.waitForTimeout(350);
    }
    expect((await saved(page)).done.filter((d: { helped: boolean }) => d.helped)).toHaveLength(helped);
  });

  test("the tree is really painted above a panel that scrolls, in summer and behind the code", async ({ page, context }) => {
    // The page's own rules refuse a picture from outside, so an empty page looks at it.
    const eye = await context.newPage();
    await page.bringToFront();
    // Chrome once took the white panel for a lid over everything, and the tree was gone. The page can't notice that, a picture can.
    const colors = async () => {
      const box = (await page.locator("#stage").boundingBox())!;
      const png = (await page.screenshot({ clip: { ...box, height: Math.floor(box.height) - 8 } })).toString("base64");
      return eye.evaluate(async (png) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const c = document.createElement("canvas");
        c.width = image.width;
        c.height = image.height;
        const g = c.getContext("2d")!;
        g.drawImage(image, 0, 0);
        const { data } = g.getImageData(0, 0, c.width, c.height);
        let green = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 1]! > data[i]! + 12 && data[i + 1]! > data[i + 2]! + 12) green++;
        return green / (data.length / 4);
      }, png);
    };
    await open(page);
    await page.locator("#list-open").tap();
    await page.locator("#list li button").nth(10).tap();
    await page.locator("#remove").tap();
    await page.waitForTimeout(550);
    await page.locator("#next").tap();
    await expect(page.locator("body")).toHaveAttribute("data-air", "summer");
    await hintReady(page);
    await page.waitForTimeout(500);
    expect(await colors()).toBeGreaterThan(0.2);
    await finish(page, 0);
    await page.reload();
    await expect(page.locator("#end")).toBeVisible();
    await page.waitForTimeout(500);
    expect(await colors()).toBeGreaterThan(0.1);
  });

  test("ten trees and no win: it says so, shows one tree done well, and the code is still there after", async ({ page }) => {
    await open(page);
    await playTree(page);
    await expect(progress(page)).toHaveText("Tree 2 of 10");
    await finish(page, 2);
    await page.reload();
    await expect(page.locator("#won")).toHaveText("Your cuts helped on 2 of 10 trees.");
    await expect(page.locator("#one-well")).toBeHidden();
    await expect(page.locator("#ten tbody th")).toHaveText(["1 ✓", "2 ✓", "3", "4", "5", "6", "7", "8", "9", "10"]);

    await finish(page, 0);
    await page.reload();
    await expect(page.locator("#won")).toContainText("None of your trees passed the test this time. That is common on a first try");
    const code = await page.locator("#code").innerText();
    await page.locator("#one-well").tap();
    await expect(progress(page)).toHaveText("Tree 1 again");
    // Worked out ahead, so nobody waits, and a slow phone can't stop it half way.
    await expect(page.locator("#line")).toHaveText("One good way to cut it.");
    await page.waitForTimeout(550);
    await page.locator("#good-next").tap();
    await expect(page.locator("body")).toHaveClass(/compare/, { timeout: 30_000 });
    await page.waitForTimeout(550);
    await expect(page.locator("#say")).toContainText("That helped");
    // Nothing runs off the side.
    const line = (await page.locator("#line span").last().boundingBox())!;
    expect(line.x + line.width).toBeLessThanOrEqual(viewport.width);
    await page.locator("#good-back").tap();
    await expect(page.locator("#next")).toHaveText("Back to my code");
    await page.waitForTimeout(550);
    await page.locator("#next").tap();
    await expect(page.locator("#end")).toBeVisible();
    await expect(progress(page)).toHaveText("All 10 trees done");
    await expect(page.locator("#code")).toHaveText(code);

    // The back gesture here asks too, with words for somebody who is done.
    await page.goBack();
    await expect(page.locator("#leave-says")).toHaveText("All ten trees are done. Your code is saved on this device, so you can come back to it.");
    await page.locator("#leave .main").tap();
    await expect(page.locator("#code")).toHaveText(code);
    await page.locator("#round-again").tap();
    await page.waitForTimeout(750);
    await page.locator("#round-again").tap();
    await expect(progress(page)).toHaveText("Tree 1 of 10");
    await expect(page.locator("#next")).toBeFocused();
  });
});
