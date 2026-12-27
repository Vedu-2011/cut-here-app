/**
 * Turns a result code from /test back into the ten scores. Run: npm run decode -- 1ABC-DEFG-...
 * Several codes at once are fine: put each one in quotes. A damaged code is refused, and the exit code is then 1.
 */
import { MOST_CUTS, decode } from "../src/view/result-code.ts";
import { TEN, VERSION } from "../src/view/ten-trees.ts";

const codes = process.argv.slice(2);
if (codes.length === 0) {
  console.error("Give me a code: npm run decode -- 1ABC-DEFG-...");
  process.exitCode = 1;
}
for (const code of codes) {
  try {
    const { version, trees } = decode(code);
    console.log(`\n${code}`);
    console.log(version === VERSION ? `version ${version}` : `version ${version}: OTHER TREES OR LIGHT than the version ${VERSION} in this copy. Don't mix these scores.`);
    trees.forEach((t, i) => console.log(`  tree ${String(i + 1).padStart(2)}  ${version === VERSION ? TEN[i]!.group.padEnd(6) : ""}  score ${String(t.score).padStart(3)}%  cuts ${t.cuts}${t.cuts === MOST_CUTS ? " or more" : ""}`));
    console.log(`  average score ${(trees.reduce((sum, t) => sum + t.score, 0) / trees.length).toFixed(1)}%`);
  } catch (e) {
    console.error(`\n${code}\n  REJECTED. ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
