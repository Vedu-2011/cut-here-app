import {
  BufferGeometry, Camera, DoubleSide, Matrix4, Mesh, PlaneGeometry, Scene as Stage, ShaderMaterial, Vector3, WebGLRenderer,
} from "three";
import type { IUniform, Object3D } from "three";
import type { Tree, Vec3 } from "../contract.ts";
import { firstPiece, mapOf, withAllBeyond } from "./branches.ts";
import type { Fallen, Wound } from "./game.ts";
import { BACK, EYE, fit, onScreen, sizeOf } from "./lens.ts";
import type { Box, Lens, Size } from "./lens.ts";
import { fruitMesh, leafMesh, rgb, roundMesh, woodMesh } from "./meshes.ts";
import type { Paint, WoodMesh } from "./meshes.ts";
import * as code from "./shaders.ts";

export interface Picture {
  tree: Tree;
  /** Set only while showing a summer that just grew: the same tree one season earlier. */
  before: Tree | null;
  leaves: boolean;
  paint: Paint;
  light: Map<number, number>;
  fruit: readonly number[];
  wounds: readonly Wound[];
  fallen: readonly Fallen[];
}

const AIR = {
  winter: { uSkyTop: "#9DB4CB", uSkyLow: "#FCDDB4", uSun: "#FFF6DC", uHillFar: "#C9B3B8", uHillNear: "#A593A6", uGroundNear: "#C9BFB4", uGroundFar: "#B5A6AC" },
  summer: { uSkyTop: "#86BFE0", uSkyLow: "#FFF0C9", uSun: "#FFFDF0", uHillFar: "#A9C9A6", uHillNear: "#7FAE7C", uGroundNear: "#B4CC78", uGroundFar: "#8DB573" },
  light: { uSkyTop: "#1D1433", uSkyLow: "#5A3560", uSun: "#8A5470", uHillFar: "#3C2750", uHillNear: "#2F1F43", uGroundNear: "#372749", uGroundFar: "#2C1E3E" },
} as const;
type AirName = keyof typeof AIR;

const GROW_MS = 2000;
const FALL_MS = 700;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const smooth = (t: number) => t * t * (3 - 2 * t);

interface Falling { of: Tree; mesh: Object3D[]; uniform: IUniform<Vector3>; tip: number; drop: number; from: number }

export class TreeScene {
  /** Called after every drawn frame, so labels can follow the tree. */
  onFrame: (lens: Lens, growing: number) => void = () => {};
  lens: Lens = { focal: 900, cx: 200, cy: 300, turn: 0 };
  readonly frames: number[] = [];

  private renderer: WebGLRenderer;
  private stage = new Stage();
  private camera = new Camera();
  private canvas: HTMLCanvasElement;
  private u = {
    uTurn: { value: 0 }, uGrow: { value: 1 }, uPixel: { value: 900 }, uGlow: { value: 0 }, uDim: { value: 0 }, uShade: { value: 1 },
    uLeast: { value: 0.62 }, uMarked: { value: 1.25 }, uInverse: { value: new Matrix4() }, uEye: { value: new Vector3(0, EYE, BACK) },
    uSkyTop: { value: new Vector3() }, uSkyLow: { value: new Vector3() }, uSun: { value: new Vector3() },
    uHillFar: { value: new Vector3() }, uHillNear: { value: new Vector3() },
    uGroundNear: { value: new Vector3() }, uGroundFar: { value: new Vector3() },
  };
  private still = { uFall: { value: new Vector3() }, uFallAt: { value: new Vector3() }, uFallAxis: { value: new Vector3(1, 0, 0) } };
  private made: Object3D[] = [];
  private later: (() => void)[] = [];
  private wood: WoodMesh | null = null;
  private falling = new Map<number, Falling>();
  private picture: Picture | null = null;
  private air: AirName = "winter";
  private airFrom: number[] = [];
  private airStart = -Infinity;
  private dimTo = 0;
  private growStart = -Infinity;
  private free: Box = { left: 0, top: 0, width: 300, height: 300 };
  private freeTo: Box = this.free;
  private size: Size = { reach: 1.4, height: 3.3 };
  private sizeTo: Size = this.size;
  private zoom = { by: 1, x: 0, y: 0 };
  private turnTo: number | null = null;
  private asked = 0;
  private last = 0;
  /** Dots per screen pixel: the best this screen can show, and what is used while things move. */
  private best = Math.min(2, devicePixelRatio || 1);
  private sharp = this.best;
  private using = this.best;
  private slow = 0;
  private crawl = 0;
  private wasBusy = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.sharp);
    this.renderer.autoClear = false;
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorld.makeTranslation(0, EYE, BACK);
    this.camera.matrixWorldInverse.makeTranslation(0, -EYE, -BACK);
    this.camera.matrixWorldAutoUpdate = false;
    const sky = new Mesh(new PlaneGeometry(2, 2), this.material(code.skyVertex, code.skyFragment, false));
    sky.renderOrder = 0;
    sky.frustumCulled = false;
    this.stage.add(sky);
    this.setAir("winter", false);
    // Build the summer's drawing programs before anyone asks for a summer, so the first one starts without a hitch.
    const early = new Mesh(new PlaneGeometry(0, 0));
    for (const [v, f, solid] of [
      [code.leafVertex, code.leafFragment, true], [code.leafShadowVertex, code.shadowFragment, false],
      [code.roundVertex, code.fruitFragment, true], [code.roundVertex, code.woundFragment, true],
    ] as const) {
      const m = this.material(v, f, solid);
      this.later.push(() => {
        early.material = m;
        this.renderer.compile(early, this.camera, this.stage);
      });
    }
    canvas.addEventListener("webglcontextrestored", () => this.draw());
  }

  /** One drawing program per kind of thing, kept for good: building one takes much longer than using it. */
  private kept = new Map<string, ShaderMaterial>();

  private material(vertexShader: string, fragmentShader: string, depth: boolean, more: Record<string, IUniform> = this.still) {
    const key = vertexShader + fragmentShader;
    let m = more === this.still ? this.kept.get(key) : undefined;
    if (!m) {
      m = new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...this.u, ...more }, depthTest: depth, depthWrite: depth, side: DoubleSide });
      if (more === this.still) this.kept.set(key, m);
    }
    return m;
  }

  private add(g: BufferGeometry, vertex: string, fragment: string, shadow: string | null, more: Record<string, IUniform> = this.still): Object3D[] {
    const parts: Mesh[] = [];
    if (shadow) {
      parts.push(new Mesh(g, this.material(shadow, code.shadowFragment, false, more)));
      parts[0]!.renderOrder = 1;
    }
    const solid = new Mesh(g, this.material(vertex, fragment, true, more));
    solid.renderOrder = 2;
    parts.push(solid);
    for (const p of parts) {
      p.frustumCulled = false;
      this.stage.add(p);
    }
    return parts;
  }

  private drop(parts: readonly Object3D[]) {
    for (const p of parts) {
      this.stage.remove(p);
      if (p instanceof Mesh) {
        p.geometry.dispose();
      }
    }
  }

  /** `grow` plays the two-second summer. Everything else about the picture is shown at once. */
  show(p: Picture, grow: boolean) {
    this.finishGrowing();
    this.drop(this.made);
    this.made = [];
    this.picture = p;
    const moving = grow && !calm.matches;
    this.wood = woodMesh(p.tree, p.paint, p.light, moving ? p.before : null);
    this.made.push(...this.add(this.wood.geometry, code.woodVertex, code.woodFragment, code.woodShadowVertex));
    if (p.leaves) this.made.push(...this.add(leafMesh(p.tree, p.paint, p.light, moving), code.leafVertex, code.leafFragment, code.leafShadowVertex));
    if (p.leaves) this.made.push(...this.add(fruitMesh(p.tree, p.fruit), code.roundVertex, code.fruitFragment, null));
    this.addWounds(p);
    this.showFallen(p);
    this.dimTo = 0;
    this.u.uDim.value = 0;
    this.u.uLeast.value = p.paint === "light" && !p.leaves ? 1.1 : 0.62;
    if (moving) {
      this.growStart = performance.now();
      this.u.uGrow.value = 0;
    }
    // The very first picture has nothing to fade from.
    this.setAir(p.paint === "light" ? "light" : p.leaves ? "summer" : "winter", !calm.matches && this.airFrom.length > 0);
    this.draw();
  }

  /** Draws one still picture into another canvas. Only for people who asked for less motion: everything is in place at once. */
  photograph(p: Picture, marked: ReadonlySet<number> | null, trees: readonly Tree[], into: HTMLCanvasElement) {
    const { free, freeTo, size, sizeTo } = this;
    const { clientWidth: width, clientHeight: height } = into;
    this.show(p, false);
    this.mark(marked, null);
    this.free = this.freeTo = { left: 6, top: 6, width: width - 12, height: height - 12 };
    this.size = this.sizeTo = sizeOf(trees);
    this.frame(performance.now());
    into.width = width * this.using;
    into.height = height * this.using;
    into.getContext("2d")!.drawImage(this.canvas, 0, 0, into.width, into.height, 0, 0, into.width, into.height);
    Object.assign(this, { free, freeTo, size, sizeTo });
  }

  private addWounds(p: Picture) {
    const { byId } = mapOf(p.tree);
    const rounds = p.wounds.flatMap((w) => {
      const n = byId.get(w.at);
      if (!n) return [];
      const out = w.toward ? n.radius * 0.9 : 0;
      return [{ at: n.position.map((x, k) => x + (w.toward?.[k] ?? 0) * out) as Vec3, radius: Math.max(0.011, w.radius * 1.2) }];
    });
    if (rounds.length) this.made.push(...this.add(roundMesh(rounds), code.roundVertex, code.woundFragment, null));
  }

  private showFallen(p: Picture) {
    const wanted = new Map(p.fallen.map((f) => [f.first, f]));
    for (const [first, f] of this.falling) {
      if (wanted.get(first)?.tree === f.of) continue;
      this.drop(f.mesh);
      this.falling.delete(first);
    }
    for (const [first, f] of wanted) {
      if (this.falling.has(first)) continue;
      const { byId } = mapOf(f.tree);
      const n = byId.get(first)!;
      const at = byId.get(n.parent!)!.position;
      const pieces = withAllBeyond(f.tree, first);
      // It lands lying down: tipped over by as much as the whole branch was standing up.
      const middle = [0, 0, 0];
      for (const id of pieces) byId.get(id)!.position.forEach((x, k) => (middle[k]! += (x - at[k]!) / pieces.size));
      const tip = Math.atan2(middle[1]!, Math.hypot(middle[0]!, middle[2]!));
      const flat = Math.hypot(n.direction[0], n.direction[2]);
      // It tips over sideways, the way it was already leaning.
      const axis = flat > 0.05 ? new Vector3(n.direction[2] / flat, 0, -n.direction[0] / flat) : new Vector3(0.6, 0, 0.8);
      const uniform = { value: new Vector3(0, 0, 1) };
      const own = { uFall: uniform, uFallAt: { value: new Vector3(...at) }, uFallAxis: { value: axis } };
      const mesh = this.add(woodMesh(f.tree, "plain", p.light, null, pieces).geometry, code.woodVertex, code.woodFragment, code.woodShadowVertex, own);
      this.falling.set(first, { of: f.tree, mesh, uniform, tip, drop: at[1], from: calm.matches ? -Infinity : performance.now() });
    }
  }

  /** Paints the branch that is picked. `beyond` = the part that "Shorten it" would take off. */
  mark(whole: ReadonlySet<number> | null, beyond: ReadonlySet<number> | null) {
    const wood = this.wood;
    if (!wood) return;
    const attribute = wood.geometry.getAttribute("aMark");
    const marks = attribute.array as Float32Array;
    for (let i = 0; i < marks.length; i++) {
      const id = wood.owner[i]!;
      marks[i] = beyond?.has(id) ? 2 : whole?.has(id) ? 1 : 0;
    }
    attribute.needsUpdate = true;
    this.dimTo = whole ? 1 : 0;
    if (calm.matches) this.u.uDim.value = this.dimTo;
    this.draw();
  }

  /** Half the least width of a picked branch, in pixels. */
  set marked(pixels: number) {
    this.u.uMarked.value = pixels;
  }

  /** The part of the screen that no panel covers. `slowly` = the panel changed, not the screen: the tree glides there. */
  setFree(free: Box, slowly = false) {
    this.freeTo = free;
    if (!slowly || calm.matches) this.free = free;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.renderer.setSize(w, h, false);
    this.draw();
  }

  /** The tree sizes to leave room for. The picture zooms there gently instead of jumping. */
  setSize(trees: readonly Tree[], now = false) {
    this.sizeTo = sizeOf(trees);
    if (now || calm.matches) this.size = this.sizeTo;
    this.draw();
  }

  turnBy(angle: number) {
    this.turnTo = null;
    this.lens.turn += angle;
    this.draw();
  }

  /** One press of a turn button: an eighth of a full turn. */
  turnStep(way: 1 | -1) {
    const from = this.turnTo ?? this.lens.turn;
    this.turnTo = from + (way * Math.PI) / 4;
    if (calm.matches) this.lens.turn = this.turnTo;
    this.draw();
  }

  /** Zoom around a point on the screen, and move the picture by dx, dy. */
  zoomBy(by: number, x: number, y: number, dx = 0, dy = 0) {
    const before = this.zoom.by;
    const next = Math.max(1, Math.min(4, before * by));
    const k = next / before;
    const home = fit(this.free, this.size);
    this.zoom.x = (this.zoom.x + home.cx - x) * k + x - home.cx + dx;
    this.zoom.y = (this.zoom.y + home.cy - y) * k + y - home.cy + dy;
    this.zoom.by = next;
    const roomX = (next - 1) * this.free.width * 0.5;
    const roomY = (next - 1) * this.free.height;
    this.zoom.x = Math.max(-roomX, Math.min(roomX, this.zoom.x));
    this.zoom.y = Math.max(-roomY * 0.6, Math.min(roomY, this.zoom.y));
    this.draw();
  }

  /** Moves a zoomed picture just enough that this place on the tree can be seen. */
  bring(at: Vec3) {
    if (!this.zoomed) return;
    const s = onScreen(this.aim(), at);
    const { left, top, width, height } = this.free;
    const inside = (x: number, from: number, long: number, before = Math.min(70, long * 0.3)) => {
      const after = Math.min(70, long * 0.3);
      return Math.max(from + before, Math.min(from + long - after, x)) - x;
    };
    const dx = inside(s.x, left, width);
    // The small map has the corner at the top right.
    const under = s.x + dx > left + width - 150 ? Math.min(150, height * 0.55) : undefined;
    this.zoomBy(1, 0, 0, dx, inside(s.y, top, height, under));
  }

  resetZoom() {
    this.zoom = { by: 1, x: 0, y: 0 };
    this.draw();
  }

  /** 1 = the whole tree, 4 = as near as it goes. */
  get near() {
    return this.zoom.by;
  }

  get zoomed() {
    return this.zoom.by > 1.01;
  }

  get growing() {
    return this.growStart > -Infinity;
  }

  /** Skips to the end of the summer that is playing. */
  finishGrowing() {
    this.growStart = -Infinity;
    this.u.uGrow.value = 1;
  }

  branchOf(id: number) {
    return this.picture && firstPiece(this.picture.tree, id);
  }

  private setAir(name: AirName, slowly: boolean) {
    if (name === this.air && this.airFrom.length) return;
    this.airFrom = this.airNow();
    this.air = name;
    this.airStart = slowly ? performance.now() : -Infinity;
  }

  private airNow(): number[] {
    const keys = Object.keys(AIR.winter) as (keyof typeof AIR.winter)[];
    return [...keys.flatMap((k) => this.u[k].value.toArray()), this.u.uGlow.value, this.u.uShade.value];
  }

  /** Moves everything that is on its way. Returns true while something still moves. */
  private step(now: number): boolean {
    let busy = false;
    const span = Math.min(60, now - this.last);
    if (this.growStart > -Infinity) {
      const t = (now - this.growStart) / GROW_MS;
      this.u.uGrow.value = Math.max(0, Math.min(1, t));
      if (t >= 1) this.growStart = -Infinity;
      else busy = true;
    }
    const t = Math.min(1, (now - this.airStart) / (this.air === "light" ? 450 : 900));
    if (this.airFrom.length) {
      const k = smooth(t);
      const keys = Object.keys(AIR.winter) as (keyof typeof AIR.winter)[];
      keys.forEach((key, i) => {
        const to = rgb(AIR[this.air][key]);
        this.u[key].value.set(...([0, 1, 2].map((c) => this.airFrom[i * 3 + c]! * (1 - k) + to[c]! * k) as Vec3));
      });
      const dark = this.air === "light" ? 1 : 0;
      this.u.uGlow.value = this.airFrom.at(-2)! * (1 - k) + dark * k;
      this.u.uShade.value = this.airFrom.at(-1)! * (1 - k) + (dark ? 0.5 : 1) * k;
      if (t < 1) busy = true;
    }
    for (const f of this.falling.values()) {
      const p = Math.min(1, (now - f.from) / FALL_MS);
      f.uniform.value.set(f.tip * smooth(p), (f.drop - 0.03) * p * p, 1);
      if (p < 1) busy = true;
    }
    const glide = (from: number, to: number, speed: number) => {
      if (Math.abs(to - from) < 0.002) return to;
      busy = true;
      return from + (to - from) * (1 - Math.exp(-span / speed));
    };
    this.u.uDim.value = glide(this.u.uDim.value, this.dimTo, 70);
    if (this.turnTo !== null) {
      this.lens.turn = glide(this.lens.turn, this.turnTo, 110);
      if (this.lens.turn === this.turnTo) this.turnTo = null;
    }
    if (this.free !== this.freeTo) {
      const to = this.freeTo;
      const near = (a: number, b: number) => (Math.abs(b - a) < 0.5 ? b : glide(a, b, 160));
      this.free = { left: near(this.free.left, to.left), top: near(this.free.top, to.top), width: near(this.free.width, to.width), height: near(this.free.height, to.height) };
      if ((["left", "top", "width", "height"] as const).every((k) => this.free[k] === to[k])) this.free = to;
    }
    this.size = { reach: glide(this.size.reach, this.sizeTo.reach, 380), height: glide(this.size.height, this.sizeTo.height, 380) };
    return busy;
  }

  /** Asks for one new frame. Nothing is drawn while nothing changes, which saves the phone's battery. */
  draw() {
    if (this.asked) return;
    this.asked = requestAnimationFrame((now) => this.frame(now));
  }

  /** Where the camera looks now: the whole tree in the free box, then the zoom on top. */
  private aim(): Lens {
    const home = fit(this.free, this.size);
    return { turn: this.lens.turn, focal: home.focal * this.zoom.by, cx: home.cx + this.zoom.x, cy: home.cy + this.zoom.y };
  }

  private frame(now: number) {
    this.asked = 0;
    const gap = now - this.last;
    const busy = this.step(now);
    this.last = now;
    if (this.wasBusy && gap < 4000) this.keepSmooth(gap);
    this.wasBusy = busy;
    this.lens = this.aim();
    const { focal, cx, cy } = this.lens;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.camera.projectionMatrix.makePerspective(-cx / focal, (w - cx) / focal, cy / focal, -(h - cy) / focal, 1, 60);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.u.uInverse.value.copy(this.camera.matrixWorld).multiply(this.camera.projectionMatrixInverse);
    this.u.uTurn.value = this.lens.turn;
    this.u.uPixel.value = focal;
    // Rough while moving if it must be, sharp again as soon as it stands still.
    const want = busy ? this.sharp : this.best;
    if (want !== this.using) this.renderer.setPixelRatio(this.using = want);
    this.renderer.clear();
    this.renderer.render(this.stage, this.camera);
    this.onFrame(this.lens, this.u.uGrow.value);
    if (busy) this.draw();
    else if (this.later.length) setTimeout(() => this.later.splice(0).forEach((f) => f()), 50);
  }

  /** On a slow phone, draw fewer dots instead of fewer frames. */
  private keepSmooth(gap: number) {
    this.frames.push(gap);
    if (this.frames.length > 240) this.frames.shift();
    this.slow = gap > 21 ? this.slow + 1 : Math.max(0, this.slow - 1);
    // One long gap is nothing: a new summer being worked out, or a glance at another tab.
    this.crawl = gap > 300 ? this.crawl + 1 : 0;
    if (this.crawl > 2) {
      // No graphics chip at work here. Stay rough for good, so taps still answer.
      this.best = this.sharp = 0.5;
    } else if (this.slow > 12 && this.sharp > 1) {
      this.sharp = Math.max(1, this.sharp - 0.5);
      this.slow = 0;
    }
  }
}
