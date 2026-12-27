/**
 * Turns a result code from /test back into the numbers of the ten trees. Run: npm run decode -- 2ABC-DEFG-...
 * Several codes at once are fine: put each one in quotes. A damaged code, or one from version 1, is refused, and the exit code is then 1.
 */
import { MOST_CUTS, MOST_SPOTS, decode } from "../src/view/result-code.ts";
import { TEN, VERSION } from "../src/view/ten-trees.ts";

const codes = process.argv.slice(2);
if (codes.length === 0) {
  console.error("Give me a code: npm run decode -- 2ABC-DEFG-...");
  process.exitCode = 1;
}
for (const code of codes) {
  try {
    const { version, trees } = decode(code);
    console.log(`\n${code}`);
    console.log(version === VERSION ? `version ${version}` : `version ${version}: OTHER TREES OR LIGHT than the version ${VERSION} in this copy. Don't mix these scores.`);
    const orMore = (n: number, most: number) => `${n}${n === most ? " or more" : ""}`;
    trees.forEach((t, i) => console.log(`  tree ${String(i + 1).padStart(2)}  ${version === VERSION ? TEN[i]!.group.padEnd(6) : ""}  good light ${String(t.score).padStart(3)}%  lit spots ${orMore(t.spots, MOST_SPOTS)}  cut off ${t.cut}%  cuts ${orMore(t.cuts, MOST_CUTS)}`));
    const mean = (part: "score" | "spots" | "cut") => trees.reduce((sum, t) => sum + t[part], 0) / trees.length;
    console.log(`  average  good light ${mean("score").toFixed(1)}%  lit spots ${mean("spots").toFixed(0)}  cut off ${mean("cut").toFixed(1)}%`);
  } catch (e) {
    console.error(`\n${code}\n  REJECTED. ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
