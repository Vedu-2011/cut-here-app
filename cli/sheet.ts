/**
 * Draws 12 trees on one page, so a person can see if they look like fruit trees.
 *   node cli/sheet.ts [--years 8] [--seed 1] [--leaves] > sheet.svg
 */
import { parseArgs } from "node:util";
import { isYoungWood, SHAPES } from "../src/contract.ts";
import { grow } from "../src/engine/index.ts";

const { values } = parseArgs({ options: { years: { type: "string" }, seed: { type: "string" }, leaves: { type: "boolean" } } });
const years = Number(values.years ?? 8);
const first = Number(values.seed ?? 1);
const W = 420, H = 460, M = 64; // pixels, and pixels per meter
const out: string[] = [];
SHAPES.forEach((shape, row) => {
  for (let col = 0; col < 3; col++) {
    const tree = grow(first + col, shape, years);
    const at = new Map(tree.nodes.map((n) => [n.id, n.position]));
    // A leaning tree is shown from the side, wall on the right.
    const x = (p: readonly number[]) => (col * W + W / 2 + (shape === "leaning" ? p[2]! : p[0]!) * M).toFixed(1);
    const y = (p: readonly number[]) => (row * H + H - 30 - p[1]! * M).toFixed(1);
    if (tree.walls.length) out.push(`<rect x="${x([0, 0, 1.5])}" y="${y([0, 3])}" width="8" height="${3 * M}" fill="#b98"/>`);
    for (const n of tree.nodes) {
      if (n.parent === null) continue;
      const a = at.get(n.parent)!;
      if (values.leaves && isYoungWood(tree, n)) out.push(`<circle cx="${x(n.position)}" cy="${y(n.position)}" r="5" fill="#4a8f3c" opacity=".35"/>`);
      const color = !n.alive ? "#d33" : n.yearMade === tree.year ? "#7a5" : "#5b4030";
      out.push(`<line x1="${x(a)}" y1="${y(a)}" x2="${x(n.position)}" y2="${y(n.position)}" stroke="${color}" stroke-width="${Math.max(0.8, n.radius * 2 * M).toFixed(2)}" stroke-linecap="round"/>`);
    }
    out.push(`<text x="${col * W + 10}" y="${row * H + 20}" font-family="sans-serif" font-size="14">${shape} · seed ${first + col} · year ${years} · ${tree.nodes.length} pieces</text>`);
  }
});
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * 3}" height="${H * 4}"><rect width="100%" height="100%" fill="#f7f3ea"/>${out.join("")}</svg>`);
