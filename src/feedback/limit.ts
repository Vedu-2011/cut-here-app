import { createHmac, randomBytes } from "node:crypto";

/**
 * How often one connection may answer in a day. It lives in this server's memory only: never written down, never logged.
 * The address itself isn't kept, only a scrambled form of it, and the key for that is made up anew each day.
 * All of it is dropped at midnight UTC, by a timer. A server that is asleep then drops it as soon as it wakes, before anything else.
 */
export class Limit {
  private key = randomBytes(32);
  private readonly seen = new Map<string, number>();
  private day = "";
  private full = false;
  private readonly most: number;
  private readonly room: number;

  constructor(most = 40, room = 5000) {
    this.most = most;
    this.room = room;
  }

  /** true when this connection may answer now. */
  allow(address: string, now: Date): boolean {
    this.turn(now);
    // Once the day is full there is nothing to keep and no store to ask.
    if (this.full) return false;
    const who = createHmac("sha256", this.key).update(network(address)).digest("base64");
    const times = (this.seen.get(who) ?? 0) + 1;
    if (times > this.most) return false;
    // No room left: forget the oldest, so a flood from many addresses can't lock everybody else out.
    if (times === 1 && this.seen.size >= this.room) this.seen.delete(this.seen.keys().next().value!);
    this.seen.set(who, times);
    return true;
  }

  /** The store has all the answers it takes for this day. */
  close(day: string) {
    if (day === this.day) this.full = true;
  }

  get size() {
    return this.seen.size;
  }

  /** A new day: forget everything. */
  turn(now: Date) {
    const day = now.toISOString().slice(0, 10);
    if (day === this.day) return;
    this.forget();
    this.day = day;
    // A server that is asleep at midnight does this as soon as it wakes.
    setTimeout(() => {
      if (this.day === day) this.forget();
    }, Date.parse(`${day}T00:00:00Z`) + 24 * 60 * 60 * 1000 - now.getTime()).unref();
  }

  private forget() {
    this.seen.clear();
    this.key = randomBytes(32);
    this.day = "";
    this.full = false;
  }
}

/** One customer can get a very large block of the long (IPv6) addresses, so those count by their first three parts (a /48). */
export function network(address: string): string {
  const plain = address.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "").replace(/%.*$/, "");
  if (!plain.includes(":")) return plain;
  const [head = "", tail] = plain.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const middle = tail === undefined ? [] : Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...middle, ...end].slice(0, 3).map((p) => p.replace(/^0+(?=.)/, "")).join(":");
}
