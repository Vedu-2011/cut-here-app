import type { Tree, Vec3 } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { branches, firstPiece, mapOf, nameOf, shortenPoint, withAllBeyond, woodShare } from "./branches.ts";
import { GOOD_LIGHT, engine } from "./engine-port.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, start } from "./game.ts";
import type { Moment } from "./game.ts";
import { onScreen, pick } from "./lens.ts";
import type { Lens } from "./lens.ts";
import type { TreeScene } from "./scene.ts";
import { nextSeed, seedFrom } from "./seeds.ts";
import { TOO_MUCH, amount, capital, percent, sunShare } from "./story.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);

interface Picked {
  /** First piece of the branch, or null for the trunk. */
  first: number | null;
  /** The piece that stays as the new end when it is shortened, or null when it is too short for that. */
  end: number | null;
  whole: Set<number>;
  beyond: Set<number>;
}

/** A thing on the tree with a tag beside it. */
interface Pin { at: Vec3; element: HTMLElement; tag: HTMLElement; along: Vec3 | null; width: number }

const WELCOME = "Let light into more of the tree, and keep as many lit spots as you can.";
const NO_PICTURE = "Your browser can't draw the tree (WebGL is off). You can still pick a branch from the branch list.";
const LIGHT_NOW = "Warm colors get more sun. This is the light with the leaves out right now. The score waits for next summer.";

/** What /test changes on the page: set trees, a limit on cutting, one summer each, and no second try. */
export interface Round {
  /** What to open with, oldest first. After a reload it holds the cuts made so far. */
  opening: readonly Moment[];
  /** The most that may be cut off, 0 to 1. */
  limit: number;
  /** The words on the big button once the summer is there. */
  nextWords(): string;
  /** Called each time the page shows another moment. */
  shown(now: Moment): void;
  /** The next tree, or null when the round is over and the round has put up its own ending. */
  next(now: Moment): Moment | null;
}

export function openPage(scene: TreeScene | null, round: Round | null = null) {
  const past: Moment[] = round ? [...round.opening] : [start(engine, seedFrom(location.search))];
  let now: Moment = past.pop()!;
  let picked: Picked | null = null;
  let lightView = false;
  let pins: Pin[] = [];
  let pinsWait = false;
  let shown = now.score;

  const marks = $("marks");

  // ---- What the page says ----

  function say(text: string, aloud = true) {
    $("say").textContent = text;
    if (aloud) $("live").textContent = text;
  }

  function writeScore(from: Moment["score"], k: number) {
    const to = now.score;
    $("lit").textContent = percent(from.lit + (to.lit - from.lit) * k);
    $("spots").textContent = String(Math.round(from.spots + (to.spots - from.spots) * k));
    $("cut").textContent = to.cut > 0 && to.cut < 0.01 ? "<1%" : percent(to.cut);
    $("cut").classList.toggle("much", to.cut > TOO_MUCH);
    if (k === 1) shown = to;
  }

  function winterWords(m: Moment): string {
    if (round) {
      const limit = percent(round.limit);
      const goal = `Cut what you think should go, up to ${limit} of the tree. Next summer shows two numbers: how much of the tree gets good light, and how many lit spots you kept.`;
      if (m.wounds.length === 0) return scene ? goal : `${NO_PICTURE} ${goal}`;
      if (m.score.cut <= round.limit) return `You cut off ${amount(m.score.cut)} of the tree. You can go up to ${limit}. When you're done, see next summer.`;
      return `You cut off ${percent(m.score.cut) === limit ? "a bit more than " : ""}${amount(m.score.cut)} of the tree. The limit is ${limit}, from Purdue's guide, so undo a cut.`;
    }
    if (m.score.cut <= 0) {
      if (m.tree.pastCuts.some((c) => c.year === m.tree.year)) return "You took off dead wood. Cut more, or see next summer.";
      if (m.summers) return "It's winter again. Cut more, or see what another summer does.";
      return scene ? WELCOME : NO_PICTURE;
    }
    if (m.score.cut > TOO_MUCH) return `You cut off ${percent(m.score.cut) === "25%" ? "a bit more than " : ""}${amount(m.score.cut)} of the tree. Purdue's guide says to stop at 25% in one winter. Undo a cut, or see next summer.`;
    return `You cut off ${amount(m.score.cut)} of the tree. Cut more, or see next summer.`;
  }

  // ---- Things that sit on the tree ----

  function clearPins() {
    marks.replaceChildren();
    pins = [];
  }

  function addPin(at: Vec3, kind: "cut" | "cut dashed" | "note", text: string, look = "", along: Vec3 | null = null, press: (() => void) | null = null) {
    if (!scene) return; // Without a picture there is nothing to point at.
    const element = document.createElement("div");
    element.className = kind === "note" ? "mark" : `mark ${kind}`;
    if (kind !== "note") element.append(document.createElement("b"));
    else {
      const dot = document.createElement("div");
      dot.className = `dot ${look}`;
      element.append(dot);
    }
    marks.append(element);
    const tag = document.createElement("div");
    tag.className = `tag ${look}`;
    tag.textContent = text;
    if (press) {
      // The same thing as the big button below, for people who tap the word on the tree.
      tag.classList.add("press");
      tag.onclick = press;
    }
    marks.append(tag);
    pins.push({ at, element, tag, along, width: tag.offsetWidth });
  }

  function placePins(lens: Lens, growing: number) {
    marks.style.visibility = pinsWait && growing < 1 ? "hidden" : "";
    if (growing >= 1) pinsWait = false;
    const stage = $("stage").getBoundingClientRect();
    const taken: { x: number; y: number; w: number }[] = [];
    for (const p of pins) {
      const s = onScreen(lens, p.at);
      let angle = 0;
      if (p.along) {
        const b = onScreen(lens, p.at.map((x, k) => x + p.along![k]! * 0.1) as Vec3);
        angle = Math.atan2(b.y - s.y, b.x - s.x) + Math.PI / 2;
      }
      p.element.style.transform = `translate(${s.x}px, ${s.y}px) rotate(${angle}rad)`;
      const right = s.x + 26 + p.width < stage.right - 6;
      const x = Math.max(stage.left + 6, right ? s.x + 24 : s.x - 24 - p.width);
      // The nearest height that is free, between the key above and the turn buttons below.
      const top = stage.top + 34, bottom = Math.max(top, stage.bottom - 90);
      const wish = Math.max(top, Math.min(bottom, s.y - 13));
      const free = (y: number) => y >= top && y <= bottom && !taken.some((t) => x < t.x + t.w + 4 && x + p.width + 4 > t.x && Math.abs(y - t.y) < 31);
      const y = [0, 32, -32, 64, -64, 96, -96].map((d) => wish + d).find(free)
        ?? taken.map((t) => t.y - 32).find(free) ?? wish;
      taken.push({ x, y, w: p.width });
      p.tag.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  // ---- Showing a moment ----

  function draw(grow = false) {
    const summer = now.phase === "summer";
    scene?.show({
      tree: now.tree, before: grow ? past.at(-1)!.tree : null, leaves: summer, paint: lightView ? "light" : summer ? "answer" : "plain",
      light: now.light, fruit: now.fruit, wounds: now.wounds, fallen: now.fallen,
    }, grow);
    document.body.dataset.air = lightView ? "light" : now.phase;
    $("key-summer").hidden = !summer || lightView;
    $("key-light").hidden = !lightView;
  }

  /** Writes everything on the page from `now`. */
  function refresh(grow = false) {
    picked = null;
    clearPins();
    draw(grow);
    const summer = now.phase === "summer";
    $("line").textContent = summer ? "This is next summer." : scene ? "Tap a branch to cut it." : "Pick a branch to cut.";
    $("when").textContent = summer ? "This summer" : "Last summer";
    button("next").textContent = !summer ? "See next summer" : round ? round.nextWords() : now.summers < MOST_SUMMERS ? "Cut again next winter" : "Start a new tree";
    button("undo").disabled = past.length === 0 || (summer && round !== null);
    button("list-open").disabled = summer;
    $("lit-uncut").textContent = percent(now.uncutScore.lit);
    $("spots-uncut").textContent = String(now.uncutScore.spots);
    writeScore(shown, grow && scene?.growing ? 0 : 1);
    if (now.story) {
      say(now.story.text);
      for (const l of now.story.labels) addPin(l.at, "note", l.text, l.kind);
      pinsWait = grow;
    } else say(winterWords(now));
    $("tree").setAttribute("aria-label", summer
      ? `The tree next summer: ${now.score.spots} lit spots, which is ${percent(now.score.lit)} of its young wood, and ${now.score.fruit} fruit`
      : `A fruit tree in winter with ${branches(now.tree).length} branches. Use the branch list to pick one.`);
    showButtons();
    scene?.setSize([now.tree, now.winterStart, now.uncut]);
    round?.shown(now);
  }

  function showButtons() {
    $("do-tree").inert = picked !== null;
    $("do-branch").inert = picked === null;
  }

  function go(next: Moment, grow = false) {
    past.push(now);
    now = next;
    refresh(grow);
  }

  // ---- Picking a branch ----

  function choose(first: number | null, tapped: number): Picked {
    const end = shortenPoint(now.tree, first, tapped);
    const whole = withAllBeyond(now.tree, first ?? now.tree.nodes[0]!.id);
    const beyond = end === null ? new Set<number>() : withAllBeyond(now.tree, end);
    if (end !== null) beyond.delete(end);
    return { first, end, whole, beyond };
  }

  /** The branch this one grows from, and the piece it sits on. null when that is the trunk. */
  function biggerThan(p: Picked): { first: number; tapped: number } | null {
    if (p.first === null) return null;
    const on = mapOf(now.tree).byId.get(p.first)!.parent!;
    const first = firstPiece(now.tree, on);
    return first === null ? null : { first, tapped: on };
  }

  /** Shares are of the tree as it stood when this winter began, so the numbers on the buttons add up to "You cut off". */
  const share = (part: number) => amount(part * (1 - now.score.cut));
  const size = (id: number, part: number) => (mapOf(now.tree).byId.get(id)!.alive || part > 0 ? `${share(part)} of the tree` : "dead wood");

  function select(next: Picked | null) {
    picked = next;
    clearPins();
    pinsWait = false;
    scene?.mark(picked && (picked.first === null ? picked.beyond : picked.whole), picked && picked.beyond);
    showButtons();
    if (!picked) {
      say(winterWords(now), false);
      return;
    }
    const { byId } = mapOf(now.tree);
    const { first, end } = picked;
    if (first !== null) {
      const n = byId.get(first)!;
      const base = byId.get(n.parent!)!.position;
      addPin(base.map((x, k) => x + (n.position[k]! - x) * 0.6) as Vec3, "cut", "Remove", "", n.direction, () => cut("thin"));
    }
    if (end !== null) addPin(byId.get(end)!.position, "cut dashed", "Shorten", "soft", byId.get(end)!.direction, () => cut("head"));
    const name = nameOf(now.tree, first, scene?.lens.turn ?? 0);
    say(first === null ? "The trunk. You can shorten it, but not take it all."
      : !scene ? `${name}. Take the whole branch off, or shorten it.`
      : end === null ? `${name}. Cut it at the red line.`
      : `${name}. Cut it at the solid red line, or shorten it at the dashed one.`);
    const [remove, shorten, bigger] = [button("remove"), button("shorten"), button("bigger")];
    remove.disabled = first === null;
    remove.querySelector("small")!.textContent = first === null ? "Not the trunk" : size(first, woodShare(now.tree, picked.whole));
    shorten.disabled = end === null;
    shorten.querySelector("small")!.textContent = end === null ? "Too short for that" : size(end, woodShare(now.tree, picked.beyond));
    bigger.disabled = biggerThan(picked) === null;
    scene?.draw();
  }

  function cut(kind: "thin" | "head") {
    if (!picked || now.phase !== "winter") return;
    const node = kind === "thin" ? picked.first : picked.end;
    if (node === null) return;
    go(makeCut(engine, now, { node, kind }));
    // "See next summer" comes up where "Remove" was. The second tap of a double tap must not press it.
    settled = performance.now() + 500;
    button("next").focus({ preventScroll: true });
  }

  function tap(x: number, y: number) {
    if (!scene) return;
    if (scene.growing) {
      scene.finishGrowing();
      scene.draw();
      return;
    }
    const id = pick(now.tree, scene.lens, x, y);
    if (now.phase === "summer") {
      clearPins();
      if (id === null) {
        for (const l of now.story!.labels) addPin(l.at, "note", l.text, l.kind);
        say(now.story!.text, false);
      } else {
        const n = mapOf(now.tree).byId.get(id)!;
        const sun = now.light.get(id);
        if (!isYoungWood(now.tree, n) || sun === undefined) {
          addPin(n.position, "note", n.alive ? "Old wood" : "Dead wood");
          say(n.alive ? "This is old wood. Leaves and fruit grow on younger wood, so tap a leafy part to see its light." : "This wood is dead. No leaves and no fruit grow on it.");
        } else {
          addPin(n.position, "note", `${capital(sunShare(sun))} of full sun`);
          say(`This spot gets ${sunShare(sun)} of full sun. ${sun >= GOOD_LIGHT ? "That is enough for good fruit" : "That is too little for good fruit"}, which needs 30%.`);
        }
      }
      scene.draw();
      return;
    }
    if (id === null) select(null);
    else select(choose(firstPiece(now.tree, id), id));
  }

  // ---- Buttons ----

  button("remove").onclick = () => cut("thin");
  button("shorten").onclick = () => cut("head");
  button("cancel").onclick = () => {
    select(null);
    button("next").focus({ preventScroll: true });
  };
  button("bigger").onclick = () => {
    const up = picked && biggerThan(picked);
    if (up) select(choose(up.first, up.tapped));
  };
  let growing = false;
  /** Presses made before this moment were meant for the button's old words. */
  let settled = 0;
  /** A big tree takes a moment on a phone. Say so first, then do the work. */
  function takeTime(work: () => void) {
    const before = now;
    growing = true;
    button("next").textContent = "Growing…";
    button("list-open").disabled = true;
    requestAnimationFrame(() => setTimeout(() => {
      growing = false;
      if (now !== before) return;
      work();
      settled = performance.now() + 300;
    }));
  }
  /** On /test: the tree somebody wanted to leave alone, asked once. */
  let leftAlone: Moment | null = null;
  function mayGrow(): boolean {
    if (!round) return true;
    if (now.score.cut > round.limit) {
      say(`Not yet. You cut off ${amount(now.score.cut)}, and the limit is ${percent(round.limit)}. Press Undo to put a branch back.`);
      button("undo").focus({ preventScroll: true });
      return false;
    }
    if (now.wounds.length > 0 || leftAlone === now) return true;
    leftAlone = now;
    settled = performance.now() + 600;
    say(`You haven't cut anything yet. ${scene ? "Tap a branch" : "Pick one from the branch list"} to start. To leave this tree as it is, press the button again.`);
    return false;
  }
  button("next").onclick = (e) => {
    if (e.timeStamp < settled || growing) return;
    if (scene?.growing) {
      scene.finishGrowing();
      scene.draw();
      // The next tap may only count once there was time to see the result.
      settled = performance.now() + 500;
      return;
    }
    if (now.phase === "winter") {
      if (mayGrow()) takeTime(() => go(nextSummer(engine, now), true));
    } else if (round) {
      takeTime(() => {
        const next = round.next(now);
        if (!next) return;
        past.length = 0;
        now = next;
        shown = now.score;
        refresh();
        scene?.resetZoom();
      });
    } else if (now.summers >= MOST_SUMMERS) button("new-tree").click();
    else go(backToWinter(now));
  };
  button("undo").onclick = () => {
    const before = past.pop();
    if (!before) return;
    const otherTree = before.tree.seed !== now.tree.seed;
    now = before;
    shown = now.score;
    refresh();
    if (otherTree) newAddress(now.tree);
    if (past.length === 0) button("next").focus({ preventScroll: true });
  };
  const newAddress = (tree: Tree) => history.replaceState(null, "", `?tree=${tree.seed}`);
  if (!round) button("new-tree").onclick = () => {
    const next = start(engine, nextSeed(now.tree.seed));
    shown = next.score;
    go(next);
    newAddress(next.tree);
    scene?.resetZoom();
  };
  button("light").onclick = () => {
    lightView = !lightView;
    button("light").setAttribute("aria-pressed", String(lightView));
    draw();
    if (now.phase === "winter") say(lightView ? LIGHT_NOW : winterWords(now));
    else $("live").textContent = lightView ? "Light view on. Warm colors get more sun." : "Light view off.";
  };
  button("turn-left").onclick = () => scene?.turnStep(-1);
  button("turn-right").onclick = () => scene?.turnStep(1);
  button("zoom-out").onclick = () => scene?.resetZoom();

  // ---- Branch list and about ----

  const list = $<HTMLDialogElement>("list");
  const about = $<HTMLDialogElement>("about");
  for (const d of document.querySelectorAll("dialog")) {
    d.querySelector<HTMLButtonElement>("[data-close]")!.onclick = () => d.close();
    d.addEventListener("click", (e) => e.target === d && d.close());
  }
  button("about-open").onclick = () => about.showModal();
  button("list-open").onclick = () => {
    const seen = new Map<string, number>();
    const rows: { first: number | null; share: number }[] = [...branches(now.tree)];
    // The trunk goes first: it is the biggest of all.
    if (shortenPoint(now.tree, null, 0) !== null) rows.unshift({ first: null, share: 1 });
    list.querySelector("ul")!.replaceChildren(...rows.map(({ first, share: part }) => {
      const base = nameOf(now.tree, first, scene?.lens.turn ?? 0);
      const nth = (seen.get(base) ?? 0) + 1;
      seen.set(base, nth);
      const row = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const name = document.createElement("span");
      name.textContent = nth > 1 ? `${base} (${nth})` : base;
      const big = document.createElement("span");
      big.textContent = first === null ? "shorten only" : part > 0 || mapOf(now.tree).byId.get(first)!.alive ? share(part) : "dead wood";
      b.append(name, big);
      const middle = first ?? now.tree.nodes[0]!.id;
      const preview = () => {
        const p = choose(first, middle);
        scene?.mark(first === null ? p.beyond : p.whole, null);
      };
      b.onfocus = preview;
      b.onpointerenter = preview;
      b.onclick = () => {
        chosen = { first, middle };
        list.close();
      };
      row.append(b);
      return row;
    }));
    chosen = null;
    list.showModal();
    list.scrollTop = 0;
  };
  let chosen: { first: number | null; middle: number } | null = null;
  list.addEventListener("close", () => {
    if (!chosen) {
      select(null);
      return;
    }
    select(choose(chosen.first, chosen.middle));
    // The dialog puts focus back on "Branch list", which is now hidden, so move it to the first cut button.
    setTimeout(() => (button("remove").disabled ? button("shorten") : button("remove")).focus({ preventScroll: true }));
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && picked && !document.querySelector("dialog[open]")) button("cancel").click();
  });

  // ---- Fingers, mouse and wheel on the tree ----

  if (scene) {
    const canvas = $("tree");
    const fingers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1 };
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (fingers.size === 0) moved = 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) moved = 99;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      if (e.pointerType === "mouse" && e.buttons === 0) {
        // The mouse was let go somewhere the page couldn't see.
        fingers.delete(e.pointerId);
        return;
      }
      const two = fingers.size === 2 ? spread() : null;
      const dx = e.clientX - f.x;
      moved += Math.hypot(dx, e.clientY - f.y);
      if (fingers.size === 1 && moved < 8) return;
      f.x = e.clientX;
      f.y = e.clientY;
      if (two) {
        const after = spread();
        scene.zoomBy(after.d / two.d, after.x, after.y, after.x - two.x, after.y - two.y);
      } else if (fingers.size === 1) scene.turnBy(dx * 0.008);
    });
    const lift = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      if (e.type === "pointerup" && fingers.size === 0 && moved < 8) tap(e.clientX, e.clientY);
    };
    canvas.addEventListener("pointerup", lift);
    canvas.addEventListener("pointercancel", lift);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      scene.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });

    scene.onFrame = (lens, growing) => {
      placePins(lens, growing);
      button("zoom-out").hidden = !scene.zoomed;
      document.body.classList.toggle("near", scene.zoomed);
      if (shown !== now.score) writeScore(shown, Math.max(0, Math.min(1, (growing - 0.7) / 0.3)));
    };
    const measure = () => {
      const s = $("stage").getBoundingClientRect();
      // The colour key sits at the top. It is taller, and nearer the tree, on a wide screen.
      const top = innerWidth >= 900 ? 62 : 36;
      scene.setFree({ left: s.left + 8, top: s.top + top, width: s.width - 16, height: s.height - top });
    };
    new ResizeObserver(measure).observe($("stage"));
    addEventListener("resize", measure);
    measure();
    scene.setSize([now.tree], true);
  } else for (const id of ["turn-left", "turn-right", "light"]) button(id).hidden = true;
  refresh();
  document.body.dataset.ready = "yes";
}
