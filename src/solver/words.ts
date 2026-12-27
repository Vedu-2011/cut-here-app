import type { PlannedCut } from "./index.ts";

/** Plain sentences for one cut. Every number comes from the summers the engine grew with this cut and without it. */

const spots = (many: number, more = "") => `${many} ${more}${many === 1 ? "spot" : "spots"}`;

export function reasonFor(c: Omit<PlannedCut, "reason">): string {
  if (c.dead || !c.effect) return "This branch is dead. It can't grow leaves or fruit, and it still makes shade.";
  const opened = Math.round(c.effect.opened), own = Math.round(c.effect.own), dark = Math.round(c.effect.ownDark);
  const said: string[] = [];
  if (opened > 0) said.push(`It lets light in: ${spots(opened, "more ")} on the branches you keep ${opened === 1 ? "gets" : "get"} enough sun next summer.`);
  if (own > 0 && dark >= own / 2) said.push(`${c.kind === "thin" ? "This branch" : "The part you cut off"} sits in the shade: ${dark} of its own ${spots(own)} would be too dark.`);
  if (!said.length) {
    said.push(c.effect.share > 0.0005
      ? `A small help: the share of young wood in good light goes up by ${(100 * c.effect.share).toFixed(1)} points.`
      : "This cut brings no extra light by itself. It is here because the plan has to take off that much wood.");
  }
  const why = [c.crossing && "rubs against another branch", c.inward && "grows back toward the middle", c.upright && "shoots nearly straight up"].filter(Boolean);
  if (why.length) said.push(`The branch also ${why.join(" and ")}.`);
  return said.join(" ");
}
