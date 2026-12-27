/**
 * The code a tester sends back. It holds ten scores, ten cut counts, a version and a check character. Nothing else.
 *
 * 28 characters: 1 version, 26 for the numbers (13 bits a tree: 7 for the score, 6 for the cuts), 1 check.
 * The check character is a sum in a field of 32 numbers. Changing any one character, or swapping any two that
 * differ, always breaks it.
 */

/** 0 to 9 and the letters, without I, L, O and U: those get mistaken for 1, 1, 0 and V. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TREES = 10;
const LENGTH = 28;
/** 63 stands for "63 or more". */
export const MOST_CUTS = 63;

export interface Played {
  /** Good light next summer, in whole percent. */
  score: number;
  cuts: number;
}
export interface Result { version: number; trees: Played[] }

/** Times two in the field of 32 numbers. */
const double = (x: number) => (x & 16 ? (x << 1) ^ 0b100101 : x << 1);
const checkOf = (digits: readonly number[]) => double(digits.reduce((sum, d) => double(sum) ^ d, 0));

export function encode({ version, trees }: Result): string {
  if (!Number.isInteger(version) || version < 1 || version > 31) throw new Error("the version must be 1 to 31");
  if (trees.length !== TREES) throw new Error(`a code holds ${TREES} trees`);
  let bits = "";
  for (const { score, cuts } of trees) {
    if (!Number.isInteger(score) || score < 0 || score > 100) throw new Error(`${score} is not a score from 0 to 100`);
    if (!Number.isInteger(cuts) || cuts < 0) throw new Error(`${cuts} is not a number of cuts`);
    bits += score.toString(2).padStart(7, "0") + Math.min(cuts, MOST_CUTS).toString(2).padStart(6, "0");
  }
  const digits = [version, ...bits.match(/.{5}/g)!.map((b) => parseInt(b, 2))];
  digits.push(checkOf(digits));
  return digits.map((d) => LETTERS[d]).join("").match(/.{4}/g)!.join("-");
}

/** Throws, in plain words, when the code is damaged. Spaces, dashes and small letters are fine. */
export function decode(text: string): Result {
  const clean = text.toUpperCase().replace(/[\s\-\u2010-\u2015]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (clean.length !== LENGTH) throw new Error(`This code has ${clean.length} characters. It should have ${LENGTH}, not counting dashes.`);
  const digits = [...clean].map((c) => LETTERS.indexOf(c));
  const odd = digits.indexOf(-1);
  if (odd >= 0) throw new Error(`"${clean[odd]}" is never used in a code.`);
  if (checkOf(digits.slice(0, -1)) !== digits.at(-1)) throw new Error("This code is damaged: its check character doesn't match.");
  const bits = digits.slice(1, -1).map((d) => d.toString(2).padStart(5, "0")).join("");
  const trees = bits.match(/.{13}/g)!.map((b) => ({ score: parseInt(b.slice(0, 7), 2), cuts: parseInt(b.slice(7), 2) }));
  if (digits[0] === 0 || trees.some((t) => t.score > 100)) throw new Error("This code is damaged: it holds a score over 100, or no version.");
  return { version: digits[0]!, trees };
}
