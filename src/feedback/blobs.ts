import type { Store } from "@netlify/blobs";
import type { Slots } from "./slots.ts";

export const STORE = "did-this-help";

/**
 * Netlify's own store, used as a place that only takes new things. Nothing here can change or delete an answer.
 * The store belongs to every address of the site, previews too, so answers are kept apart by `host`: a tap on a preview is never counted as a visitor's.
 */
export const blobSlots = (store: Store, host: string): Slots => ({
  names: async (start) => (await store.list({ prefix: `${host}/${start}` })).blobs.map((b) => b.key.slice(host.length + 1)),
  put: async (name, text) => (await store.set(`${host}/${name}`, text, { onlyIfNew: true })).modified,
  read: (name) => store.get(`${host}/${name}`, { type: "text" }),
});
