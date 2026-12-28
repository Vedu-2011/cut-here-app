import type { Tree } from "../contract.ts";
import { mapOf } from "./branches.ts";
import { fit, onScreen, sizeOf } from "./lens.ts";
import type { Box, Lens } from "./lens.ts";

/** The whole tree, very small, for somebody who is zoomed in: which part is on the screen, and which branch is picked. */
export function drawMap(canvas: HTMLCanvasElement, tree: Tree, picked: ReadonlySet<number> | null, lens: Lens, seen: Box) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const sharp = Math.min(3, devicePixelRatio || 1);
  if (canvas.width !== width * sharp) canvas.width = width * sharp;
  if (canvas.height !== height * sharp) canvas.height = height * sharp;
  const draw = canvas.getContext("2d")!;
  draw.setTransform(sharp, 0, 0, sharp, 0, 0);
  draw.clearRect(0, 0, width, height);

  // The same eye as the big picture, so the two always match.
  const small: Lens = { ...fit({ left: 2, top: 1, width: width - 4, height: height + 4 }, sizeOf([tree])), turn: lens.turn };
  const { byId } = mapOf(tree);
  const spots = new Map(tree.nodes.map((n) => [n.id, onScreen(small, n.position)]));
  const lines = (which: (id: number) => boolean, color: string, least: number) => {
    draw.strokeStyle = color;
    draw.lineCap = "round";
    for (const n of tree.nodes) {
      if (n.parent === null || !which(n.id)) continue;
      const a = spots.get(n.parent)!, b = spots.get(n.id)!;
      draw.lineWidth = Math.max(least, (2 * byId.get(n.id)!.radius * small.focal) / b.far);
      draw.beginPath();
      draw.moveTo(a.x, a.y);
      draw.lineTo(b.x, b.y);
      draw.stroke();
    }
  };
  lines((id) => !picked?.has(id), "#1e1524", 0.6);
  if (picked) lines((id) => picked.has(id), "#c91f35", 2.2);

  // What the screen shows right now.
  const across = (x: number) => ((x - lens.cx) / lens.focal) * small.focal + small.cx;
  const down = (y: number) => ((y - lens.cy) / lens.focal) * small.focal + small.cy;
  const left = Math.max(1.5, across(seen.left)), top = Math.max(1.5, down(seen.top));
  const right = Math.min(width - 1.5, across(seen.left + seen.width)), bottom = Math.min(height - 1.5, down(seen.top + seen.height));
  draw.lineWidth = 3;
  draw.strokeStyle = "#f2620f";
  draw.strokeRect(left, top, right - left, bottom - top);
}
