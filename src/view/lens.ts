import type { Tree, Vec3 } from "../contract.ts";
import { mapOf } from "./branches.ts";

/**
 * The camera, as plain math. It stands EYE meters high and BACK meters away and always looks straight ahead.
 * To fit the tree into the free part of the screen it moves the picture (cx, cy) and changes the zoom, never the angle.
 */
export const EYE = 1.35;
export const BACK = 9;

export interface Lens {
  /** Pixels per meter at one meter from the eye. */
  focal: number;
  /** Where "straight ahead" lands on the screen, in pixels. */
  cx: number;
  cy: number;
  /** How far the tree has been turned, in radians. */
  turn: number;
}

export interface Box { left: number; top: number; width: number; height: number }
export interface Size { reach: number; height: number }

export function sizeOf(trees: readonly Tree[]): Size {
  let reach = 0.6;
  let height = 1.2;
  for (const t of trees) {
    for (const n of t.nodes) {
      reach = Math.max(reach, Math.hypot(n.position[0], n.position[2]));
      height = Math.max(height, n.position[1]);
    }
  }
  return { reach, height };
}

/** Puts a tree of this size into the free box, foot near the bottom, middle in the middle. */
export function fit(box: Box, size: Size): Omit<Lens, "turn"> {
  // On a tiny or sideways screen there may be no room left. A small tree is better than one that is upside down.
  const free = { ...box, width: Math.max(80, box.width), height: Math.max(80, box.height) };
  const foot = Math.min(34, free.height * 0.09);
  const tall = (free.height - foot - 6) / (size.height + 0.12);
  const wide = free.width / (size.reach * 1.9 + 0.1);
  const focal = Math.min(tall, wide) * BACK;
  const spare = Math.max(0, free.height - foot - 6 - (focal / BACK) * (size.height + 0.12));
  return { focal, cx: free.left + free.width / 2, cy: free.top + free.height - foot - spare * 0.35 - (focal * EYE) / BACK };
}

export interface Spot { x: number; y: number; /** Bigger = further from the eye. */ far: number }

export function onScreen(lens: Lens, p: Vec3): Spot {
  const c = Math.cos(lens.turn);
  const s = Math.sin(lens.turn);
  const x = p[0] * c + p[2] * s;
  const far = BACK - (p[2] * c - p[0] * s);
  return { x: lens.cx + (lens.focal * x) / far, y: lens.cy - (lens.focal * (p[1] - EYE)) / far, far };
}

/** How far a finger can miss a branch and still get it, in pixels. */
export const REACH = 28;

/**
 * The piece nearest to a tap, or null when the tap is nowhere near the tree.
 * Thick wood wins a close call, and so does wood in front, because that is what the person sees.
 */
export function pick(tree: Tree, lens: Lens, x: number, y: number, reach = REACH): number | null {
  const { byId } = mapOf(tree);
  const spots = new Map<number, Spot>();
  for (const n of tree.nodes) spots.set(n.id, onScreen(lens, n.position));
  let best: number | null = null;
  let least = Infinity;
  for (const n of tree.nodes) {
    if (n.parent === null) continue;
    const a = spots.get(n.parent)!;
    const b = spots.get(n.id)!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const half = (n.radius * lens.focal) / b.far;
    const miss = Math.max(0, Math.hypot(a.x + dx * t - x, a.y + dy * t - y) - half);
    if (miss > reach) continue;
    const parentRadius = byId.get(n.parent)!.radius;
    const score = miss - Math.min(5, 400 * Math.min(n.radius, parentRadius)) + (b.far - BACK) * 1.2;
    if (score < least) {
      least = score;
      best = n.id;
    }
  }
  return best;
}
