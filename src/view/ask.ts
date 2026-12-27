import { APP_VERSION, NOTE_MOST, isAnswer } from "../feedback/answer.ts";
import type { Sent } from "../feedback/answer.ts";

/** Sends one answer. No cookie goes with it, and not the address of the page. */
async function send(sent: Sent): Promise<boolean> {
  try {
    const reply = await fetch("/api/feedback", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sent),
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error", keepalive: true,
    });
    return reply.ok;
  } catch {
    return false;
  }
}

const ASKED = "cut-here-asked";
/** One question in a visit, also after a reload. The mark stays in this browser tab, says only "yes", and is never sent. */
export function askedBefore(): boolean {
  if (!__FEEDBACK__) return false;
  try {
    return sessionStorage.getItem(ASKED) !== null;
  } catch {
    return false;
  }
}
export function rememberAsked() {
  try {
    sessionStorage.setItem(ASKED, "yes");
  } catch { /* a browser that keeps nothing may ask again after a reload */ }
}

/** "Did this help?" One tap, then thanks. `tell` puts words on the page. */
export function openAsk(tell: (text: string) => void): { show(): void; hide(): void } {
  const box = document.getElementById("ask")!;
  const note = box.querySelector("textarea")!;
  let open = true;
  box.querySelector(".answers")!.addEventListener("click", async (e) => {
    const answer = (e.target as HTMLElement).closest("button")?.dataset.answer;
    if (!open || !isAnswer(answer)) return;
    open = false;
    const written = note.value.trim().slice(0, NOTE_MOST);
    const thanks = document.createElement("p");
    thanks.id = "ask-title";
    thanks.tabIndex = -1;
    thanks.textContent = "Thanks.";
    box.replaceChildren(thanks);
    // The button that had the focus is gone.
    thanks.focus({ preventScroll: true });
    tell("Thanks.");
    if (await send({ answer, version: APP_VERSION, ...(written && { note: written }) })) return;
    thanks.textContent = "Thanks. It didn't get through, but the tree still works.";
    tell(thanks.textContent);
  });
  return {
    show: () => { box.hidden = false; },
    hide: () => { box.hidden = true; },
  };
}
