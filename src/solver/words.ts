import type { PlannedCut } from "./index.ts";

/** Plain sentences for one cut. Every number comes from the summers the engine grew with this cut and without it. */

const spots = (many: number, more = "") => `${many} ${more}${many === 1 ? "spot" : "spots"}`;

export function reasonFor(c: Omit<PlannedCut, "reason">): string {
  if (c.dead || !c.effect) return "This branch is dead. It can't grow leaves or fruit, and it still makes shade.";
  const opened = Math.round(c.effect.opened), own = Math.round(c.effect.own), dark = Math.round(c.effect.ownDark), fewer = -Math.round(c.effect.lit);
  const points = Math.round(1000 * c.effect.share) / 10;
  const inShade = own > 0 && dark >= own / 2 && `${c.kind === "thin" ? "This branch" : "The part you cut off"} sits in the shade: ${dark} of its own ${spots(own)} would be too dark.`;
  const said: string[] = [];
  if (points > 0) {
    if (opened > 0) said.push(`It lets light in: ${spots(opened, "more ")} on the branches you keep ${opened === 1 ? "gets" : "get"} enough sun next summer.`);
    if (inShade) said.push(inShade);
    if (!said.length) said.push(`The share of young wood in good light goes up by ${points.toFixed(1)} points.`);
    if (fewer > 0) said.push(`Over the whole tree it still leaves ${fewer} fewer lit ${fewer === 1 ? "spot" : "spots"}.`);
  } else {
    said.push(points < 0
      ? `This cut costs a little light: the share of young wood in good light goes down by ${(-points).toFixed(1)} points.`
      : "This cut brings no extra light by itself.");
    said.push("It is here to reach the amount of wood the plan has to take off.");
    if (inShade) said.push(inShade);
  }
  const why = [c.crossing && "rubs against another branch", c.inward && "grows back toward the middle", c.upright && "shoots nearly straight up"].filter(Boolean);
  if (why.length) said.push(`The branch also ${why.join(" and ")}.`);
  return said.join(" ");
}
