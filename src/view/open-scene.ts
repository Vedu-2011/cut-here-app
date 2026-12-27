import { TreeScene } from "./scene.ts";

/** The picture of the tree, or null in a browser that can't draw it. */
export function openScene(): TreeScene | null {
  try {
    return new TreeScene(document.getElementById("tree") as HTMLCanvasElement);
  } catch {
    return null;
  }
}
