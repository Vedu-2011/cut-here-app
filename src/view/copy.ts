/** Copies what an element says. false when the browser won't. */
export async function copyText(from: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(from.textContent ?? "");
    return true;
  } catch {
    // Browsers inside mail apps often refuse that. The old way still works in many of them.
    getSelection()!.selectAllChildren(from);
    return document.execCommand("copy");
  }
}
