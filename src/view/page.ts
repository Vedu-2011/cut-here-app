import type { Tree, Vec3 } from "../contract.ts";
import { branches, firstPiece, mapOf, nameOf, shortenPoint, withAllBeyond, woodShare } from "./branches.ts";
import { GOOD_LIGHT, engine } from "./engine-port.ts";
import { backToWinter, makeCut, nextSummer, start } from "./game.ts";
import type { Moment } from "./game.ts";
import { onScreen, pick } from "./lens.ts";
import type { Lens } from "./lens.ts";
import type { TreeScene } from "./scene.ts";
import { nextSeed, seedFrom } from "./seeds.ts";
import { amount, percent } from "./story.ts";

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
interface Pin { at: Vec3; element: HTMLElement; tag: HTMLElement | null; along: Vec3 | null; width: number }

const WELCOME = "Pruning lets light in. Take out what crowds the tree, then see what grows back.";

export function openPage(scene: TreeScene | null) {
  let now: Moment = start(engine, seedFrom(location.search));
  const past: Moment[] = [];
  let picked: Picked | null = null;
  let lightView = false;
  let pins: Pin[] = [];
  let pinsWait = false;
  let shown = now.score;

  const marks = $("marks");
  $("practice").hidden = !engine.standIn;

  // ---- What the page says ----

  function say(text: string, aloud = true) {
    $("say").textContent = text;
    if (aloud) $("live").textContent = text;
  }

  function writeScore(from: Moment["score"], k: number) {
    const to = now.score;
    $("lit").textContent = percent(from.lit + (to.lit - from.lit) * k);
    $("fruit").textContent = String(Math.round(from.fruit + (to.fruit - from.fruit) * k));
    $("cut").textContent = to.cut > 0 && to.cut < 0.01 ? "<1%" : percent(to.cut);
    $("cut").classList.toggle("much", to.cut > 0.25);
    if (k === 1) shown = to;
  }

  function winterWords(m: Moment): string {
    if (m.score.cut <= 0) return m.tree.pastCuts.length ? "It's winter again. Cut more, or see what another summer does." : WELCOME;
    if (m.score.cut > 0.25) return `You cut off ${amount(m.score.cut)} of the tree. That is a lot for one winter. Undo a cut, or see next summer.`;
    return `You cut off ${amount(m.score.cut)} of the tree. Cut more, or see next summer.`;
  }

  // ---- Things that sit on the tree ----

  function clearPins() {
    marks.replaceChildren();
    pins = [];
  }

  function addPin(at: Vec3, kind: "cut" | "cut dashed" | "note", text: string, look = "", along: Vec3 | null = null) {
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
      if (!p.tag) continue;
      const right = s.x + 26 + p.width < stage.right - 6;
      const x = Math.max(stage.left + 6, right ? s.x + 24 : s.x - 24 - p.width);
      let y = Math.max(stage.top + 34, Math.min(stage.bottom - 90, s.y - 13));
      for (const t of taken) if (x < t.x + t.w + 4 && x + p.width + 4 > t.x && Math.abs(y - t.y) < 30) y = t.y + (y >= t.y ? 30 : -30);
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
    $("line").textContent = summer ? "This is next summer." : "Tap a branch to cut it.";
    $("when").textContent = summer ? "This summer" : "Last summer";
    button("next").textContent = summer ? "Cut again next winter" : "See next summer";
    button("undo").disabled = past.length === 0;
    button("list-open").disabled = summer;
    $("lit-uncut").textContent = percent(now.uncutScore.lit);
    $("fruit-uncut").textContent = String(now.uncutScore.fruit);
    writeScore(shown, grow && scene?.growing ? 0 : 1);
    if (now.story) {
      say(now.story.text);
      for (const l of now.story.labels) addPin(l.at, "note", l.text, l.kind);
      pinsWait = grow;
    } else say(winterWords(now));
    $("tree").setAttribute("aria-label", summer
      ? `The tree next summer: ${now.score.fruit} fruit, and good light on ${percent(now.score.lit)} of its fruit wood`
      : `A fruit tree in winter with ${branches(now.tree).length} branches. Use the branch list to pick one.`);
    showButtons();
    scene?.setSize([now.tree, now.winterStart, now.uncut]);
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
      addPin(base.map((x, k) => x + (n.position[k]! - x) * 0.6) as Vec3, "cut", "Remove", "", n.direction);
    }
    if (end !== null) addPin(byId.get(end)!.position, "cut dashed", "Shorten", "", byId.get(end)!.direction);
    const name = nameOf(now.tree, first, scene?.lens.turn ?? 0);
    say(first === null ? "The trunk. You can shorten it, but not take it all." : `${name}. Cut it at the solid red line, or shorten it at the dashed one.`);
    const [remove, shorten, bigger] = [button("remove"), button("shorten"), button("bigger")];
    remove.disabled = first === null;
    remove.querySelector("small")!.textContent = first === null ? "Not the trunk" : `${amount(woodShare(now.tree, picked.whole))} of the tree`;
    shorten.disabled = end === null;
    shorten.querySelector("small")!.textContent = end === null ? "Too short for that" : `${amount(woodShare(now.tree, picked.beyond))} of the tree`;
    bigger.disabled = biggerThan(picked) === null;
    scene?.draw();
  }

  function cut(kind: "thin" | "head") {
    if (!picked) return;
    const node = kind === "thin" ? picked.first : picked.end;
    if (node === null) return;
    go(makeCut(engine, now, { node, kind }));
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
        const share = now.light.get(id) ?? 0;
        addPin(mapOf(now.tree).byId.get(id)!.position, "note", `${percent(share)} of full sun`);
        say(`This spot gets ${percent(share)} of full sun. ${share >= GOOD_LIGHT ? "That is enough for good fruit" : "That is too little for good fruit"}, which needs 30%.`);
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
  button("next").onclick = () => {
    if (now.phase === "summer") go(backToWinter(now));
    else go(nextSummer(engine, now), true);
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
  button("new-tree").onclick = () => {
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
    $("live").textContent = lightView ? "Light view on. Warm colors get more sun." : "Light view off.";
  };
  button("turn-left").onclick = () => scene?.turnStep(-1);
  button("turn-right").onclick = () => scene?.turnStep(1);
  button("zoom-out").onclick = () => scene?.resetZoom();

  // ---- Branch list and about ----

  const list = $<HTMLDialogElement>("list");
  const about = $<HTMLDialogElement>("about");
  for (const d of [list, about]) {
    d.querySelector<HTMLButtonElement>("[data-close]")!.onclick = () => d.close();
    d.addEventListener("click", (e) => e.target === d && d.close());
  }
  button("about-open").onclick = () => about.showModal();
  button("list-open").onclick = () => {
    const seen = new Map<string, number>();
    const rows: { first: number | null; share: number }[] = [...branches(now.tree)];
    // The trunk goes first: it is the biggest of all.
    if (shortenPoint(now.tree, null, 0) !== null) rows.unshift({ first: null, share: 1 });
    list.querySelector("ul")!.replaceChildren(...rows.map(({ first, share }) => {
      const base = nameOf(now.tree, first, scene?.lens.turn ?? 0);
      const nth = (seen.get(base) ?? 0) + 1;
      seen.set(base, nth);
      const row = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const name = document.createElement("span");
      name.textContent = nth > 1 ? `${base} (${nth})` : base;
      const size = document.createElement("span");
      size.textContent = first === null ? "shorten only" : amount(share);
      b.append(name, size);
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
    if (e.key === "Escape" && picked && !list.open && !about.open) button("cancel").click();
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
      if (fingers.size === 0) moved = 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) moved = 99;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const two = fingers.size === 2 ? spread() : null;
      const dx = e.clientX - f.x;
      moved += Math.hypot(dx, e.clientY - f.y);
      if (fingers.size === 1 && moved < 8) return;
      f.x = e.clientX;
      f.y = e.clientY;
      if (two) {
        const after = spread();
        scene.zoomBy(after.d / two.d, after.x, after.y, after.x - two.x, after.y - two.y);
        button("zoom-out").hidden = !scene.zoomed;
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
  }
  refresh();
  document.body.dataset.ready = "yes";
}
