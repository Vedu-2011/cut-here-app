import { createHmac, randomBytes } from "node:crypto";

/**
 * How often one connection may answer. It lives in this server's memory only: never written down, never logged.
 * The address itself isn't kept, only a scrambled form of it, and the key for that is made up when the server starts.
 */
export class Limit {
  private key = randomBytes(32);
  private seen = new Map<string, { from: number; times: number }>();
  private readonly most: number;
  private readonly span: number;
  private readonly room: number;

  constructor(most = 20, span = 60 * 60 * 1000, room = 5000) {
    this.most = most;
    this.span = span;
    this.room = room;
  }

  /** true when this connection may answer now. */
  allow(address: string, now: number): boolean {
    for (const [who, { from }] of this.seen) if (now - from >= this.span) this.seen.delete(who);
    const who = createHmac("sha256", this.key).update(network(address)).digest("base64");
    const before = this.seen.get(who);
    if (!before) {
      // Full: forget the oldest, so a flood from many addresses can't lock everybody else out.
      if (this.seen.size >= this.room) this.seen.delete(this.seen.keys().next().value!);
      this.seen.set(who, { from: now, times: 1 });
      return true;
    }
    return ++before.times <= this.most;
  }

  get size() {
    return this.seen.size;
  }
}

/** One home gets a whole block of the long (IPv6) addresses, so those count by their first half. */
export function network(address: string): string {
  const plain = address.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "").replace(/%.*$/, "");
  if (!plain.includes(":")) return plain;
  const [head = "", tail] = plain.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const middle = tail === undefined ? [] : Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...middle, ...end].slice(0, 4).map((p) => p.replace(/^0+(?=.)/, "")).join(":");
}
