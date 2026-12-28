/**
 * Turns a result code from /test back into the numbers of the ten trees. Run: npm run decode -- 2ABC-DEFG-...
 * A short code of 8 characters, from the end of the first page, gives the numbers of that one tree.
 * Several codes at once are fine: put each one in quotes. A damaged code, or one from version 1, is refused, and the exit code is then 1.
 */
import { APP_VERSION } from "../src/feedback/answer.ts";
import { MOST_CUTS, MOST_SPOTS, decode, decodeOne, isShort } from "../src/view/result-code.ts";
import { GOOD_ONES } from "../src/view/seeds.ts";
import { TEN, VERSION } from "../src/view/ten-trees.ts";

const orMore = (n: number, most: number) => `${n}${n === most ? " or more" : ""}`;

/** A code comes from somebody else: signs that could steer the terminal are left out when it is printed. */
const plain = (text: string) => text.replace(/\p{C}/gu, "");

const codes = process.argv.slice(2);
if (codes.length === 0) {
  console.error("Give me a code: npm run decode -- 2ABC-DEFG-...");
  process.exitCode = 1;
}
for (const code of codes) {
  try {
    if (isShort(code)) {
      const r = decodeOne(code);
      const tree = r.version !== APP_VERSION && r.tree < 5 ? `tree ${r.tree + 1} of that version` : r.tree < 5 ? `tree ${GOOD_ONES[r.tree]}` : r.tree === 5 ? "a tree like theirs" : "another tree";
      console.log(`\n${plain(code)}\nfirst page, app version ${r.version}, ${tree}\n  good light ${r.score}%  lit spots ${orMore(r.spots, MOST_SPOTS)}  cut off ${r.cut}%  cuts ${orMore(r.cuts, MOST_CUTS)}`);
      continue;
    }
    const { version, trees, opened } = decode(code);
    console.log(`\n${plain(code)}`);
    console.log(version === VERSION ? `version ${version}` : `version ${version}: OTHER TREES OR LIGHT than the version ${VERSION} in this copy. Don't mix these scores.`);
    trees.forEach((t, i) => console.log(`  tree ${String(i + 1).padStart(2)}  ${version === VERSION ? TEN[i]!.group.padEnd(6) : ""}  good light ${String(t.score).padStart(3)}%  lit spots ${orMore(t.spots, MOST_SPOTS)}  cut off ${t.cut}%  cuts ${orMore(t.cuts, MOST_CUTS)}${opened?.[i] ? "  opened the good answer" : ""}`));
    const mean = (part: "score" | "spots" | "cut") => trees.reduce((sum, t) => sum + t[part], 0) / trees.length;
    console.log(`  average  good light ${mean("score").toFixed(1)}%  lit spots ${mean("spots").toFixed(0)}  cut off ${mean("cut").toFixed(1)}%`);
    console.log(opened ? `  opened the good answer on ${opened.filter(Boolean).length} of ${trees.length} trees, each time after their own summer` : "  from before the page had a good answer");
  } catch (e) {
    console.error(`\n${plain(code)}\n  REJECTED. ${plain((e as Error).message)}`);
    process.exitCode = 1;
  }
}
