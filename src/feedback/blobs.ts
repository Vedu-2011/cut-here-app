import type { Store } from "@netlify/blobs";
import type { Slots } from "./slots.ts";

export const STORE = "did-this-help";

/** Netlify's own store, used as a place that only takes new things. Nothing here can change or delete an answer. */
export const blobSlots = (store: Store): Slots => ({
  names: async (start) => (await store.list({ prefix: start })).blobs.map((b) => b.key),
  put: async (name, text) => (await store.set(name, text, { onlyIfNew: true })).modified,
  read: (name) => store.get(name, { type: "text" }),
});
