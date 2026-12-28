import { copyText } from "./view/copy.ts";
import { engine } from "./view/engine-port.ts";
import { dress } from "./view/look.ts";
import { openScene } from "./view/open-scene.ts";
import { openPage } from "./view/page.ts";
import { stay } from "./view/stay.ts";
import { percent } from "./view/story.ts";
import { LIMIT, TEN, TenTrees } from "./view/ten-trees.ts";
import type { Moment } from "./view/game.ts";
import type { Store } from "./view/ten-trees.ts";
import type { Answer } from "./solver/index.ts";
import treeOnePlan from "./view/tree-one-plan.json";

// The /test page: ten set trees, then a code to send back. Nothing leaves the page.

const $ = (id: string) => document.getElementById(id)!;

const dialog = (id: string) => $(id) as HTMLDialogElement;

/**
 * Progress lives in this browser, on this device, and is saved after every cut. A closed tab, a call or a phone that
 * drops the page from memory loses nothing. A browser that refuses storage still plays all ten trees in one go.
 */
const KEY = "cut-here-ten-trees";
const read = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};
/** What this tab read or saved last. If something else is there later, another tab has played on. */
let mine = read();
/** The browser refused the last save, so what is stored is behind what is on the screen. */
let refused = false;
const store: Store = {
  read,
  write(text) {
    try {
      localStorage.setItem(KEY, text);
      mine = text;
      refused = false;
    } catch {
      refused = true;
      // A reload will start over, so don't promise anything else.
      $("saved").textContent = "This browser won't save your progress, so don't close or reload the page before you have your code.";
    }
  },
};
const saves = () => !refused && mine !== null && read() === mine;
/** Another tab or window played on: show that, before this one saves over it. */
function catchUp() {
  const there = read();
  if (!refused && there !== null && there !== mine) location.reload();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) catchUp(); });
addEventListener("storage", catchUp);

const game = new TenTrees(engine, store);
let rules: ReturnType<TenTrees["rules"]> | null = null;
/** What the page showed last: the player's own tree, never the good answer. */
let own = game.moments.at(-1)!;

function over(yes: boolean) {
  document.body.classList.toggle("over", yes);
  $("end").hidden = !yes;
}

function showEnd() {
  over(true);
  $("progress").textContent = "All 10 trees done";
  $("line").textContent = "Thank you!";
  $("so-far").textContent = "";
  $("won").textContent = game.helped ? `Your cuts helped on ${game.helped} of ${TEN.length} trees.`
    : "None of your trees passed the test this time. That is common on a first try: on these ten trees, only about 1 in 4 single cuts helps.";
  $("one-well").hidden = game.helped > 0;
  $("code").textContent = game.code;
  const { done } = game;
  document.querySelector("#ten tbody")!.replaceChildren(...done.map((d, i) => {
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = d.helped ? `${i + 1} ✓` : String(i + 1);
    name.setAttribute("aria-label", `Tree ${i + 1}${d.helped ? ", helped" : ""}`);
    const cells = [...[d, d.none, d.rules].flatMap((x) => [`${x.score}%`, String(x.spots)]), `${d.cut}%`];
    row.append(name, ...cells.map((textContent) => Object.assign(document.createElement("td"), { textContent })));
    return row;
  }));
  const mean = (of: (d: (typeof done)[number]) => number) => Math.round(done.reduce((sum, d) => sum + of(d), 0) / done.length);
  const means = [
    `${mean((d) => d.score)}%`, mean((d) => d.spots), `${mean((d) => d.none.score)}%`, mean((d) => d.none.spots),
    `${mean((d) => d.rules.score)}%`, mean((d) => d.rules.spots), `${mean((d) => d.cut)}%`,
  ];
  document.querySelectorAll("#ten tfoot td").forEach((cell, i) => { cell.textContent = String(means[i]); });
  $("end-title").focus({ preventScroll: true });
}

$("copy").onclick = async () => {
  const copied = await copyText($("code"));
  $("copy").textContent = copied ? "Copied" : "Press and hold the code to copy it";
  $("live").textContent = copied ? "The code is copied." : "Copying didn't work. Select the code and copy it by hand.";
};
$("rules-open").onclick = () => ($("rules") as HTMLDialogElement).showModal();

/** Tree 1, uncut, while it is on the screen once more after the round. */
let again: Moment | null = null;
$("one-well").onclick = () => {
  const moments = game.firstAgain();
  again = moments[0]!;
  over(false);
  page.show(moments);
  page.good(treeOnePlan as Answer);
};

const wasOver = game.finished;
const page = openPage(openScene(), {
  opening: game.moments,
  limit: LIMIT,
  nextWords: () => (game.finished ? "Back to my code" : game.number < TEN.length ? "Next tree" : "Get my code"),
  opened() {
    // After the tenth tree the code stands. Looking at tree 1 again changes nothing in it.
    if (game.finished) return;
    game.opened = true;
    game.keep(own);
  },
  shown(now) {
    if (game.finished && !again) return;
    const summer = now.phase === "summer";
    $("progress").textContent = again ? "Tree 1 again" : `Tree ${game.number} of ${TEN.length}`;
    const played = game.done.length + Number(summer);
    $("so-far").textContent = again || played === 0 ? "" : `Helped on ${game.helped + Number(summer && now.story!.helped)} of ${played} so far`;
    $("rules-row").style.visibility = summer ? "" : "hidden";
    if (summer) {
      rules = game.rules(again ?? undefined);
      $("lit-rules").textContent = percent(rules.lit);
      $("spots-rules").textContent = String(rules.spots);
      $("cut-rules").textContent = percent(rules.cut);
    }
    if (again) return;
    own = now;
    game.keep(now);
  },
  next(now) {
    if (again) {
      again = null;
      showEnd();
      return null;
    }
    const next = game.next(now, rules!);
    if (!next) showEnd();
    return next;
  },
});

// ---- Coming back, starting over, and not leaving by accident ----

const treesDone = () => (game.done.length === 1 ? "1 tree" : `${game.done.length} trees`);
/** Starting over throws work away, so it takes two presses of the same button. A double tap is only the first one. */
function startOver(id: string, then: () => void) {
  const b = $(id);
  const words = b.textContent;
  let sure = false, since = 0;
  const calm = () => {
    sure = false;
    b.textContent = words;
  };
  b.onclick = (e) => {
    if (!sure) {
      sure = true;
      since = e.timeStamp + 700;
      b.textContent = `Press again to erase ${game.done.length ? `your ${treesDone()}` : "your cuts"}`;
      return;
    }
    if (e.timeStamp < since) return;
    calm();
    then();
    game.restart();
    over(false);
    page.show(game.moments);
    $("next").focus({ preventScroll: true });
  };
  b.onblur = calm;
}
startOver("start-over", () => dialog("again").close());
startOver("round-again", () => {});

if (wasOver) {
  $("live").textContent = "";
  showEnd();
} else if (game.returning && (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type !== "reload") {
  // A reload in the same tab goes straight on. Somebody who comes back later is asked.
  $("carry-on").textContent = `Carry on at tree ${game.number}`;
  $("again-says").textContent = `${game.done.length ? `You finished ${treesDone()}.` : "You started the first tree."} Everything is still here, on this device.`;
  dialog("again").showModal();
}

for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-page]")) b.onclick = () => {
  const over = dialog(`page-${b.dataset.page}`);
  // One page over the tree at a time, so "Close" always comes back to it.
  for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) if (d !== over) d.close();
  if (!over.open) over.showModal();
  const at = b.dataset.at ? $(b.dataset.at) : null;
  over.scrollTop = at ? at.offsetTop - 60 : 0;
};

stay(page.closeTop, () => (game.finished ? `All ten trees are done. ${saves() ? "Your code is saved on this device, so you can come back to it." : "This browser won't save your code, so copy it before you leave."}`
  : saves() ? `You are on tree ${game.number} of ${TEN.length}. Your trees are saved on this device, so you can carry on later.` : `You are on tree ${game.number} of ${TEN.length}. This browser won't save your trees, so leaving starts over.`));
dress();
