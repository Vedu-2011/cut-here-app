/**
 * How the page looks, and nothing else: the two-colour headline, the twenty dots, numbers that count up, and the cut
 * mark that follows a mouse. It watches what the page writes and never writes a word or a number itself.
 */

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const COUNT_MS = 450;
const DOT_MS = 18;

// ---- The headline: ink first, then orange ----

/** Where the second half starts: after the first sentence, else after a comma, else where the two halves are most alike. 0 = one piece. */
export function splitAt(text: string): number {
  const stop = /[.,!?] (?=\S)/.exec(text);
  if (stop) return stop.index + 2;
  if (/\d/.test(text)) return 0;
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index);
  if (spaces.length < 2) return 0;
  const longest = (at: number) => Math.max(at, text.length - at - 1);
  return spaces.reduce((best, at) => (longest(at) < longest(best) ? at : best)) + 1;
}

function headline(line: HTMLElement) {
  let last = "";
  const paint = () => {
    const text = line.textContent;
    const at = splitAt(text);
    const parts = at ? [text.slice(0, at - 1), text.slice(at)] : [text];
    const spans = parts.map((words) => {
      const span = document.createElement("span");
      span.textContent = words;
      if (text !== last) span.className = "in";
      return span;
    });
    line.replaceChildren(spans[0]!, ...(spans[1] ? [" ", spans[1]] : []));
    last = text;
    watch.takeRecords();
  };
  const watch = new MutationObserver(paint);
  watch.observe(line, { childList: true });
  paint();
}

// ---- The score ----

/** "55%" and "401" are numbers to count to. "<1%" and an empty cell are not. */
const numberIn = (text: string) => (/^\d+%?$/.test(text) ? parseInt(text, 10) : null);

function score(table: HTMLElement) {
  const was = new WeakMap<Element, { value: number | null; at: number }>();

  function dots(all: HTMLElement[], value: number) {
    const before = all.filter((d) => d.classList.contains("on")).length;
    const on = Math.round(value / 5);
    all.forEach((d, i) => {
      // One after the other, from where they were.
      d.style.transitionDelay = `${Math.max(0, on > before ? i - before : before - 1 - i) * DOT_MS}ms`;
      d.classList.toggle("on", i < on);
    });
  }

  function count(at: HTMLElement, from: number, to: number) {
    at.dataset.unit = at.textContent.endsWith("%") ? "%" : "";
    at.classList.add("counting");
    const run = at.animate([{ "--n": from }, { "--n": to }] as Keyframe[], { duration: COUNT_MS, easing: "cubic-bezier(0.33, 1, 0.68, 1)" });
    run.onfinish = () => at.classList.remove("counting");
  }

  function look() {
    const now = performance.now();
    for (const at of table.querySelectorAll<HTMLElement>("tbody td:not(:has(.dots)), tbody td > span:not(.dots)")) {
      const to = numberIn(at.textContent);
      const old = was.get(at);
      if (old && old.value === to) continue;
      was.set(at, { value: to, at: now });
      for (const run of at.getAnimations()) run.cancel();
      at.classList.remove("counting");
      const strip = at.nextElementSibling;
      if (to !== null && strip?.matches(".dots")) dots([...strip.children] as HTMLElement[], to);
      // While a summer grows the page itself counts, a little with every picture.
      if (old && old.value !== null && to !== null && now - old.at > 150 && !calm.matches && at.checkVisibility()) count(at, old.value, to);
    }
  }

  for (const strip of table.querySelectorAll(".dots")) strip.append(...Array.from({ length: 20 }, () => document.createElement("i")));
  new MutationObserver(look).observe(table, { childList: true, characterData: true, subtree: true });
  look();
}

// ---- The cut mark, for a mouse only ----

function cutMark(tree: HTMLElement, stage: HTMLElement) {
  let mark: HTMLElement | null = null;
  const { body } = document;
  /** Only where a click picks a branch: winter, the visitor's own turn, no summer growing. */
  const canCut = () => body.dataset.air !== "summer" && !/\b(answer|over|still)\b/.test(body.className)
    && !(document.getElementById("list-open") as HTMLButtonElement).disabled && document.getElementById("line")!.textContent !== "This is next summer.";
  const show = (on: boolean) => {
    body.classList.toggle("aim", on);
    mark?.classList.toggle("show", on);
  };
  addEventListener("pointermove", (e) => {
    const box = stage.getBoundingClientRect();
    const on = e.pointerType === "mouse" && e.buttons === 0 && e.target === tree && e.clientX >= box.left && e.clientY >= box.top && canCut();
    if (on && !mark) {
      mark = document.createElement("div");
      mark.id = "aim";
      mark.setAttribute("aria-hidden", "true");
      mark.append(document.createElement("i"));
      body.append(mark);
    }
    if (on) mark!.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    // Near the right edge the words go to the other side.
    if (on) mark!.classList.toggle("left", innerWidth - e.clientX < 120);
    show(on);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => show(false));
  tree.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse" || !mark || !body.classList.contains("aim")) return;
    if (!calm.matches) mark.firstElementChild!.animate([{}, { transform: "scaleX(1.8)" }, {}], { duration: 300, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    if (!canCut()) show(false);
  });
}

export function dress() {
  headline(document.getElementById("line")!);
  score(document.getElementById("score")!);
  cutMark(document.getElementById("tree")!, document.getElementById("stage")!);
}
