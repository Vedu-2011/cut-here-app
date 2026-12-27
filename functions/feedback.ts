import { getStore } from "@netlify/blobs";
import { STORE, blobSlots } from "../src/feedback/blobs.ts";
import { handle } from "../src/feedback/handle.ts";
import { Limit } from "../src/feedback/limit.ts";

// The one route this site has, and only when it is built with FEEDBACK=on: tools/put-function.ts copies this file to where Netlify looks.

export const config = { path: "/api/feedback" };

const limit = new Limit();

export default (request: Request, context: { ip?: string }) => handle(request, {
  address: context.ip ?? "",
  limit,
  slots: () => blobSlots(getStore({ name: STORE, consistency: "strong" }), new URL(request.url).host),
  now: () => new Date(),
});
