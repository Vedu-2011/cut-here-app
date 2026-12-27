import type { Look } from "./look.ts";
import type { Choice } from "./branches.ts";

/** Share of full sun a spot needs, same as the harness. */
const NEEDS = 0.3;

/** Near that line a spot counts for part, going from 0 to 1 over `blur` of full sun. It keeps one lucky ray from deciding. */
const worth = (sun: number, blur: number): number => {
  const w = (sun - NEEDS) / blur + 0.5;
  return w <= 0 ? 0 : w >= 1 ? 1 : w;
};

/** One grown tree, boiled down to what the choices can change about its light. */
export interface Shade {
  rays: number;
  /** For each spot, the closest choice that would take it off, or -1. */
  on: Int32Array;
  /** Light of each ray with every choice off that stands in its way. 0: something solid that stays is in the way. */
  open: Float64Array;
  /** What stands in the way of each ray: a choice, and the share of light it lets through. 0 is solid. */
  start: Int32Array;
  by: Int32Array;
  lets: Float64Array;
}

/** `cover` comes from coverOf: for each piece, the closest choice that takes it off. */
export function shadeOf(l: Look, cover: Int32Array): Shade {
  const { spots, rays, start: from, owner, through } = l;
  const start = new Int32Array(spots.length * rays + 1);
  const by = new Int32Array(from[from.length - 1]!), lets = new Float64Array(by.length);
  const open = new Float64Array(spots.length * rays);
  let n = 0;
  for (let i = 0; i < open.length; i++) {
    let light = 1;
    const first = n;
    for (let k = from[i]!; k < from[i + 1]!; k++) {
      const c = cover[owner[k]!]!, t = through[k]!;
      if (c < 0) {
        light *= t;
        if (t === 0) break;
        continue;
      }
      let j = first;
      while (j < n && by[j] !== c) j++;
      if (j < n) lets[j]! *= t;
      else {
        by[n] = c;
        lets[n++] = t;
      }
    }
    if (light === 0) n = first;
    open[i] = light;
    start[i + 1] = n;
  }
  return { rays, on: Int32Array.from(spots, (p) => cover[p]!), open, start, by: by.slice(0, n), lets: lets.slice(0, n) };
}

export interface Guess {
  /** Lit spots and all spots as things are now. */
  lit: number;
  spots: number;
  /** The same for each choice, if that one were taken off as well. */
  litWith: Float64Array;
  spotsWith: Float64Array;
}

/** Choices that are off, with those that went along inside another one. Choices come parents first, so one pass finds them. */
function offWith(choices: readonly Choice[], picked: readonly number[]): Uint8Array {
  const off = new Uint8Array(choices.length);
  for (const c of picked) off[c] = 1;
  for (let c = 0; c < off.length; c++) if (choices[c]!.inside >= 0 && off[choices[c]!.inside]) off[c] = 1;
  return off;
}

/** Lit spots, and all spots, with nothing more taken off. */
export function lightNow({ rays, on, open, start, lets }: Shade, blur: number): { lit: number; spots: number } {
  let lit = 0;
  for (let s = 0; s < on.length; s++) {
    let sum = 0;
    for (let i = s * rays, end = i + rays; i < end; i++) {
      let left = open[i]!;
      for (let k = start[i]!; k < start[i + 1]!; k++) left *= lets[k]!;
      sum += left;
    }
    lit += worth(sum / rays, blur);
  }
  return { lit, spots: on.length };
}

/** What each choice would do to the light on one grown tree, all of them at once. `picked` are choices already off. */
export function guess(shade: Shade, choices: readonly Choice[], picked: readonly number[], blur: number): Guess {
  const { rays, on, open, start, by, lets } = shade;
  const many = choices.length;
  const off = offWith(choices, picked);
  const inside = Int32Array.from(choices, (c) => c.inside);
  const deep = new Int32Array(many); // how many choices lie over this one
  for (let c = 0; c < many; c++) deep[c] = inside[c]! < 0 ? 0 : deep[inside[c]!]! + 1;
  const change = new Float64Array(many); // sun this choice would bring to the spot at hand
  const met = new Int32Array(many), touched = new Uint8Array(many);
  /** What a choice and everything it takes off let through together. 0 = not in the way of this ray. */
  const all = new Float64Array(many);
  const line = new Int32Array(many), parts = new Int32Array(many + 1);
  const litWith = new Float64Array(many), spotsWith = new Float64Array(many);
  let lit = 0, count = 0;
  for (let s = 0; s < on.length; s++) {
    const me = on[s]!;
    if (me >= 0 && off[me]) continue;
    let sum = 0, meets = 0;
    for (let i = s * rays, end = i + rays; i < end; i++) {
      const a = start[i]!, b = start[i + 1]!;
      let left = open[i]!;
      // `over` is the closest choice that takes off everything solid in the way. -2: nothing solid. -1: there is no such choice.
      let over = -2;
      for (let k = a; k < b; k++) {
        let c = by[k]!;
        if (off[c]) continue;
        const t = lets[k]!;
        if (t > 0) {
          left *= t;
          continue;
        }
        if (over === -2) over = c;
        else {
          while (c !== over) {
            if (c < 0 || over < 0) {
              over = -1;
              break;
            }
            if (deep[c]! >= deep[over]!) c = inside[c]!;
            else over = inside[over]!;
          }
        }
        if (over === -1) break;
      }
      if (over === -1) continue;
      const solid = over >= 0;
      const now = solid ? 0 : left;
      sum += now;
      // `line` holds the choices that change this ray, in parts. Each part runs from a choice toward the trunk and ends at a
      // choice of an earlier part, so going through the parts backward passes everything on in one go.
      let hits = 0, runs = 0;
      parts[0] = 0;
      for (let c = over; c >= 0; c = inside[c]!) {
        all[c] = 1;
        line[hits++] = c;
      }
      if (solid) parts[++runs] = hits;
      for (let k = a; k < b; k++) {
        let c = by[k]!;
        const t = lets[k]!;
        if (t === 0 || off[c]) continue;
        if (solid) {
          while (c >= 0 && all[c] === 0) c = inside[c]!;
          if (c >= 0) all[c]! *= t;
          continue;
        }
        if (all[c] !== 0) {
          all[c]! *= t;
          continue;
        }
        const first = c;
        for (; c >= 0 && all[c] === 0; c = inside[c]!) {
          all[c] = 1;
          line[hits++] = c;
        }
        all[first] = t;
        parts[++runs] = hits;
      }
      for (let r = runs - 1; r >= 0; r--) {
        for (let h = parts[r]!; h < parts[r + 1]!; h++) {
          const c = line[h]!, up = inside[c]!;
          if (up >= 0) all[up]! *= all[c]!;
          if (!touched[c]) {
            touched[c] = 1;
            change[c] = 0;
            met[meets++] = c;
          }
          change[c]! += left / all[c]! - now;
        }
      }
      for (let h = 0; h < hits; h++) all[line[h]!] = 0;
    }
    const w = worth(sum / rays, blur);
    lit += w;
    count++;
    // Choices that take this spot off gain nothing from it.
    for (let c = me; c >= 0; c = inside[c]!) {
      litWith[c]! -= w;
      spotsWith[c]! -= 1;
      if (touched[c]) touched[c] = 2;
    }
    for (let m = 0; m < meets; m++) {
      const c = met[m]!;
      if (touched[c] === 1) litWith[c]! += worth((sum + change[c]!) / rays, blur) - w;
      touched[c] = 0;
    }
  }
  for (let c = 0; c < many; c++) {
    litWith[c]! += lit;
    spotsWith[c]! += count;
  }
  return { lit, spots: count, litWith, spotsWith };
}
