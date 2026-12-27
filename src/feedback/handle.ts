import { BODY_MOST, readSent } from "./answer.ts";
import type { Limit } from "./limit.ts";
import { save } from "./slots.ts";
import type { Slots } from "./slots.ts";

export interface Around {
  /** Where the request came from, as the host saw it. Never read from a header: a visitor can write those. */
  address: string;
  limit: Limit;
  /** Called only when there is something to save. */
  slots: () => Slots;
  now: () => Date;
}

/** Every answer is empty except for its number, so there is nothing to learn from it. */
const say = (status: number, more: Record<string, string> = {}) =>
  new Response(null, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...more } });

/** Takes one tap. Nothing about the request is saved or logged except the checked answer. */
export async function handle(request: Request, { address, limit, slots, now }: Around): Promise<Response> {
  if (request.method !== "POST") return say(405, { allow: "POST" });
  if (request.headers.get("origin") !== new URL(request.url).origin) return say(403);
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return say(403);
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return say(415);
  if (!limit.allow(address, now().getTime())) return say(429);
  const text = await readUpTo(request, BODY_MOST);
  if (text === null) return say(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return say(400);
  }
  const sent = readSent(body);
  if (!sent) return say(400);
  try {
    return say((await save(slots(), now().toISOString().slice(0, 10), sent)) ? 204 : 429);
  } catch {
    return say(503);
  }
}

/** The body as text, or null as soon as it is over the limit. It counts the bytes itself and doesn't trust the stated length. */
async function readUpTo(request: Request, most: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}
