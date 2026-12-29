import type { Tree, Vec3 } from "../contract.ts";
import { isYoungWood } from "../contract.ts";
import { askedBefore, openAsk, rememberAsked } from "./ask.ts";
import { branchBeside, branches, firstPiece, mapOf, middle, nameOf, shortenPoint, withAllBeyond, woodShare } from "./branches.ts";
import { copyText } from "./copy.ts";
import { GOOD_LIGHT, engine } from "./engine-port.ts";
import { EXAMPLE, playExample } from "./example.ts";
import { goodAnswer } from "./good-answer.ts";
import type { Answer } from "../solver/index.ts";
import { grow } from "../engine/index.ts";
import { MOST_SUMMERS, backToWinter, makeCut, nextSummer, open, start } from "./game.ts";
import type { Moment } from "./game.ts";
import { REACH, onScreen, pick } from "./lens.ts";
import type { Lens } from "./lens.ts";
import { drawMap } from "./little-map.ts";
import { isMine, myTree } from "./my-tree.ts";
import type { Age, Crowd, Form } from "./my-tree.ts";
import { replyCode } from "./reply-code.ts";
import type { TreeScene } from "./scene.ts";
import { asksForTree, nextSeed, seedFrom } from "./seeds.ts";
import { TOO_MUCH, amount, capital, percent, sunShare } from "./story.ts";
import { resultWords, tryNext } from "./try-next.ts";
import type { Hint } from "./try-next.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);

interface Picked {
  /** First piece of the branch, or null for the trunk. */
  first: number | null;
  /** The piece that stays as the new end when it is shortened, or null when there is no good spot for that. */
  end: number | null;
  whole: Set<number>;
  beyond: Set<number>;
}

/** A thing on the tree with a tag beside it. */
interface Pin { at: Vec3; element: HTMLElement; tag: HTMLElement; along: Vec3 | null; width: number; number: boolean; press: (() => void) | null }

const WELCOME = "Let light into more of the tree, and keep as many lit spots as you can.";
const NO_PICTURE = "Your browser can't draw the tree (WebGL is off). You can still pick a branch from the branch list.";
const NOT_A_SCAN = "This is a practice tree shaped like yours, not a scan of your tree.";
/** Why "Shorten" is off. It fits both reasons, so nobody has to know which one it is. */
const NO_SPOT = "too short, or no side branch or young bud to cut back to";
const LIGHT_SOON = "Warm colors get more sun. The score waits for next summer.";
const LIGHT_NOW = "Warm colors get more sun. This is the light with the leaves out right now. The score waits for next summer.";

/** Places around a cut for its number, nearest first. */
const NEARBY = [{ x: 0, y: 0 }, ...[13, 20, 27, 36, 46].flatMap((r) => Array.from({ length: 12 }, (_, i) => ({ x: r * Math.cos(i * Math.PI / 6), y: r * Math.sin(i * Math.PI / 6) })))];

/** What /test changes on the page: set trees, a limit on cutting, one summer each, and no second try. */
export interface Round {
  /** What to open with, oldest first. After a reload it holds the cuts made so far. */
  opening: readonly Moment[];
  /** The most that may be cut off, 0 to 1. */
  limit: number;
  /** The words on the big button once the summer is there. */
  nextWords(): string;
  /** Called when the page has shown a good answer for the tree being played. */
  opened(): void;
  /** Called each time the page shows another moment. */
  shown(now: Moment): void;
  /** The next tree, or null when the round is over and the round has put up its own ending. */
  next(now: Moment): Moment | null;
}

/** What the round can do to the page from outside. */
export interface Page {
  /** Opens another tree, oldest moment first, as if the page had just started with it. */
  show(moments: readonly Moment[]): void;
  /** Closes what lies over the tree, or lets go of the picked branch. false when there is nothing to close. */
  closeTop(): boolean;
  /** The same as pressing "Show me a good answer", with a plan that was worked out ahead. */
  good(ready: Answer): void;
}

export function openPage(scene: TreeScene | null, round: Round | null = null): Page {
  const past: Moment[] = round ? [...round.opening] : [start(engine, seedFrom(location.search))];
  let now: Moment = past.pop()!;
  let picked: Picked | null = null;
  let lightView = false;
  let pins: Pin[] = [];
  let pinsWait = false;
  let shown = now.score;
  /** true while the example plays, before the visitor has the tree. */
  let watching = false;

  const marks = $("marks");

  // ---- After somebody's own first summer: one question, or a code to send back ----

  const tell = (text: string) => { $("live").textContent = text; };
  const ask = __FEEDBACK__ && !round ? openAsk(tell) : null;
  let asked = askedBefore();
  /** true from the press of "See next summer" until the summer has finished growing. */
  let endWaits = false;
  function showEnd() {
    endWaits = false;
    if (ask) {
      // Once in a visit, answered or not.
      if (!asked) {
        ask.show();
        rememberAsked();
        // The box sits before the big button, where the focus is, so say that it is there.
        $("live").textContent = `${$("say").textContent} Did this help? Three buttons, just before the big one.`;
      }
      asked = true;
    } else {
      $("reply-code").textContent = replyCode(now);
      $("reply").hidden = false;
      button("reply-copy").textContent = "Copy";
      $("live").textContent = `${$("say").textContent} Your code is ready, just before the big button.`;
    }
    document.body.classList.add("ended");
  }
  function hideEnd() {
    if (round) return;
    ask?.hide();
    if (!ask) $("reply").hidden = true;
    document.body.classList.remove("ended");
    endWaits = !watching && now.phase === "summer" && now.story!.verdict !== "";
  }
  if (!round && !ask) button("reply-copy").onclick = async () => {
    const copied = await copyText($("reply-code"));
    button("reply-copy").textContent = copied ? "Copied" : "Hold the code to copy it";
    tell(copied ? "The code is copied." : "Copying didn't work. Select the code and copy it by hand.");
  };

  // ---- What the page says ----

  function say(text: string, aloud = true) {
    $("say").textContent = text;
    if (aloud) $("live").textContent = text;
  }

  /** What the example gave. Stays in the table until the visitor does something. */
  function writeExample(m: Moment) {
    $("when").textContent = "Example";
    $("whose").textContent = "One cut";
    $("lit").textContent = percent(m.score.lit);
    $("spots").textContent = String(m.score.spots);
    $("cut").textContent = amount(m.score.cut);
    $("lit-uncut").textContent = percent(m.uncutScore.lit);
    $("spots-uncut").textContent = String(m.uncutScore.spots);
  }

  /** Whose numbers these are, and from when. */
  function writeOwn() {
    $("when").textContent = now.phase === "summer" ? "This summer" : "Last summer";
    if (!round) $("whose").textContent = watching ? "This tree" : "Your tree";
    $("lit-uncut").textContent = percent(now.uncutScore.lit);
    $("spots-uncut").textContent = String(now.uncutScore.spots);
  }

  function writeScore(from: Moment["score"], k: number) {
    const to = now.score;
    $("lit").textContent = percent(from.lit + (to.lit - from.lit) * k);
    $("spots").textContent = String(Math.round(from.spots + (to.spots - from.spots) * k));
    $("cut").textContent = to.cut > 0 && to.cut < 0.01 ? "<1%" : percent(to.cut);
    $("cut").classList.toggle("much", to.cut > TOO_MUCH);
    if (k === 1) shown = to;
  }

  /** Never "25%, and the limit is 25%". */
  const overLimit = (m: Moment) => `${percent(m.score.cut) === percent(round!.limit) ? "a bit more than " : ""}${amount(m.score.cut)}`;

  function winterWords(m: Moment): string {
    if (round) {
      // Two lines at most on a small phone: the panel keeps one height while somebody picks branches.
      const limit = percent(round.limit);
      const goal = `Goal: next summer, more of the tree in good light, without losing lit spots. Cut up to ${limit}.`;
      if (m.wounds.length === 0) return scene ? goal : `${NO_PICTURE} ${goal}`;
      if (m.score.cut <= round.limit) return `You cut off ${amount(m.score.cut)} of the tree. You can go up to ${limit}. When you're done, see next summer.`;
      return `You cut off ${overLimit(m)}. The limit is ${limit}, from Purdue's guide. Press Undo.`;
    }
    if (m.score.cut <= 0) {
      if (m.tree.pastCuts.some((c) => c.year === m.tree.year)) return "You took off dead wood. Cut more, or see next summer.";
      if (!m.summers && isMine(m.tree)) return `${NOT_A_SCAN} It has grown for ${m.tree.year} summers, counting the ones before it was planted.${scene ? "" : ` ${NO_PICTURE}`}`;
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

  function addPin(at: Vec3, kind: "cut" | "cut dashed" | "note", text: string, look = "", along: Vec3 | null = null, press: (() => void) | null = null, number = false) {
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
      // Numbers stand close together, and their tap areas overlap. A tap goes to the nearest one.
      tag.onclick = number ? (e) => nearestNumber(e).press!() : press;
      if (round && !number) {
        // A browser gives a wide finger the nearest thing it can press. On /test a finger beside the word means the branch there.
        let beside: { x: number; y: number } | null = null;
        tag.onpointerdown = ({ clientX: x, clientY: y }) => {
          const b = tag.getBoundingClientRect();
          beside = x < b.left || x > b.right || y < b.top || y > b.bottom ? { x, y } : null;
        };
        tag.onclick = () => (beside ? tap(beside.x, beside.y) : press());
      }
    }
    marks.append(tag);
    if (number) for (const part of [tag, element]) part.classList.add("number", `n${Number(text) - 1}`);
    pins.push({ at, element, tag, along, width: tag.offsetWidth, number, press });
  }

  function nearestNumber(e: MouseEvent): Pin {
    const far = ({ tag }: Pin) => {
      const b = tag.getBoundingClientRect();
      return Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY);
    };
    return pins.filter((p) => p.number).reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  function placePins(lens: Lens, growing: number) {
    marks.style.visibility = pinsWait && growing < 1 ? "hidden" : "";
    if (growing >= 1) pinsWait = false;
    const stage = $("stage").getBoundingClientRect();
    const taken: { x: number; y: number; w: number }[] = [];
    // The small map of the whole tree has the corner. Words stay left of it.
    const map = scene?.zoomed ? document.getElementById("map")?.parentElement!.getBoundingClientRect() : undefined;
    // The picked number gets its place first, right on its cut.
    const numbers: { x: number; y: number }[] = [];
    for (const p of [...pins].sort((a, b) => Number(b.tag.classList.contains("on")) - Number(a.tag.classList.contains("on")))) {
      const s = onScreen(lens, p.at);
      let angle = 0;
      if (p.along) {
        const b = onScreen(lens, p.at.map((x, k) => x + p.along![k]! * 0.1) as Vec3);
        angle = Math.atan2(b.y - s.y, b.x - s.x) + Math.PI / 2;
      }
      p.element.style.transform = `translate(${s.x}px, ${s.y}px) rotate(${angle}rad)`;
      if (p.number) {
        // A number sits on its cut. Where two would cover each other, the later one moves to the nearest free place.
        const spot = NEARBY.map((d) => ({ x: s.x + d.x, y: s.y + d.y })).find((c) => !numbers.some((n) => Math.hypot(n.x - c.x, n.y - c.y) < 24)) ?? s;
        numbers.push(spot);
        p.tag.style.transform = `translate(${spot.x - 11}px, ${spot.y - 11}px)`;
        continue;
      }
      const end = map && s.y - 50 < map.bottom ? map.left : stage.right;
      const right = s.x + 26 + p.width < end - 6;
      const x = Math.max(stage.left + 6, right ? s.x + 24 : Math.min(s.x - 24, end - 6) - p.width);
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

  /** The colour key needs room above the tree, and it comes and goes. */
  let remeasure = () => {};
  function draw(grow = false) {
    const summer = now.phase === "summer";
    scene?.show({
      tree: now.tree, before: grow ? past.at(-1)!.tree : null, leaves: summer, paint: lightView ? "light" : summer ? "answer" : "plain",
      light: now.light, fruit: now.fruit, wounds: now.wounds, fallen: now.fallen,
    }, grow);
    document.body.dataset.air = lightView ? "light" : now.phase;
    $("key-summer").hidden = !summer || lightView;
    $("key-light").hidden = !lightView;
    if (round) remeasure();
  }

  /** Writes everything on the page from `now`. */
  function refresh(grow = false) {
    picked = null;
    clearPins();
    draw(grow);
    const summer = now.phase === "summer";
    $("line").textContent = !summer ? winterLine() : round ? resultLine() : "This is next summer.";
    button("next").textContent = !summer ? "See next summer" : round ? round.nextWords() : now.summers < MOST_SUMMERS ? "Cut again next winter" : "Start a new tree";
    button("undo").disabled = past.length === 0 || (summer && round !== null);
    button("list-open").disabled = summer;
    writeOwn();
    writeScore(shown, grow && scene?.growing ? 0 : 1);
    if (now.story) {
      if (round) findHint();
      sayStory();
      pinsWait = grow;
    } else say(winterWords(now));
    if (round) {
      for (const id of ["remove", "shorten", "beside", "bigger"]) button(id).hidden = summer;
      button("rules-open").hidden = !summer;
      noBranch();
      if (summer) scene?.resetZoom();
    }
    describe("Use the branch list to pick one.");
    // On /test it comes after somebody's own summer, so the test still measures what they did by themselves.
    button("good").hidden = round !== null && !summer;
    showButtons();
    scene?.setSize([now.tree, now.winterStart, now.uncut]);
    hideEnd();
    if (endWaits && !scene?.growing) showEnd();
    round?.shown(now);
  }

  // ---- After each summer on /test: did it help, by how much, and what to try next ----

  const resultLine = () => (now.wounds.length === 0 ? "Next summer, with no cuts." : now.story!.helped ? "Next summer: that helped." : "Next summer: not a win yet.");
  const hints = new WeakMap<Moment, Hint>();
  /** Somebody tapped a spot in summer and is reading about it. A hint that comes in now waits. */
  let reading = false;

  function sayStory(aloud = true) {
    reading = false;
    const { text, labels } = now.story!;
    if (!round) {
      say(text, aloud);
      for (const l of labels) addPin(l.at, "note", l.text, l.kind);
      return;
    }
    const hint = hints.get(now);
    say(`${resultWords(now)}\n${hint?.text ?? "Looking for one thing to try next…"}`, aloud);
    // Two words on the tree at most: a phone has no room for more.
    if (hint?.pin) addPin(hint.pin.at, "note", hint.pin.text, "plain");
    for (const l of labels.filter((l) => l.kind !== "shade").slice(0, 1)) addPin(l.at, "note", l.kind === "shoots" ? l.text : "More light here", l.kind);
    scene?.mark(hint?.pin?.branch ?? null, null);
  }

  /** Plays out a few more cuts, one between two pictures, so the summer keeps growing smoothly meanwhile. */
  function findHint() {
    const summer = now, winter = past.at(-1);
    if (hints.has(summer) || !winter) return;
    const work = tryNext(engine, winter, summer, scene?.lens.turn ?? 0);
    const go = () => {
      if (now !== summer) return;
      if (scene?.growing) return void setTimeout(go, 100);
      const step = work.next();
      if (!step.done) return void setTimeout(go);
      hints.set(summer, step.value);
      if (reading) return;
      clearPins();
      sayStory();
      scene?.draw();
    };
    setTimeout(go);
  }

  const winterLine = () => (scene ? "Tap a branch to cut it." : "Pick a branch to cut.");

  /** On /test the four branch buttons always stand there. With nothing picked, only "Next branch" can be pressed. */
  function noBranch() {
    for (const id of ["remove", "shorten", "bigger"]) {
      button(id).disabled = true;
      button(id).removeAttribute("aria-label");
      const small = button(id).querySelector("small");
      if (small) small.textContent = "";
    }
  }

  /** The picture in words, for people who listen to the page. */
  function describe(todo = "") {
    $("tree").setAttribute("aria-label", now.phase === "summer"
      ? `The tree next summer: ${now.score.spots} lit spots, which is ${percent(now.score.lit)} of its young wood, and ${now.score.fruit} fruit`
      : `A fruit tree in winter with ${branches(now.tree).length} branches. ${todo}`.trim());
  }

  function showButtons() {
    $("do-tree").inert = (picked !== null && !round) || good.on;
    if (!round) $("do-branch").inert = picked === null;
    // While somebody picks branches on a phone, the panel is only its numbers and its buttons, and the tree gets the rest.
    if (round) document.body.classList.toggle("choosing", now.phase === "winter" && !good.on);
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

  /** The red line where a whole branch comes off. */
  function addCutLine(first: number, text: string, press: (() => void) | null, number = false) {
    const { byId } = mapOf(now.tree);
    const n = byId.get(first)!;
    const base = byId.get(n.parent!)!.position;
    addPin(base.map((x, k) => x + (n.position[k]! - x) * 0.6) as Vec3, "cut", text, "", n.direction, press, number);
  }

  function select(next: Picked | null) {
    picked = next;
    writeOwn();
    writeScore(shown, 1);
    clearPins();
    pinsWait = false;
    scene?.mark(picked && (picked.first === null ? picked.beyond : picked.whole), picked && picked.beyond);
    showButtons();
    if (!picked) {
      if (round) {
        $("line").textContent = winterLine();
        noBranch();
      }
      say(winterWords(now), false);
      return;
    }
    const { byId } = mapOf(now.tree);
    const { first, end } = picked;
    // On /test the second tap of a double tap must not land on a word that wasn't there before.
    const since = performance.now() + (round ? 600 : 0);
    const onTree = (kind: "thin" | "head") => () => { if (performance.now() >= since) cut(kind); };
    if (first !== null) addCutLine(first, "Remove", onTree("thin"));
    if (end !== null) addPin(byId.get(end)!.position, "cut dashed", "Shorten", "soft", byId.get(end)!.direction, onTree("head"));
    const name = nameOf(now.tree, first, scene?.lens.turn ?? 0);
    if (round) {
      showPicked(name, picked);
      return;
    }
    say(first === null ? (end === null ? `The trunk. You can't take it off, and Shorten is off: ${NO_SPOT}.` : "The trunk. You can shorten it, but not take it all.")
      : end === null ? `${name}. ${scene ? "Cut it at the red line" : "Take the whole branch off"}. Shorten is off: ${NO_SPOT}.`
      : !scene ? `${name}. Take the whole branch off, or shorten it.`
      : `${name}. Cut it at the solid red line, or shorten it at the dashed one.`);
    const [remove, shorten, bigger] = [button("remove"), button("shorten"), button("bigger")];
    remove.disabled = first === null;
    remove.querySelector("small")!.textContent = first === null ? "Not the trunk" : size(first, woodShare(now.tree, picked.whole));
    shorten.disabled = end === null;
    shorten.querySelector("small")!.textContent = end === null ? "No good spot" : size(end, woodShare(now.tree, picked.beyond));
    bigger.disabled = biggerThan(picked) === null;
    scene?.draw();
  }

  /** While zoomed, the picture goes along with the picked branch. If not all of it fits, the place of the cut does. */
  function follow(first: number | null) {
    scene?.bring(middle(now.tree, first).position);
    const { byId } = mapOf(now.tree);
    if (first !== null) scene?.bring(byId.get(byId.get(first)!.parent!)!.position);
  }

  /** The picked branch on /test: its name where everybody looks, and what each cut takes under its button. */
  function showPicked(name: string, { first, end, whole, beyond }: Picked) {
    const does = first === null ? (end === null ? `The trunk can't be taken off. Shorten is off: ${NO_SPOT}.` : "The trunk can be shortened, but not taken off.")
      : end === null ? `Shorten is off: ${NO_SPOT}.`
      : !scene ? "Remove takes the whole branch. Shorten takes its end."
      : "Remove cuts at the solid red line. Shorten cuts at the dashed one.";
    $("line").textContent = name;
    say(does, false);
    tell(`${name}. ${does}`);
    const fill = (id: string, words: string, part: string | null, why: string) => {
      const b = button(id);
      b.disabled = part === null;
      b.querySelector("small")!.textContent = part?.replace("under ", "<").replace(" the ", " ") ?? why;
      b.setAttribute("aria-label", `${words}, ${part ?? why}`);
    };
    fill("remove", "Remove the whole branch", first === null ? null : size(first, woodShare(now.tree, whole)), "not the trunk");
    fill("shorten", "Shorten the branch", end === null ? null : size(end, woodShare(now.tree, beyond)), "no spot");
    button("bigger").disabled = biggerThan({ first, end, whole, beyond }) === null;
    follow(first);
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
    // On /test a tap in winter always picks a branch: the nearest one, however far off the finger is.
    const id = pick(now.tree, scene.lens, x, y, round && !good.on && now.phase === "winter" ? Infinity : REACH);
    if (good.on && good.tap(id)) return;
    if (now.phase === "summer") {
      clearPins();
      if (id === null) {
        sayStory(false);
      } else {
        reading = true;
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
  const letGo = () => {
    select(null);
    button("next").focus({ preventScroll: true });
  };
  if (!round) button("cancel").onclick = letGo;
  else button("beside").onclick = () => {
    const id = branchBeside(now.tree, picked?.first ?? null);
    if (id !== null) select(choose(id, id));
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
      say(`Not yet. You cut off ${overLimit(now)}, and the limit is ${percent(round.limit)}. Press Undo to put a branch back.`);
      button("undo").focus({ preventScroll: true });
      return false;
    }
    if (now.wounds.length > 0 || leftAlone === now) return true;
    leftAlone = now;
    settled = performance.now() + 600;
    say(`Nothing cut yet. ${scene ? "Tap a branch" : "Pick one from the branch list"}, or press again to leave this tree as it is.`);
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
  /** The address never says what somebody picked for "Make it like my tree". */
  const newAddress = (tree: Tree) => history.replaceState(null, "", isMine(tree) ? location.pathname : `?tree=${tree.seed}`);
  function newTree(next: Moment) {
    good.close();
    shown = next.score;
    go(next);
    newAddress(next.tree);
    scene?.resetZoom();
  }
  if (!round) {
    button("new-tree").onclick = () => newTree(start(engine, nextSeed(now.tree.seed)));
    const mine = $<HTMLDialogElement>("mine");
    const form = mine.querySelector("form")!;
    const picks = () => new FormData(form);
    const explain = () => {
      const young = picks().get("age") === "new";
      for (const f of form.querySelectorAll<HTMLFieldSetElement>(".later")) f.disabled = young;
      $("mine-note").textContent = young ? "A tree this young has only a few short branches. It has no shape yet, and it isn't crowded." : NOT_A_SCAN;
    };
    form.onchange = explain;
    button("mine-open").onclick = () => {
      explain();
      mine.showModal();
    };
    form.onsubmit = () => {
      const all = picks();
      const { seed, shape, years } = myTree({ age: all.get("age") as Age, form: all.get("form") as Form, crowd: all.get("crowd") as Crowd });
      newTree(open(engine, grow(seed, shape, years)));
      // The dialog puts focus back on the button that opened it, so move it after that.
      setTimeout(() => button("next").focus({ preventScroll: true }));
    };
  }
  function setLight(on: boolean) {
    lightView = on;
    for (const id of ["light", "good-light"]) button(id).setAttribute("aria-pressed", String(on));
  }
  button("light").onclick = () => {
    setLight(!lightView);
    draw();
    if (round && picked) {
      // The branch stays picked, with its red marks and its name.
      select(picked);
      tell(lightView ? "Light view on. Warm colors get more sun." : "Light view off.");
    } else if (now.phase === "winter") say(lightView ? (round ? LIGHT_SOON : LIGHT_NOW) : winterWords(now));
    else $("live").textContent = lightView ? "Light view on. Warm colors get more sun." : "Light view off.";
  };

  // ---- "Show me a good answer" ----

  /** The visitor's own tree, put aside while the answer has the screen. */
  let kept: { now: Moment; past: Moment[]; asking: boolean; light: boolean } | null = null;
  const good = goodAnswer({
    scene,
    tell,
    say,
    clearPins,
    pinCut({ node, kind }, text, press) {
      const n = mapOf(now.tree).byId.get(node)!;
      if (kind === "thin") addCutLine(node, text, press, true);
      else addPin(n.position, "cut", text, "", n.direction, press, true);
    },
    pinLabels() {
      for (const l of now.story!.labels) addPin(l.at, "note", l.text, l.kind);
    },
    borrow() {
      if (scene?.growing) scene.finishGrowing();
      kept = { now, past: [...past], asking: ask !== null && !$("ask").hidden, light: lightView };
      picked = null;
      // The table may still hold the example.
      writeOwn();
      setLight(false);
      hideEnd();
      endWaits = false;
      button("undo").disabled = true;
      return kept;
    },
    view(m, from) {
      past.length = 0;
      if (from) past.push(from);
      now = m;
      shown = m.score;
      clearPins();
      pinsWait = from !== null;
      draw(from !== null);
      describe();
      scene?.setSize([m.tree, m.winterStart, m.uncut]);
    },
    showButtons,
    light() {
      setLight(!lightView);
      draw();
      tell(lightView ? "Light view on. Warm colors get more sun." : "Light view off.");
    },
    opened: () => round?.opened(),
    giveBack(show) {
      const { now: mine, past: before, asking, light } = kept!;
      kept = null;
      past.splice(0, past.length, ...before);
      now = mine;
      setLight(light);
      if (!show) return;
      shown = now.score;
      refresh();
      // The question was on the screen and is not answered yet, so it comes back.
      if (asking) ask!.show();
      settled = performance.now() + 500;
      button("good").focus({ preventScroll: true });
    },
  });
  button("good").onclick = (e) => {
    if (growing || e.timeStamp < settled) return;
    // On /test they see their own summer to the end first.
    if (round && scene?.growing) return scene.finishGrowing();
    good.open();
  };

  button("turn-left").onclick = () => scene?.turnStep(-1);
  button("turn-right").onclick = () => scene?.turnStep(1);
  button("zoom-out").onclick = () => {
    scene?.resetZoom();
    // This button goes away with the zoom.
    if (round) button("nearer").focus({ preventScroll: true });
  };
  if (round) {
    const zoom = (by: number) => {
      const s = $("stage").getBoundingClientRect();
      scene?.zoomBy(by, s.x + s.width / 2, s.y + s.height / 2);
      if (picked) follow(picked.first);
    };
    button("nearer").onclick = () => zoom(1.6);
    button("farther").onclick = () => zoom(1 / 1.6);
  }

  // ---- Branch list and about ----

  const list = $<HTMLDialogElement>("list");
  const about = $<HTMLDialogElement>("about");
  for (const d of document.querySelectorAll("dialog")) {
    for (const b of d.querySelectorAll<HTMLButtonElement>("[data-close]")) b.onclick = () => d.close();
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
    if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
    if (good.on) good.back();
    else if (picked) letGo();
  });

  // ---- Fingers, mouse and wheel on the tree ----

  if (scene) {
    const canvas = $("tree");
    const fingers = new Map<number, { x: number; y: number }>();
    /** How far the finger got from where it came down. A finger that only shakes still taps. */
    let moved = 0;
    let from = { x: 0, y: 0 };
    const slack = (e: PointerEvent) => (e.pointerType === "mouse" ? 8 : 14);
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1 };
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (fingers.size === 0) {
        moved = 0;
        from = { x: e.clientX, y: e.clientY };
      }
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
      const still = moved < slack(e);
      moved = Math.max(moved, Math.hypot(e.clientX - from.x, e.clientY - from.y));
      if (fingers.size === 1 && moved < slack(e)) return;
      // The tree starts turning from here, without a jump.
      const dx = still ? 0 : e.clientX - f.x;
      f.x = e.clientX;
      f.y = e.clientY;
      if (two) {
        const after = spread();
        scene.zoomBy(after.d / two.d, after.x, after.y, after.x - two.x, after.y - two.y);
      } else if (fingers.size === 1) scene.turnBy(dx * 0.008);
    });
    const lift = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      if (e.type === "pointerup" && fingers.size === 0 && moved < slack(e)) tap(e.clientX, e.clientY);
    };
    canvas.addEventListener("pointerup", lift);
    canvas.addEventListener("pointercancel", lift);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      scene.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });

    scene.onFrame = (lens, growing) => {
      placePins(lens, growing);
      if (endWaits && growing >= 1) showEnd();
      button("zoom-out").hidden = !scene.zoomed;
      document.body.classList.toggle("near", scene.zoomed);
      if (round) {
        button("farther").disabled = !scene.zoomed;
        button("nearer").disabled = scene.near > 3.99;
        if (scene.zoomed) drawMap($<HTMLCanvasElement>("map"), now.tree, picked?.whole ?? null, lens, $("stage").getBoundingClientRect());
      }
      if (shown !== now.score) writeScore(shown, Math.max(0, Math.min(1, (growing - 0.7) / 0.3)));
    };
    let screen = "";
    const measure = () => {
      const s = $("stage").getBoundingClientRect();
      // The colour key sits at the top. It is taller, and nearer the tree, on a wide screen.
      const top = innerWidth >= 900 ? 62 : round && now.phase === "winter" && !lightView ? 8 : 36;
      const same = screen === `${innerWidth} ${innerHeight}`;
      screen = `${innerWidth} ${innerHeight}`;
      scene.setFree({ left: s.left + 8, top: s.top + top, width: s.width - 16, height: s.height - top }, round !== null && same);
    };
    remeasure = measure;
    if (round) scene.marked = 2.3;
    new ResizeObserver(measure).observe($("stage"));
    addEventListener("resize", measure);
    measure();
    scene.setSize([now.tree], true);
  } else for (const id of ["turn-left", "turn-right", "light", "good-light"]) button(id).hidden = true;
  refresh();

  // ---- The example: only for a visitor who didn't ask for a certain tree ----

  if (scene && !round && now.tree.seed === EXAMPLE.seed && !asksForTree(location.search)) {
    const fresh = now;
    /** Any of these hands the tree over, at once. */
    const TOUCHES = ["pointerdown", "keydown", "wheel", "click"] as const;
    const handOver = () => {
      stop();
      for (const t of TOUCHES) removeEventListener(t, touched, true);
      watching = false;
      $("pair").hidden = true;
      document.body.classList.remove("still");
      past.length = 0;
      now = fresh;
      shown = now.score;
      refresh();
    };
    const touched = (e: Event) => {
      if (e instanceof KeyboardEvent && ["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      handOver();
      // The big button changes its words now, so this press was not meant for the new ones.
      if (e.target === button("next")) settled = performance.now() + 700;
    };
    const line = (text: string) => { $("line").textContent = text; };
    const result = (m: Moment) => {
      writeExample(m);
      line("Your turn. Tap a branch.");
      say(`In the example, ${m.story!.verdict.replace(/^That/, "that")}`);
    };
    const buttons = () => {
      button("next").textContent = "Try it yourself";
      button("undo").disabled = true;
      button("list-open").disabled = false;
    };
    const stop = playExample({
      cut(m) {
        past.push(now);
        now = m;
        clearPins();
        draw();
        writeScore(shown, 1);
        line("One cut.");
        say(`That took off ${amount(m.score.cut)} of the tree.`, false);
      },
      summer(m) {
        past.push(now);
        now = m;
        refresh(true);
        buttons();
        line("One summer later.");
        say(m.story!.verdict, false);
      },
      over(m) {
        handOver();
        if (m) result(m);
      },
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? ({ cut: c, summer: m }) => {
      $("pair").hidden = false;
      const trees = [fresh.tree, m.tree];
      const bare = { before: null, wounds: [], fallen: [] };
      scene.photograph({ ...bare, tree: fresh.tree, leaves: false, paint: "plain", light: fresh.light, fruit: [] }, withAllBeyond(fresh.tree, EXAMPLE.first), trees, $("pair-before"));
      scene.photograph({ ...bare, tree: m.tree, leaves: true, paint: "answer", light: m.light, fruit: m.fruit, wounds: c.wounds }, null, trees, $("pair-after"));
      document.body.classList.add("still");
      clearPins();
      buttons();
      result(m);
    } : null);
    watching = true;
    for (const t of TOUCHES) addEventListener(t, touched, { capture: true, passive: true });
    writeOwn();
    buttons();
    line("Watch one cut.");
    say("This branch goes first.", false);
    scene.mark(withAllBeyond(now.tree, EXAMPLE.first), null);
    addCutLine(EXAMPLE.first, "Cut here", null);
  }
  document.body.dataset.ready = "yes";

  return {
    show(moments) {
      good.close();
      setLight(false);
      past.splice(0, past.length, ...moments);
      now = past.pop()!;
      shown = now.score;
      refresh();
      scene?.resetZoom();
    },
    good: (ready) => good.open(ready),
    closeTop() {
      const over = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (over) over.close();
      else if (good.on) good.back();
      else if (picked) select(null);
      else return false;
      return true;
    },
  };
}
