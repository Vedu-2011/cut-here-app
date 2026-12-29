import type { Cut } from "../contract.ts";
import { askSolver } from "../solver/client.ts";
import type { Asked } from "../solver/client.ts";
import type { Answer, PlannedCut } from "../solver/index.ts";
// The same file client.ts starts. Fetched once with the page, so asking later needs no network.
import workerFile from "../solver/worker.ts?worker&url";
import { badSpot, mapOf, nameOf } from "./branches.ts";
import { engine } from "./engine-port.ts";
import { lostTo, makeCuts, nextSummer, startOfWinter } from "./game.ts";
import type { Moment, Score } from "./game.ts";
import type { TreeScene } from "./scene.ts";
import { TOO_MUCH, amount, percent } from "./story.ts";

/**
 * "Show me a good answer": the solver thinks in its worker, its plan stands on the tree, and its summer stands beside
 * the visitor's own and the uncut tree. The visitor's tree is put aside meanwhile and comes back untouched.
 */

/** A phone gets the quick search and five seconds. */
const PHONE_MS = 5000;
const FALL_MS = 850;

/** The solver may shorten a branch where a real pruner wouldn't. It was tested that way, so its plans stay, and these words say so. */
const NOT_HERE = "On a real tree, cut just above a side branch or bud, not here.";
const SOME_NOT_HERE = "Some of these cuts aren't at a side branch or bud, as they should be on a real tree.";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const onPhone = () => innerWidth < 900 || matchMedia("(pointer: coarse)").matches;

type Step = "off" | "wait" | "plan" | "fall" | "compare";

export interface Host {
  scene: TreeScene | null;
  say(text: string, aloud?: boolean): void;
  /** Only for people who listen to the page. */
  tell(text: string): void;
  clearPins(): void;
  pinCut(cut: Cut, text: string, press: () => void): void;
  pinLabels(): void;
  /** Puts the visitor's tree aside, and says what it was. */
  borrow(): { now: Moment; past: readonly Moment[] };
  /** Puts another moment on the screen. With `from` it plays the summer from there. */
  view(m: Moment, from: Moment | null): void;
  showButtons(): void;
  light(): void;
  opened(): void;
  /** Gives the visitor their own tree back. false = another tree comes right after. */
  giveBack(show: boolean): void;
}

export function goodAnswer(host: Host) {
  let step: Step = "off";
  let asked: Asked | null = null;
  let stopped = false;
  /** The plans the quick phone search made. A plan saved ahead is always from the long one. */
  const quickOnes = new WeakSet<Answer>();
  let bare: Moment;
  let own: Moment;
  let summer: Moment | null = null;
  let answer: Answer;
  let lost: Set<number>[] = [];
  let all = new Set<number>();
  let at: number | null = null;
  /** Goes up whenever the screen moves on, so late work for an old screen is dropped. */
  let turn = 0;
  /** Presses before this moment were meant for the buttons that stood here before. */
  let quiet = 0;
  /** The same tree gives the same plan for as long as the page is open, also when time ran out on a phone. */
  const known = new WeakMap<Moment["tree"], Answer>();

  addEventListener("load", () => void fetch(workerFile, { priority: "low" }).catch(() => {}), { once: true });

  function go(to: Step) {
    step = to;
    turn++;
    quiet = performance.now() + 400;
    const list = document.body.classList;
    list.toggle("answer", to !== "off");
    list.toggle("compare", to === "compare");
    $("do-wait").inert = to !== "wait";
    $("do-plan").inert = to !== "plan" && to !== "fall";
    $("do-compare").inert = to !== "compare";
    $("good-row").hidden = to !== "compare";
    $("good-note").hidden = to !== "compare";
    $("good-done").hidden = to !== "wait";
    host.showButtons();
    $("panel").scrollTop = 0;
  }
  const focus = (id: string) => button(id).focus({ preventScroll: true });
  const line = (text: string) => { $("line").textContent = text; };
  const press = (id: string, work: () => void) => {
    button(id).onclick = (e) => { if (e.timeStamp >= quiet) work(); };
  };

  // ---- 1. Thinking ----

  function open(ready?: Answer) {
    stopped = false;
    const mine = host.borrow();
    own = mine.now;
    bare = startOfWinter(mine);
    summer = null;
    // From the first moment on: red branches show while it still thinks.
    host.opened();
    const before = ready ?? known.get(bare.tree);
    if (before) {
      host.view(bare, null);
      return showPlan(before);
    }
    go("wait");
    host.view(bare, null);
    line("Thinking…");
    host.say("Trying plans on this tree.", false);
    host.tell("Looking for a good answer. You can stop it.");
    const bar = $<HTMLProgressElement>("good-done");
    bar.value = 0;
    const stop = button("good-stop");
    stop.disabled = false;
    stop.textContent = "Stop and show the best so far";
    focus("good-stop");
    let best = "", drawn = -Infinity;
    const mineNow = turn, quick = onPhone();
    asked = askSolver(bare.tree, {
      ...(quick ? { effort: "quick", limitMs: PHONE_MS } as const : { effort: "full" } as const),
      onProgress(p) {
        if (turn !== mineNow) return;
        bar.value = Math.max(bar.value, p.done);
        if (p.tries > 0) $("say").textContent = `${p.tries} plan${p.tries === 1 ? "" : "s"} tried on this tree so far.${best && host.scene ? " The red branches are the best one." : ""}`;
        const now = performance.now();
        const key = p.best?.cuts.map((c) => `${c.node}${c.kind}`).join() ?? "";
        // Not more than three pictures a second, or it only flickers.
        if (!p.best || key === best || now - drawn < 330) return;
        best = key;
        drawn = now;
        const red = new Set(p.best.cuts.flatMap((c) => [...lostTo(bare, c)]));
        host.scene?.mark(red, red);
      },
    });
    asked.answer.then((a) => {
      if (turn !== mineNow) return;
      asked = null;
      if (quick) quickOnes.add(a);
      if (!stopped) known.set(bare.tree, a);
      showPlan(a);
    }, (e: Error) => {
      if (turn !== mineNow) return; // cancelled
      asked = null;
      leave();
      host.say(/no way to cut/.test(e.message)
        ? "This tree is too small for a plan. No set of cuts adds up to about a quarter of it."
        : "That didn't work, and your tree is still here. Try the button once more.");
    });
  }

  // ---- 2. The plan on the tree ----

  function showPlan(a: Answer) {
    answer = a;
    lost = a.cuts.map((c) => lostTo(bare, c));
    all = new Set(lost.flatMap((s) => [...s]));
    go("plan");
    button("good-next").textContent = "See next summer";
    choose(null);
    focus("good-next");
  }

  function planWords() {
    const { cuts, removed, finished } = answer;
    const early = finished ? "" : stopped ? " You stopped it early, so there may be a better one." : " The search was kept short, so there may be a better one.";
    return `${cuts.length} cut${cuts.length === 1 ? " takes" : "s take"} off ${amount(removed)} of the tree. ${host.scene ? "Tap a number" : "Press Next cut"} to see why.${early}${cuts.some((c) => badSpot(bare.tree, c)) ? ` ${SOME_NOT_HERE}` : ""}`;
  }

  /** Which branch, and what to do with it. */
  const name = (c: PlannedCut) => {
    const n = mapOf(bare.tree).byId.get(c.node)!;
    let first = n;
    while (first.axis === "main" && first.parent !== null) first = mapOf(bare.tree).byId.get(first.parent)!;
    const branch = nameOf(bare.tree, first.parent === null ? null : first.id, host.scene?.lens.turn ?? 0);
    return c.kind === "head" ? `${branch}. Shorten it.` : `${branch}. Take it off.`;
  };

  /** One cut and its reason, or null for the whole plan. */
  function choose(i: number | null) {
    at = i;
    host.clearPins();
    answer.cuts.forEach((c, k) => host.pinCut(c, String(k + 1), () => choose(k)));
    if (i !== null) for (const part of document.querySelectorAll(`#marks .number.n${i}`)) part.classList.add("on");
    host.scene?.mark(all, i === null ? all : lost[i]!);
    line(i === null ? "One good way to cut it." : `Cut ${i + 1} of ${answer.cuts.length}`);
    host.say(i === null ? planWords() : `${name(answer.cuts[i]!)} ${answer.cuts[i]!.reason}${badSpot(bare.tree, answer.cuts[i]!) ? `\n${NOT_HERE}` : ""}`);
    $("panel").scrollTop = 0;
  }

  // ---- 3. Next summer, for all three ----

  function grow() {
    if (summer) return compare(false);
    go("fall");
    const mine = turn;
    host.say("The cuts come off. Then one summer goes by.", false);
    button("good-next").textContent = "Growing…";
    // Say so first, then do the work.
    requestAnimationFrame(() => setTimeout(() => {
      if (turn !== mine) return;
      const cut = makeCuts(engine, bare, answer.cuts);
      host.view(cut, null);
      setTimeout(() => {
        if (turn !== mine) return;
        summer = nextSummer(engine, cut);
        if (own.phase === "winter") own = nextSummer(engine, own);
        compare(true, cut);
      }, calm.matches ? 0 : FALL_MS);
    }));
  }

  function row(id: string, s: Score) {
    $(`lit${id}`).textContent = percent(s.lit);
    $(`spots${id}`).textContent = String(s.spots);
    const cut = document.getElementById(`cut${id}`);
    if (!cut) return;
    cut.textContent = s.cut > 0 && s.cut < 0.01 ? "<1%" : percent(s.cut);
    cut.classList.toggle("much", s.cut > TOO_MUCH);
  }

  function compare(first: boolean, from: Moment | null = null) {
    go("compare");
    host.view(summer!, first ? from : null);
    row("", own.score);
    row("-good", summer!.score);
    row("-uncut", own.uncutScore);
    $("good-phone").hidden = !quickOnes.has(answer);
    $("when").textContent = "This summer";
    line("The good answer, one summer later.");
    words();
    focus("good-back");
  }

  function words(aloud = true) {
    host.clearPins();
    host.pinLabels();
    const { score } = summer!, mine = own.score;
    const over = mine.cut > TOO_MUCH ? ` You cut off ${amount(mine.cut)}. Purdue's guide says to stop at 25% in one winter.` : "";
    host.say(`${summer!.story!.verdict}${over}`, false);
    if (aloud) {
      host.tell(`Next summer. Your tree: ${percent(mine.lit)} in good light, ${mine.spots} lit spots, ${amount(mine.cut)} cut off. `
        + `Good answer: ${percent(score.lit)}, ${score.spots} lit spots, ${amount(score.cut)} cut off. `
        + `Never cut: ${percent(own.uncutScore.lit)}, ${own.uncutScore.spots} lit spots. ${$("good-says").textContent}${quickOnes.has(answer) ? ` ${$("good-phone").textContent}` : ""}`);
    }
  }

  // ---- Leaving ----

  /** Ends everything. The worker stops too, if it was still busy. */
  function close(show = false) {
    if (step === "off") return;
    go("off");
    asked?.cancel();
    asked = null;
    host.giveBack(show);
  }
  const leave = () => close(true);

  press("good-stop", () => {
    stopped = true;
    button("good-stop").disabled = true;
    button("good-stop").textContent = "Stopping…";
    asked?.stop();
  });
  press("good-cancel", leave);
  press("good-next", () => { if (step === "plan") grow(); });
  press("good-step", () => { if (step === "plan") choose(at === null ? 0 : (at + 1) % answer.cuts.length); });
  press("good-leave", leave);
  press("good-back", leave);
  press("good-again", () => {
    host.view(bare, null);
    showPlan(answer);
  });
  button("good-light").onclick = () => {
    host.light();
    words(false);
  };

  const list = $<HTMLDialogElement>("cuts");
  press("good-list", () => {
    if (step !== "plan") return;
    list.querySelector("ol")!.replaceChildren(...answer.cuts.map((c, i) => {
      const item = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const title = document.createElement("b");
      title.textContent = `${i + 1}. ${name(c)}`;
      const why = document.createElement("span");
      why.textContent = c.reason;
      b.append(title, why);
      b.onclick = () => {
        list.close();
        choose(i);
      };
      item.append(b);
      return item;
    }));
    list.showModal();
    list.scrollTop = 0;
  });

  return {
    get on() { return step !== "off"; },
    /** `ready`: a finished plan for this tree, saved ahead, so there is nothing to wait for. */
    open(ready?: Answer) { if (step === "off") open(ready); },
    close: () => close(),
    /** Escape: from one cut back to the plan, and from anywhere else back to the visitor's tree. */
    back() {
      if (step === "plan" && at !== null) choose(null);
      else leave();
    },
    /** A tap on the tree. true = it is dealt with. */
    tap(id: number | null): boolean {
      if (step === "compare") {
        if (id !== null) return false;
        words(false);
      } else if (step === "plan") {
        const hit = id === null ? -1 : lost.findIndex((s) => s.has(id));
        choose(hit < 0 ? null : hit);
      }
      return true;
    },
  };
}
