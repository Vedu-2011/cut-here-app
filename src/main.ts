import { openPage } from "./view/page.ts";
import { TreeScene } from "./view/scene.ts";

function openScene(): TreeScene | null {
  try {
    return new TreeScene(document.getElementById("tree") as HTMLCanvasElement);
  } catch {
    return null;
  }
}

const scene = openScene();
openPage(scene);
if (!scene) {
  document.getElementById("say")!.textContent = "Your browser can't draw the tree (WebGL is off). You can still pick a branch from the branch list.";
}
