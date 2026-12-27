import { openPage } from "./view/page.ts";
import { TreeScene } from "./view/scene.ts";

function openScene(): TreeScene | null {
  try {
    return new TreeScene(document.getElementById("tree") as HTMLCanvasElement);
  } catch {
    return null;
  }
}

openPage(openScene());
