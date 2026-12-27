import { expect, test } from "vitest";
import { MOST_CUTS, MOST_SPOTS, decode, decodeOne, encodeOne, isShort } from "../src/view/result-code.ts";

const ONE = { version: 1, score: 47, spots: 128, cut: 12, cuts: 3, tree: 5 };

test("a short code gives back what went in, at both ends too", () => {
  const ends = [ONE, { version: 1, score: 0, spots: 0, cut: 0, cuts: 0, tree: 0 }, { version: 31, score: 100, spots: MOST_SPOTS, cut: 100, cuts: MOST_CUTS, tree: 7 }];
  for (const r of ends) {
    const code = encodeOne(r);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(decodeOne(code)).toEqual(r);
    expect(isShort(code)).toBe(true);
  }
  expect(decodeOne(encodeOne({ ...ONE, spots: 2000, cuts: 99 }))).toEqual({ ...ONE, spots: MOST_SPOTS, cuts: MOST_CUTS });
});
test("typing it by hand works: small letters, spaces, O for 0", () => {
  const code = encodeOne(ONE);
  expect(decodeOne(` ${code.toLowerCase().replaceAll("0", "o").replaceAll("1", "l").replace("-", " ")} `)).toEqual(ONE);
});
test("any one wrong character is caught", () => {
  const code = encodeOne(ONE);
  for (let i = 0; i < code.length; i++) for (const c of "0123456789ABCDEFGHJKMNPQRSTVWXYZ") {
    if (code[i] !== "-" && code[i] !== c) expect(() => decodeOne(code.slice(0, i) + c + code.slice(i + 1))).toThrow();
  }
});
test("numbers that don't fit are refused, and a short code isn't a ten-tree code", () => {
  expect(() => encodeOne({ ...ONE, score: 101 })).toThrow();
  expect(() => encodeOne({ ...ONE, tree: 8 })).toThrow();
  expect(() => decode(encodeOne(ONE))).toThrow();
});
