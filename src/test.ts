import { engine } from "./view/engine-port.ts";
import { openScene } from "./view/open-scene.ts";
import { openPage } from "./view/page.ts";
import { percent } from "./view/story.ts";
import { LIMIT, TEN, TenTrees } from "./view/ten-trees.ts";
import type { Store } from "./view/ten-trees.ts";

// The /test page: ten set trees, then a code to send back. Nothing leaves the page.

const $ = (id: string) => document.getElementById(id)!;

/** Progress lives in this tab only. A browser that refuses storage still plays all ten trees, just not across a reload. */
const KEY = "cut-here-ten-trees";
const store: Store = {
  read() {
    try { return sessionStorage.getItem(KEY); } catch { return null; }
  },
  write(text) {
    try { sessionStorage.setItem(KEY, text); } catch { /* A reload will start over. */ }
  },
};

const game = new TenTrees(engine, store);
let rules: ReturnType<TenTrees["rules"]> | null = null;

function showEnd() {
  document.body.classList.add("over");
  $("end").hidden = false;
  $("progress").textContent = "All 10 trees done";
  $("line").textContent = "Thank you!";
  $("code").textContent = game.code;
  const { done } = game;
  document.querySelector("#ten tbody")!.replaceChildren(...done.map((d, i) => {
    const row = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = `Tree ${i + 1}`;
    row.append(name, ...[d.score, d.none, d.rules].map((n) => Object.assign(document.createElement("td"), { textContent: `${n}%` })));
    return row;
  }));
  document.querySelectorAll("#ten tfoot td").forEach((cell, i) => {
    const key = (["score", "none", "rules"] as const)[i]!;
    cell.textContent = percent(done.reduce((sum, d) => sum + d[key], 0) / done.length / 100);
  });
  $("end-title").focus({ preventScroll: true });
}

$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(game.code);
    $("copy").textContent = "Copied";
    $("live").textContent = "The code is copied.";
  } catch {
    getSelection()!.selectAllChildren($("code"));
    $("copy").textContent = "Press and hold the code to copy it";
  }
};
$("rules-open").onclick = () => ($("rules") as HTMLDialogElement).showModal();

const wasOver = game.finished;
openPage(openScene(), {
  opening: game.moments,
  limit: LIMIT,
  nextWords: () => (game.number < TEN.length ? "Next tree" : "Get my code"),
  shown(now) {
    if (wasOver) return;
    const summer = now.phase === "summer";
    $("progress").textContent = `Tree ${game.number} of ${TEN.length}`;
    // The rules wait until the cuts are made, so everybody starts with their own idea.
    ($("rules-open") as HTMLButtonElement).disabled = !summer;
    $("rules-open").querySelector("small")!.textContent = summer ? "" : "after your cuts";
    $("rules-row").style.visibility = summer ? "" : "hidden";
    if (summer) {
      rules = game.rules();
      $("lit-rules").textContent = percent(rules.lit);
      $("fruit-rules").textContent = String(rules.fruit);
      $("cut-rules").textContent = percent(rules.cut);
    }
    game.keep(now);
  },
  next(now) {
    const next = game.next(now, rules!);
    if (!next) showEnd();
    return next;
  },
});
if (wasOver) showEnd();
