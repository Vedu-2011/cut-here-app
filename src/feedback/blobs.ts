import type { Store } from "@netlify/blobs";
import type { Slots } from "./slots.ts";

/**
 * Two stores: one for the published site, one for every preview together. So a tap on a preview is never counted as a visitor's,
 * and old previews, which stay online, can't each bring their own 300 a day.
 */
export const STORES = { live: "did-this-help", previews: "did-this-help-previews" } as const;

/** `context` is what the host says about this copy of the site. A visitor can't change it, unlike the address. Not known = a preview. */
export const storeFor = (context: string | undefined) => (context === "production" ? STORES.live : STORES.previews);

/** Netlify's own store, used as a place that only takes new things. Nothing here can change or delete an answer. */
export const blobSlots = (store: Store): Slots => ({
  names: async (start) => (await store.list({ prefix: start })).blobs.map((b) => b.key),
  put: async (name, text) => (await store.set(name, text, { onlyIfNew: true })).modified,
  read: (name) => store.get(name, { type: "text" }),
});
