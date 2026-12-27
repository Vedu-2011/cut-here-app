/**
 * Puts the feedback function where Netlify looks for functions, but only when FEEDBACK=on. Otherwise there is no function at all.
 * `npm run build` runs this last. dist-functions/ holds nothing else and is made new each time.
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";

const to = new URL("../dist-functions/", import.meta.url);
rmSync(to, { recursive: true, force: true });
mkdirSync(to);
const on = process.env.FEEDBACK === "on";
// The copy sits as deep as the real one, so what it imports from ../src still fits.
if (on) cpSync(new URL("../functions/feedback.ts", import.meta.url), new URL("feedback.ts", to));
console.log(on ? "Feedback is ON: /api/feedback goes out with this build." : "Feedback is off: this build has no server route.");
