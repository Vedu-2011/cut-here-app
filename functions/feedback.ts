import { getStore } from "@netlify/blobs";
import { blobSlots, storeFor } from "../src/feedback/blobs.ts";
import { handle } from "../src/feedback/handle.ts";
import { Limit } from "../src/feedback/limit.ts";

// The one route this site has, and only when it is built with FEEDBACK=on: tools/put-function.ts copies this file to where Netlify looks.

export const config = {
  path: "/api/feedback",
  // Netlify counts this one itself, in front of all copies of the function. src/feedback/limit.ts counts the day, in each copy.
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

const limit = new Limit();

export default (request: Request, context: { ip?: string; deploy?: { context?: string } }) => handle(request, {
  address: context.ip ?? "",
  limit,
  slots: () => blobSlots(getStore({ name: storeFor(context.deploy?.context), consistency: "strong" })),
  now: () => new Date(),
});
