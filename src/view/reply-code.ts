import { APP_VERSION } from "../feedback/answer.ts";
import type { Moment } from "./game.ts";
import { isMine } from "./my-tree.ts";
import { encodeOne } from "./result-code.ts";
import { GOOD_ONES } from "./seeds.ts";

const whole = (x: number) => Math.round(x * 100);

/** The short code of one summer: this winter's cuts and what came of them. */
export function replyCode({ tree, score }: Moment): string {
  const at = (GOOD_ONES as readonly number[]).indexOf(tree.seed);
  return encodeOne({
    version: APP_VERSION, score: whole(score.lit), spots: score.spots, cut: whole(score.cut),
    cuts: tree.pastCuts.filter((c) => c.year === tree.year - 1).length,
    tree: isMine(tree) ? 5 : at < 0 ? 6 : at,
  });
}
