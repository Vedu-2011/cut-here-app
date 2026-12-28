/**
 * The code a tester sends back. For each of ten trees it holds both numbers, the wood cut off and how many cuts, then
 * a version and a check character. Nothing else.
 *
 * 54 characters: 1 version, 5 for each tree, 2 for the trees whose good answer was opened, 1 check. A code from before
 * there was a good answer has 52, without those 2. Codes of version 1 had 28 characters and only one number a tree.
 * The check character is a sum in a field of 32 numbers. Changing any one character always breaks it. So does swapping
 * any two that differ, unless they sit exactly 31 apart.
 */

/** 0 to 9 and the letters, without I, L, O and U: those get mistaken for 1, 1, 0 and V. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TREES = 10;
const EACH = 5;
const BEFORE = 1 + TREES * EACH + 1;
/** Ten yes-or-no answers fit in two characters. The first tree is the lowest bit. */
const OPENED = 2;
const LENGTH = BEFORE + OPENED;
const OLD_LENGTH = 28;
/** The last value of these two stands for "this many or more". */
export const MOST_SPOTS = 799;
export const MOST_CUTS = 14;

export interface Played {
  /** Share of young wood in good light next summer, in whole percent. */
  score: number;
  /** How many spots get good light next summer. */
  spots: number;
  /** Live wood cut off, in whole percent of the tree. */
  cut: number;
  cuts: number;
}
export interface Result {
  version: number;
  trees: Played[];
  /** For each tree: was "Show me a good answer" opened, after its own summer? Missing in a code from before that button. */
  opened?: boolean[];
}

/** What a tree's five characters hold, and how many values each can have. All of them together fit in 32 to the power of 5. */
const PARTS = [["score", 101], ["spots", MOST_SPOTS + 1], ["cut", 26], ["cuts", MOST_CUTS + 1]] as const;

/** Times two in the field of 32 numbers. */
const double = (x: number) => (x & 16 ? (x << 1) ^ 0b100101 : x << 1);
const checkOf = (digits: readonly number[]) => double(digits.reduce((sum, d) => double(sum) ^ d, 0));

export function encode({ version, trees, opened }: Result): string {
  if (!Number.isInteger(version) || version < 2 || version > 31) throw new Error("the version must be 2 to 31");
  if (trees.length !== TREES) throw new Error(`a code holds ${TREES} trees`);
  const digits = [version];
  for (const tree of trees) {
    let all = 0;
    for (const [part, values] of PARTS) {
      const n = part === "spots" || part === "cuts" ? Math.min(tree[part], values - 1) : tree[part];
      if (!Number.isInteger(n) || n < 0 || n >= values) throw new Error(`${tree[part]} doesn't fit in "${part}"`);
      all = all * values + n;
    }
    for (let k = EACH - 1; k >= 0; k--) digits.push(Math.floor(all / 32 ** k) % 32);
  }
  if (opened) {
    if (opened.length !== TREES) throw new Error(`a code holds ${TREES} trees`);
    const bits = opened.reduce((sum, yes, i) => sum + (yes ? 2 ** i : 0), 0);
    digits.push(bits >> 5, bits & 31);
  }
  digits.push(checkOf(digits));
  return dashed(digits);
}

const dashed = (digits: readonly number[]) => digits.map((d) => LETTERS[d]).join("").match(/.{1,4}/g)!.join("-");

/** One result on the first page: both numbers, the wood cut off, how many cuts, and which tree it was. */
export interface OneResult extends Played {
  version: number;
  /** 0 to 4: the five trees of "New tree". 5: "Make it like my tree". 6: any other tree. */
  tree: number;
}
const SHORT = 8;
const ONE = [["score", 101], ["spots", MOST_SPOTS + 1], ["cut", 101], ["cuts", MOST_CUTS + 1], ["tree", 8]] as const;

/** 8 characters: 1 version, 6 for the numbers, 1 check. */
export function encodeOne(r: OneResult): string {
  if (!Number.isInteger(r.version) || r.version < 1 || r.version > 31) throw new Error("the version must be 1 to 31");
  let all = 0;
  for (const [part, values] of ONE) {
    const n = part === "spots" || part === "cuts" ? Math.min(r[part], values - 1) : r[part];
    if (!Number.isInteger(n) || n < 0 || n >= values) throw new Error(`${r[part]} doesn't fit in "${part}"`);
    all = all * values + n;
  }
  const digits = [r.version];
  for (let k = SHORT - 3; k >= 0; k--) digits.push(Math.floor(all / 32 ** k) % 32);
  digits.push(checkOf(digits));
  return dashed(digits);
}

const tidy = (text: string) => text.toUpperCase().replace(/[\s\-\u2010-\u2015]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
export const isShort = (text: string) => tidy(text).length === SHORT;

/** Throws, in plain words, when the code is damaged. */
export function decodeOne(text: string): OneResult {
  const clean = tidy(text);
  if (clean.length !== SHORT) throw new Error(`This code has ${clean.length} characters. It should have ${SHORT}, not counting the dash.`);
  const digits = [...clean].map((c) => LETTERS.indexOf(c));
  const odd = digits.indexOf(-1);
  if (odd >= 0) throw new Error(`"${clean[odd]}" is never used in a code.`);
  if (checkOf(digits.slice(0, -1)) !== digits.at(-1)) throw new Error("This code is damaged: its check character doesn't match.");
  let all = digits.slice(1, -1).reduce((sum, d) => sum * 32 + d, 0);
  const r = { version: digits[0]!, score: 0, spots: 0, cut: 0, cuts: 0, tree: 0 };
  for (const [part, values] of [...ONE].reverse()) {
    r[part] = all % values;
    all = Math.floor(all / values);
  }
  if (all > 0 || r.version < 1) throw new Error("This code is damaged: it holds numbers that can't be.");
  return r;
}

/** Throws, in plain words, when the code is damaged or from version 1. Spaces, dashes and small letters are fine. */
export function decode(text: string): Result {
  const clean = tidy(text);
  const old = clean.length === OLD_LENGTH && clean[0] === "1";
  if (clean.length !== LENGTH && clean.length !== BEFORE && !old) throw new Error(`This code has ${clean.length} characters. It should have ${LENGTH}, or ${BEFORE} from before the good answer, not counting dashes.`);
  const digits = [...clean].map((c) => LETTERS.indexOf(c));
  const odd = digits.indexOf(-1);
  if (odd >= 0) throw new Error(`"${clean[odd]}" is never used in a code.`);
  if (checkOf(digits.slice(0, -1)) !== digits.at(-1)) throw new Error("This code is damaged: its check character doesn't match.");
  if (old) throw new Error("This is an OLD code, version 1. It comes from other trees and an older model, so its scores can't be used.");
  const trees = Array.from({ length: TREES }, (_, i) => {
    let all = digits.slice(1 + i * EACH, 1 + (i + 1) * EACH).reduce((sum, d) => sum * 32 + d, 0);
    const tree = { score: 0, spots: 0, cut: 0, cuts: 0 };
    for (const [part, values] of [...PARTS].reverse()) {
      tree[part] = all % values;
      all = Math.floor(all / values);
    }
    if (all > 0) throw new Error("This code is damaged: it holds numbers that can't be.");
    return tree;
  });
  if (digits[0]! < 2) throw new Error("This code is damaged: no version has this number and this length.");
  if (clean.length === BEFORE) return { version: digits[0]!, trees };
  const bits = digits[1 + TREES * EACH]! * 32 + digits[2 + TREES * EACH]!;
  return { version: digits[0]!, trees, opened: trees.map((_, i) => (bits & (2 ** i)) !== 0) };
}
