/**
 * Keeps a touch from throwing somebody out of /test: the back gesture asks first, two fingers never zoom the page
 * itself, and a long press opens no menu. Nothing here counts or sends anything.
 */

const dialog = (id: string) => document.getElementById(id) as HTMLDialogElement;

/** Safari's own pinch events. Other browsers don't have them. */
const NO_PAGE_ZOOM = ["gesturestart", "gesturechange"];

/**
 * `closeTop` closes whatever lies over the tree, or lets go of a picked branch. It says false when there is nothing to
 * close: then the back gesture really means "leave", and the page asks.
 */
export function stay(closeTop: () => boolean, words: () => string) {
  const here = () => (history.state as { here?: boolean } | null)?.here === true;
  /** One step in the browser's history that belongs to the tree, for the back gesture to use up. */
  const arm = () => { if (!here()) history.pushState({ here: true }, ""); };
  // Browsers skip a step that was made before the first touch, so make it with a touch.
  for (const type of ["pointerup", "click", "keydown"]) addEventListener(type, arm, { capture: true, passive: true });

  const leave = dialog("leave");
  addEventListener("popstate", () => {
    if (here()) return;
    arm();
    if (closeTop()) return;
    document.getElementById("leave-says")!.textContent = words();
    leave.showModal();
  });
  document.getElementById("leave-now")!.onclick = () => {
    history.go(-2);
    // Opened from an email there may be no page to go back to.
    setTimeout(() => { document.getElementById("leave-says")!.textContent = `${words()} You can close this tab now.`; }, 600);
  };

  addEventListener("pageshow", () => leave.close());

  for (const type of NO_PAGE_ZOOM) addEventListener(type, (e) => e.preventDefault(), { passive: false });
  addEventListener("contextmenu", (e) => {
    const on = e.target as Element;
    // The code can be copied by hand, and a link to another site keeps its menu.
    if (!on.closest("#code, a")) e.preventDefault();
  });
}
