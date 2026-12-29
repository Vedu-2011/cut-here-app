import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { decode } from "../src/view/result-code.ts";

// "Show me a good answer": ask, watch it think, stop it, read the plan on the tree, and next summer for all three.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
test.describe.configure({ timeout: 180_000 });
test.beforeEach(({}, info) => test.skip(info.project.name !== "phone", "this file sets its own screen sizes"));

const SHOTS = process.env.SHOTS;
const FIXED = "This is one good way to cut it, by this model's score. After three summers with no more pruning its lead is gone.";
const PHONE = "Phones get this quicker, slightly weaker plan. In the test, with time to finish, it left 72.8% in good light, not 74.7%.";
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
async function open(page: Page, path = "/?tree=48") {
  await page.goto(path);
  await page.waitForSelector("body[data-ready=yes]");
}
const line = (page: Page) => page.locator("#line");
const plan = (page: Page) => expect(page.locator("#do-plan")).not.toHaveAttribute("inert", { timeout: 120_000 });
/** The page ignores a press meant for the buttons that stood there before. */
const settle = (page: Page) => page.waitForTimeout(550);

async function ask(page: Page) {
  await page.locator("#good").click();
  await expect(line(page)).toHaveText("Thinking…");
}
/** The answer, without waiting for the long search on a laptop. */
async function answer(page: Page, stop: boolean) {
  await ask(page);
  if (stop) {
    await expect(page.locator("#say")).toContainText("The red branches are the best one", { timeout: 60_000 });
    await page.locator("#good-stop").click();
  }
  await plan(page);
  await settle(page);
}
async function compare(page: Page) {
  await page.locator("#good-next").click();
  await expect(page.locator("body")).toHaveClass(/compare/, { timeout: 20_000 });
  // The numbers settle when the growing is over.
  await page.waitForFunction(() => document.getElementById("marks")!.style.visibility === "");
  await settle(page);
}
const numbers = (page: Page, id: string) => page.locator(`#score tr:has(${id}) td`).allInnerTexts();
/** Every cut with its reason, as the list says it. */
async function cuts(page: Page) {
  await page.locator("#good-list").click();
  const all = await page.locator("#cuts li").allInnerTexts();
  await page.locator("#cuts [data-close]").click();
  return all;
}

for (const { width, height, touch } of SIZES) {
  test.describe(`${width} wide`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
    const shot = async (page: Page, name: string) => {
      if (!SHOTS) return;
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${width}-${name}.png` });
    };
    const fits = async (page: Page, ids: string[]) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const id of ids) {
        await page.locator(id).scrollIntoViewIfNeeded();
        const b = (await page.locator(id).boundingBox())!;
        expect(b.x, id).toBeGreaterThanOrEqual(0);
        expect(b.y, id).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, id).toBeLessThanOrEqual(width);
        expect(b.y + b.height, id).toBeLessThanOrEqual(height + 0.5);
      }
    };

    test("ask, plan on the tree, next summer for all three, and back to my own tree", async ({ page }) => {
      const errors = watch(page);
      await open(page);
      await shot(page, "1-start");
      await fits(page, ["#next", "#good", "#light", "#list-open", "#mine-open"]);
      const before = await page.locator("#score").innerText();

      // It thinks beside the page: the bar moves, the picture keeps moving, and the turn buttons still work.
      await page.evaluate(() => {
        const w = window as unknown as { gap: number };
        w.gap = 0;
        let last = performance.now();
        const look = () => {
          const now = performance.now();
          w.gap = Math.max(w.gap, now - last);
          last = now;
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await ask(page);
      expect(page.workers()).toHaveLength(1);
      await fits(page, ["#good-stop", "#good-cancel", "#good-done"]);
      await expect(page.locator("#say")).toContainText(/\d+ plans? tried on this tree so far/, { timeout: 30_000 });
      await page.locator("#turn-right").click();
      await expect.poll(() => page.locator("#good-done").evaluate((b: HTMLProgressElement) => b.value)).toBeGreaterThan(0);
      if (!touch) {
        await expect(page.locator("#say")).toContainText("The red branches are the best one", { timeout: 60_000 });
        await shot(page, "2-think");
        await page.locator("#good-stop").click();
      }
      await plan(page);
      expect(await page.evaluate(() => (window as unknown as { gap: number }).gap)).toBeLessThan(1000);
      expect(page.workers()).toHaveLength(0);
      await settle(page);

      // Every cut has its number on the tree, in order.
      await expect(line(page)).toHaveText("One good way to cut it.");
      const count = Number((await page.locator("#say").innerText()).match(/^(\d+) cuts? takes? off (\d+)% of the tree/)![1]);
      const tags = page.locator("#marks .tag.number");
      await expect(tags).toHaveText(Array.from({ length: count }, (_, i) => String(i + 1)));
      await shot(page, "3-plan");
      const stage = (await page.locator("#stage").boundingBox())!;
      const boxes = await tags.evaluateAll((all) => all.map((t) => { const b = t.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] as const; }));
      for (const [i, [x, y]] of boxes.entries()) {
        expect(x > stage.x && x < stage.x + stage.width && y > stage.y && y < stage.y + stage.height, `number ${i + 1} is on the picture`).toBe(true);
        for (const [x2, y2] of boxes.slice(i + 1)) expect(Math.hypot(x - x2, y - y2), "numbers don't cover each other").toBeGreaterThan(20);
      }

      // A tap on a number gives that cut's own reason, the same words as in the list.
      const list = await cuts(page);
      expect(list).toHaveLength(count);
      for (const i of [0, Math.floor(count / 2), count - 1]) {
        // The numbers are drawn anew after each choice, and get their places with the next picture.
        await expect.poll(async () => (await tags.nth(i).boundingBox())!.x).toBeGreaterThan(stage.x);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const b = (await tags.nth(i).boundingBox())!;
        if (touch) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        await expect(line(page)).toHaveText(`Cut ${i + 1} of ${count}`);
        const reason = list[i]!.split("\n").filter(Boolean).at(-1)!;
        expect(reason).toMatch(/spots?|dead|cross|light|shade/);
        await expect(page.locator("#say")).toContainText(reason);
        await expect(page.locator("#marks .tag.number.on")).toHaveText(String(i + 1));
      }
      await shot(page, "4-cut");
      await fits(page, ["#good-next", "#good-step", "#good-list", "#good-leave"]);

      // All three, three numbers each, in the same size.
      await compare(page);
      await expect(page.locator("#good-row")).toBeVisible();
      const [mine, good, none] = [await numbers(page, "#lit"), await numbers(page, "#lit-good"), await numbers(page, "#lit-uncut")];
      for (const row of [mine, good, none]) {
        expect(row).toHaveLength(3);
        expect(row.join(" ")).toMatch(/^\d+% \d+ \d+%$/);
      }
      // I cut nothing, so my tree is the tree that was never cut.
      expect(mine).toEqual(none);
      expect(parseInt(good[2]!)).toBeLessThanOrEqual(25);
      const sizes = await page.locator("#score tbody tr:visible td").evaluateAll((all) => all.map((t) => { const s = getComputedStyle(t); return `${s.fontSize} ${s.fontWeight}`; }));
      expect(sizes).toHaveLength(9);
      expect(new Set(sizes).size).toBe(1);
      await expect(page.locator("#good-says")).toHaveText(FIXED);
      await expect(page.locator("#good-note")).toContainText(/On 80 practice trees .* \d+\.\d points .* \d+\.\d points behind/);
      // The quick search says that it is the weaker one. The long search has nothing to say here.
      const quick = await page.evaluate(() => innerWidth < 900 || matchMedia("(pointer: coarse)").matches);
      expect(quick).toBe(touch);
      if (quick) await expect(page.locator("#good-phone")).toHaveText(PHONE);
      await expect(page.locator("#good-phone")).toBeVisible({ visible: quick });
      await shot(page, "5-compare");
      await fits(page, ["#good-row", ...(quick ? ["#good-phone"] : []), "#good-says", "#good-back", "#good-again", "#good-light"]);

      await page.locator("#good-light").click();
      await expect(page.locator("#good-light")).toHaveAttribute("aria-pressed", "true");
      await page.locator("#good-again").click();
      await expect(tags).toHaveCount(count);
      await settle(page);
      await page.locator("#good-leave").click();

      // My tree is as I left it.
      await expect(page.locator("body")).not.toHaveClass(/answer/);
      await expect(page.locator("#marks .number")).toHaveCount(0);
      expect(await page.locator("#score").innerText()).toBe(before);
      await expect(page.locator("#good-note")).toBeHidden();
      expect(errors).toEqual([]);
    });

    test("Stop gives the best so far and the worker is gone, and so is it when I leave", async ({ page }) => {
      const errors = watch(page);
      await open(page);
      await ask(page);
      await expect(page.locator("#say")).toContainText("The red branches are the best one", { timeout: 60_000 });
      expect(page.workers()).toHaveLength(1);
      const at = Date.now();
      await page.locator("#good-stop").click();
      await plan(page);
      console.log(`${width}: answer ${Date.now() - at} ms after Stop`);
      expect(page.workers()).toHaveLength(0);
      await expect(page.locator("#say")).toContainText(/You stopped it early|Tap a number to see why\.( Some of these cuts aren't at a side branch or bud, as they should be on a real tree\.)?$/);
      expect(await page.locator("#marks .tag.number").count()).toBeGreaterThan(0);
      await settle(page);
      await page.locator("#good-leave").click();
      await settle(page);

      // Leaving in the middle ends the work too, and nothing comes up later.
      await ask(page);
      await expect.poll(() => page.workers().length).toBe(1);
      await settle(page);
      await page.locator("#good-cancel").click();
      await expect.poll(() => page.workers().length).toBe(0);
      await page.waitForTimeout(1500);
      await expect(page.locator("body")).not.toHaveClass(/answer/);
      await expect(page.locator("#marks .number")).toHaveCount(0);

      // A new tree in the middle of it ends it as well.
      await settle(page);
      await ask(page);
      await expect.poll(() => page.workers().length).toBe(1);
      await page.locator("#new-tree").click();
      await expect.poll(() => page.workers().length).toBe(0);
      await expect(page.locator("body")).not.toHaveClass(/answer/);
      expect(errors).toEqual([]);
    });

    test("nothing is asked for after the page has loaded, and it works without a network", async ({ page, context }) => {
      const errors = watch(page);
      await open(page);
      await page.waitForLoadState("networkidle");
      const net = await context.newCDPSession(page);
      await net.send("Network.enable");
      // What really goes out. The worker's file is already here, so the browser doesn't ask for it again.
      const out: string[] = [], kept = new Set<string>();
      net.on("Network.requestServedFromCache", (e) => kept.add(e.requestId));
      net.on("Network.responseReceived", (e) => { if (!kept.has(e.requestId) && !e.response.fromDiskCache) out.push(e.response.url); });
      await context.setOffline(true);
      await answer(page, !touch);
      await compare(page);
      await page.locator("#good-back").click();
      await expect(page.locator("body")).not.toHaveClass(/answer/);
      expect(out).toEqual([]);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
    });

    test("/test: the button comes only after my own summer, and the code says I opened it", async ({ page }) => {
      const errors = watch(page);
      await open(page, "/test");
      await expect(page.locator("#good")).toBeHidden();
      await page.locator("#list-open").click();
      await page.locator("#list li button").nth(12).click();
      await expect(page.locator("#good")).toBeHidden();
      await page.locator("#remove").click();
      await page.waitForTimeout(550);
      await expect(page.locator("#good")).toBeHidden();
      await page.locator("#next").click();
      await expect(page.locator("#next")).toHaveText("Next tree");
      // Pressed while my own summer still grows: that only ends the growing. My own result comes first.
      await page.locator("#good").click();
      await expect(page.locator("body")).not.toHaveClass(/answer/);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cut-here-ten-trees")!).opened)).toBe(false);
      await page.waitForFunction(() => document.getElementById("marks")!.style.visibility === "");
      await settle(page);
      await expect(page.locator("#good")).toBeVisible();
      await fits(page, ["#next", "#good"]);
      const mine = await numbers(page, "#lit");
      const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("cut-here-ten-trees")!));
      expect((await kept()).opened).toBe(false);

      await answer(page, !touch);
      expect((await kept()).opened).toBe(true);
      await shot(page, "test-1-plan");
      await compare(page);
      expect(await numbers(page, "#lit")).toEqual(mine);
      await expect(page.locator("#good-phone")).toBeVisible({ visible: touch });
      // The words of /method open over the tree, and the result is in them here too.
      await page.locator("#good-note .link").click();
      await expect(page.locator("dialog[open] #final")).toBeVisible();
      await page.keyboard.press("Escape");
      await shot(page, "test-2-compare");
      await fits(page, ["#good-says", "#good-back"]);

      // Still my own summer after a reload, and still marked as opened.
      await page.reload();
      await page.waitForSelector("body[data-ready=yes]");
      expect(await numbers(page, "#lit")).toEqual(mine);
      expect((await kept()).opened).toBe(true);
      await settle(page);
      await page.locator("#next").click();
      await expect(page.locator("#progress")).toHaveText("Tree 2 of 10");
      await expect(page.locator("#good")).toBeHidden();
      const state = await kept();
      expect(state.opened).toBe(false);
      expect(state.done[0]).toMatchObject({ opened: true, score: parseInt(mine[0]!), spots: Number(mine[1]) });

      // The rest of the round, filled in, to read the code itself.
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem("cut-here-ten-trees")!);
        while (s.done.length < 10) s.done.push({ ...s.done[0], opened: false });
        localStorage.setItem("cut-here-ten-trees", JSON.stringify(s));
      });
      await page.reload();
      const code = decode(await page.locator("#code").innerText());
      expect(code.opened).toEqual([true, ...Array(9).fill(false)]);
      expect(code.trees[0]).toMatchObject({ score: parseInt(mine[0]!), spots: Number(mine[1]), cuts: 1 });
      expect(errors).toEqual([]);
    });
  });
}

test.describe("on a laptop, the long search", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false });

  test("the same tree gives the same plan", async ({ page }) => {
    const plans: string[][] = [];
    for (let i = 0; i < 2; i++) {
      await open(page, "/?tree=89");
      const at = Date.now();
      await answer(page, false);
      console.log(`long search ${i + 1}: ${((Date.now() - at) / 1000).toFixed(1)} s`);
      await expect(page.locator("#say")).not.toContainText("stopped");
      plans.push(await cuts(page));
    }
    expect(plans[0]!.length).toBeGreaterThan(3);
    expect(plans[1]).toEqual(plans[0]);
  });
});

test("on a phone, asking twice gives the same plan, also when time ran out", async ({ page }) => {
  await open(page);
  await answer(page, false);
  const first = await cuts(page);
  await page.locator("#good-leave").click();
  await settle(page);
  // My own cuts change nothing: the plan is for the tree as this winter began.
  await page.locator("#list-open").click();
  await page.locator("#list li button").nth(10).click();
  await page.locator("#remove").click();
  await page.waitForTimeout(550);
  await page.locator("#good").click();
  await plan(page);
  await settle(page);
  expect(await cuts(page)).toEqual(first);
  await compare(page);
  // Now my row is my own cut, not the uncut tree.
  expect((await numbers(page, "#lit"))[2]).not.toBe("0%");
});

test("Escape goes back one step at a time, and keys alone are enough", async ({ page }) => {
  await open(page);
  await page.locator("#good").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#good-stop")).toBeFocused();
  await plan(page);
  await settle(page);
  await expect(page.locator("#good-next")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(/^Cut 1 of/);
  await page.keyboard.press("Escape");
  await expect(line(page)).toHaveText("One good way to cut it.");
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toHaveClass(/answer/);
});

test("straight after the example, my row says it is mine", async ({ page }) => {
  await open(page, "/");
  await expect(page.locator("#whose")).toHaveText("One cut", { timeout: 20_000 });
  await answer(page, false);
  await compare(page);
  await expect(page.locator("#whose")).toHaveText("Your tree");
  await expect(page.locator("#tree")).toHaveAttribute("aria-label", /^The tree next summer: \d+ lit spots/);
});

test("a kept plan never says I stopped it, and Light view comes back the way I left it", async ({ page }) => {
  await open(page);
  await page.locator("#light").click();
  await answer(page, false);
  await expect(page.locator("#tree")).toHaveAttribute("aria-label", /^A fruit tree in winter with \d+ branches\.$/);
  await page.locator("#good-leave").click();
  await expect(page.locator("#light")).toHaveAttribute("aria-pressed", "true");
  await settle(page);
  await page.locator("#new-tree").click();
  await settle(page);
  await ask(page);
  await settle(page);
  await page.locator("#good-stop").click();
  await plan(page);
  await settle(page);
  await expect(page.locator("#say")).toContainText("You stopped it early");
  await page.locator("#good-leave").click();
  await settle(page);
  await page.locator("#undo").click();
  await settle(page);
  await page.locator("#good").click();
  await plan(page);
  await expect(page.locator("#say")).not.toContainText("You stopped it");
});

test("without a picture it still gives the plan in words", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await open(page);
  await answer(page, false);
  await expect(page.locator("#say")).toContainText("Press Next cut to see why");
  await page.locator("#good-step").click();
  await expect(line(page)).toHaveText(/^Cut 1 of/);
  await compare(page);
  await expect(page.locator("#good-says")).toHaveText(FIXED);
  await expect(page.locator("#good-light")).toBeHidden();
});

test("on a slowed phone and slow network, the example is on screen in under 3 seconds", async ({ browser, baseURL }) => {
  // 375 by 812 at 3x, 1.6 Mbps down, 150 ms a request, processor slowed 4 times, nothing kept. The middle of three.
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const slow = await context.newCDPSession(page);
    await slow.send("Network.enable");
    await slow.send("Network.setCacheDisabled", { cacheDisabled: true });
    await slow.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 });
    await slow.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const look = () => {
        if (document.querySelector("#marks .cut") && document.body.dataset.ready === "yes") (window as unknown as { shown: number }).shown = performance.now();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto(baseURL!, { waitUntil: "commit" });
    times.push(await (await page.waitForFunction(() => (window as unknown as { shown?: number }).shown, null, { timeout: 60_000 })).jsonValue() as number);
    await context.close();
  }
  console.log(`example on screen after ${times.map((t) => (t / 1000).toFixed(2)).join(", ")} s`);
  expect(times.sort((a, b) => a - b)[1]).toBeLessThan(3000);
});
