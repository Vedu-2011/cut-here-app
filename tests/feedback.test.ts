import { mkdtempSync, readFileSync } from "node:fs";
import { BlobsServer } from "@netlify/blobs/server";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { APP_VERSION, BODY_MOST, cleanNote, readSent } from "../src/feedback/answer.ts";
import { blobSlots, STORES, storeFor } from "../src/feedback/blobs.ts";
import { cell, count, notesFile, table } from "../src/feedback/count.ts";
import { handle } from "../src/feedback/handle.ts";
import { Limit, network } from "../src/feedback/limit.ts";
import { DAY_MOST, save } from "../src/feedback/slots.ts";
import type { Slots } from "../src/feedback/slots.ts";
import { forSearch, siteFrom, withAddress } from "../src/address.ts";
import feedback, { config } from "../functions/feedback.ts";
import { keepFlagged } from "../src/flag.ts";
import { fileSlots } from "../tools/file-slots.ts";

const HERE = "https://cut-here.example";
const NOW = new Date("2026-12-28T23:59:58Z");

function memory(): Slots & { all: Map<string, string> } {
  const all = new Map<string, string>();
  return {
    all,
    names: async (start) => [...all.keys()].filter((k) => k.startsWith(start)),
    put: async (name, text) => !all.has(name) && !!all.set(name, text),
    read: async (name) => all.get(name) ?? null,
  };
}
function server(slots: Slots = memory(), limit = new Limit()) {
  return (body: unknown, { headers = {}, method = "POST", address = "203.0.113.7" }: { headers?: Record<string, string>; method?: string; address?: string } = {}) =>
    handle(new Request(`${HERE}/api/feedback`, {
      method, headers: { origin: HERE, "content-type": "application/json", "user-agent": "SomeBrowser/9", cookie: "a=b", referer: `${HERE}/?tree=48`, ...headers },
      ...(method === "GET" ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    }), { address, limit, slots: () => slots, now: () => NOW });
}
const YES = { answer: "yes", version: APP_VERSION };

describe("one tap", () => {
  test("each of the three answers is saved, and nothing else is", async () => {
    const slots = memory();
    const post = server(slots);
    for (const answer of ["yes", "no", "broke"]) expect((await post({ answer, version: 1 })).status).toBe(204);
    expect([...slots.all]).toEqual([
      ["2026-12-28/0001", '{"answer":"yes","version":1}'],
      ["2026-12-28/0002", '{"answer":"no","version":1}'],
      ["2026-12-28/0003", '{"answer":"broke","version":1}'],
    ]);
  });
  test("the reply is empty and is never kept by the browser", async () => {
    const reply = await server()(YES);
    expect(await reply.text()).toBe("");
    expect(reply.headers.get("cache-control")).toBe("no-store");
    expect(reply.headers.get("set-cookie")).toBeNull();
  });
});

describe("what the server turns away, saving nothing", () => {
  const bad: [string, unknown, Parameters<ReturnType<typeof server>>[1], number][] = [
    ["another answer", { answer: "maybe", version: 1 }, {}, 400],
    ["a list as answer", { answer: ["yes"], version: 1 }, {}, 400],
    ["no version", { answer: "yes" }, {}, 400],
    ["a version that never was", { answer: "yes", version: APP_VERSION + 1 }, {}, 400],
    ["a version in words", { answer: "yes", version: "1" }, {}, 400],
    ["one more field", { ...YES, time: "12:01" }, {}, 400],
    ["a field called __proto__", '{"answer":"yes","version":1,"__proto__":{"a":1}}', {}, 400],
    ["a note that isn't text", { ...YES, note: { a: 1 } }, {}, 400],
    ["null", "null", {}, 400],
    ["a list", [YES], {}, 400],
    ["broken JSON", "{", {}, 400],
    ["nothing", "", {}, 400],
    ["one byte too many", JSON.stringify({ ...YES, note: "x".repeat(BODY_MOST) }).slice(0, BODY_MOST + 1), {}, 413],
    ["another site", YES, { headers: { origin: "https://evil.example" } }, 403],
    ["a hidden site", YES, { headers: { origin: "null" } }, 403],
    ["the same name without https", YES, { headers: { origin: "http://cut-here.example" } }, 403],
    ["a request the browser calls cross-site", YES, { headers: { "sec-fetch-site": "cross-site" } }, 403],
    ["a request from a sister site", YES, { headers: { "sec-fetch-site": "same-site" } }, 403],
    ["a plain form", YES, { headers: { "content-type": "text/plain" } }, 415],
    ["reading", null, { method: "GET" }, 405],
    ["deleting", YES, { method: "DELETE" }, 405],
  ];
  test.each(bad)("%s", async (_, body, how, status) => {
    const slots = memory();
    expect((await server(slots)(body, how)).status).toBe(status);
    expect(slots.all.size).toBe(0);
  });
  test("a request with no origin", async () => {
    const slots = memory();
    const request = new Request(`${HERE}/api/feedback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(YES) });
    expect((await handle(request, { address: "a", limit: new Limit(), slots: () => slots, now: () => NOW })).status).toBe(403);
    expect(slots.all.size).toBe(0);
  });
  test("a huge body is dropped before it is all read, whatever length it claims", async () => {
    let given = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { given += 512; c.enqueue(new Uint8Array(512)); } });
    const request = new Request(`${HERE}/api/feedback`, { method: "POST", headers: { origin: HERE, "content-type": "application/json", "content-length": "20" }, body, duplex: "half" } as RequestInit);
    expect((await handle(request, { address: "a", limit: new Limit(), slots: memory, now: () => NOW })).status).toBe(413);
    expect(given).toBeLessThan(5000);
  });
  test("exactly 1 KB is fine", async () => {
    const empty = JSON.stringify({ ...YES, note: "" }).length;
    expect((await server()({ ...YES, note: "x".repeat(BODY_MOST - empty) })).status).toBe(204);
  });
});

describe("floods", () => {
  test("one connection gets 40 a day, and others still get through", async () => {
    const slots = memory();
    const post = server(slots);
    const got = [];
    for (let i = 0; i < 45; i++) got.push((await post(YES)).status);
    expect(got).toEqual([...Array(40).fill(204), ...Array(5).fill(429)]);
    expect(slots.all.size).toBe(40);
    expect((await post(YES, { address: "203.0.113.8" })).status).toBe(204);
  });
  test("writing another address in a header doesn't help", async () => {
    const post = server();
    const got = [];
    for (let i = 0; i < 41; i++) got.push((await post(YES, { headers: { "x-forwarded-for": `198.51.100.${i}`, "x-nf-client-connection-ip": `198.51.100.${i}` } })).status);
    expect(got.at(-1)).toBe(429);
  });
  describe("the day", () => {
    afterEach(() => { vi.useRealTimers(); });
    test("at midnight UTC everything is forgotten, also when nobody comes", () => {
      vi.useFakeTimers({ now: NOW });
      const limit = new Limit(1);
      const key = () => (limit as unknown as { key: Buffer }).key.toString("hex");
      expect([limit.allow("a", new Date()), limit.allow("a", new Date())]).toEqual([true, false]);
      const before = key();
      vi.advanceTimersByTime(1000);
      expect(limit.size).toBe(1);
      vi.advanceTimersByTime(1500);
      expect(limit.size).toBe(0);
      expect(key()).not.toBe(before);
      expect(limit.allow("a", new Date())).toBe(true);
    });
    test("a server that slept through midnight forgets at the next request", () => {
      const limit = new Limit(1);
      limit.allow("a", NOW);
      limit.allow("b", NOW);
      expect(limit.allow("a", new Date("2026-12-30T08:00:00Z"))).toBe(true);
      expect(limit.size).toBe(1);
    });
    test("a full day isn't asked about again, and the next day is open", async () => {
      const slots = memory();
      for (let i = 1; i <= DAY_MOST; i++) slots.all.set(`2026-12-28/${String(i).padStart(4, "0")}`, "{}");
      let asked = 0;
      const limit = new Limit();
      const post = server({ ...slots, names: (start) => { asked++; return slots.names(start); } }, limit);
      for (const address of ["a", "b", "c"]) expect((await post(YES, { address })).status).toBe(429);
      expect(asked).toBe(1);
      expect(limit.allow("d", new Date("2026-12-29T00:00:01Z"))).toBe(true);
    });
  });
  test("its memory has an end, a flood pushes out the oldest and not the next visitor, and no address is in it", () => {
    const limit = new Limit(5, 3);
    expect(["a", "b", "c", "203.0.113.7"].map((who) => limit.allow(who, NOW))).toEqual([true, true, true, true]);
    expect(limit.size).toBe(3);
    expect([...(limit as unknown as { seen: Map<string, unknown> }).seen.keys()].join()).not.toContain("203.0");
  });
  test("a home's long addresses count as one", () => {
    expect(network("2001:db8:1:2:aaaa::1")).toBe(network("2001:0db8:0001:0002:ffff:1:2:3"));
    expect(network("2001:db8::1")).toBe("2001:db8:0");
    expect(network("2001:db8:1:3::1")).toBe(network("2001:db8:1:2::1"));
    expect(network("2001:db8:2::1")).not.toBe(network("2001:db8:1::1"));
    expect(network("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  test("300 a day from everybody, even all at once, and the next day is open again", async () => {
    const slots = memory();
    for (let i = 0; i < DAY_MOST - 4; i++) slots.all.set(`2026-12-28/${String(i + 1).padStart(4, "0")}`, "{}");
    const got = await Promise.all(Array.from({ length: 9 }, () => save(slots, "2026-12-28", { answer: "no", version: 1 })));
    expect(got.filter((how) => how === "saved")).toHaveLength(4);
    expect(slots.all.size).toBe(DAY_MOST);
    expect((await server(slots)(YES)).status).toBe(429);
    expect(await save(slots, "2026-12-29", { answer: "no", version: 1 })).toBe("saved");
  });
});

test("a store that can't be reached gives a quiet 503", async () => {
  const broken: Slots = { names: () => Promise.reject(new Error("secret name of the store")), put: async () => true, read: async () => null };
  const reply = await server(broken)(YES);
  expect([reply.status, await reply.text()]).toEqual([503, ""]);
});

test("a request that breaks off halfway gives a quiet 503 and saves nothing", async () => {
  const slots = memory();
  const body = new ReadableStream<Uint8Array>({ pull(c) { c.error(new Error("aborted")); } });
  const request = new Request(`${HERE}/api/feedback`, { method: "POST", headers: { origin: HERE, "content-type": "application/json" }, body, duplex: "half" } as RequestInit);
  expect((await handle(request, { address: "a", limit: new Limit(), slots: () => slots, now: () => NOW })).status).toBe(503);
  expect(slots.all.size).toBe(0);
});

test("deleting answers never blocks new ones and never opens room past the cap", async () => {
  const slots = memory();
  const one = { answer: "no", version: 1 } as const;
  for (let i = 0; i < 40; i++) await save(slots, "2026-12-28", one);
  for (let i = 1; i <= 35; i++) slots.all.delete(`2026-12-28/${String(i).padStart(4, "0")}`);
  expect(await save(slots, "2026-12-28", one)).toBe("saved");
  expect(slots.all.has("2026-12-28/0041")).toBe(true);
  slots.all.set("2026-12-28/0300", "{}");
  slots.all.delete("2026-12-28/0041");
  expect(await save(slots, "2026-12-28", one)).toBe("full");
});

test("Netlify is told to count too, and only for this one route", () => {
  expect(config).toEqual({ path: "/api/feedback", rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ["ip", "domain"] } });
});

describe("the note", () => {
  test("is cut to 200 letters on the server too", () => {
    expect([...readSent({ ...YES, note: "é".repeat(500) })!.note!]).toHaveLength(200);
    expect(readSent({ ...YES, note: "  \n " })).toEqual(YES);
  });
  test.each([
    ["write to sam.lee+x@mail.example please", "write to [removed] please"],
    ["sam @ mail.example", "[removed]"],
    ["ｓａｍ＠mail.example", "[removed]"],
    ["sam@\u200bmail.example", "[removed]"],
    ["sam at mail dot example", "[removed]"],
    ["sam (at) mail.example", "[removed]"],
    ["call 555-010-0199 now", "call [removed] now"],
    ["call +1 (555) 010 0199", "call [removed]"],
    ["call 555.010.0199", "call [removed]"],
    ["call 555\u2013010\u20130199", "call [removed]"],
    ["I am @sam_lee", "I am [removed]"],
    ["see https://sam.example/me", "see [removed]"],
    ["sam at gmail.com", "[removed]"],
    ["sam.lee AT gmail.com is me", "[removed] is me"],
    ["sam@ gmail .com", "[removed]"],
    ["samATgmailDOTcom", "[removed]"],
    ["sam at gmail", "[removed]"],
    ["sam@@mail.example", "[removed]"],
    ["sam at mail . example", "[removed]"],
    ["sam [at] mail [dot] example", "[removed]"],
    ["find me at t.me/sam", "find [removed]"],
    ["instagram.com/sam", "[removed]"],
    ["it is sam.example/me", "it is [removed]"],
    ["call 555,010,0199", "call [removed]"],
    ["call 555_010_0199", "call [removed]"],
    ["call 555:010:0199", "call [removed]"],
    ["call 555\u2022010\u20220199", "call [removed]"],
    ["call 555|010|0199", "call [removed]"],
  ])("%s", (from, to) => expect(cleanNote(from)).toBe(to));
  test.each(["Why did 25% look dark?", "I cut 3 branches, then 12 more in 2026", "The number 109 went down. Is that bad?", "<b>What is a lit spot?</b>", "Look at it. It went dark", "It went from 46%, 509 spots to 39%, 553", "I looked at tree 48. Why is it dark?", "Shares were 46, 39, 19, 37", "What is a spur at the end of a branch?"])("keeps: %s", (text) => {
    expect(cleanNote(text)).toBe(text);
  });
  test("an address at the end can't be cut in half and saved", () => {
    expect(cleanNote(`${"x ".repeat(95)}sam@mail.example`)).not.toMatch(/sam|@/);
  });
});

describe("the counts", () => {
  test("zero is written as zero", async () => {
    const { rows, notes, odd } = await count(memory());
    expect([rows, notes, odd]).toEqual([[], [], 0]);
    expect(table(rows, odd).split("\n").at(-1)).toMatch(/^total\s+0\s+0\s+0\s+0$/);
  });
  test("counts by day and version, and never counts what isn't an answer", async () => {
    const slots = memory();
    slots.all.set("2026-12-29/0001", '{"answer":"no","version":1}');
    slots.all.set("2026-12-28/0001", '{"answer":"yes","version":1}');
    slots.all.set("2026-12-28/0002", '{"answer":"yes","version":1,"note":"=1+1"}');
    slots.all.set("2026-12-28/0003", '{"answer":"sure","version":1}');
    slots.all.set("other", '{"answer":"yes","version":1}');
    const { rows, notes, odd } = await count(slots);
    expect(rows).toEqual([{ day: "2026-12-28", version: 1, yes: 2, no: 0, broke: 0 }, { day: "2026-12-29", version: 1, yes: 0, no: 1, broke: 0 }]);
    expect(odd).toBe(2);
    expect(table(rows, odd)).not.toContain("1+1");
    expect(notesFile(notes)).toContain(`"2026-12-28/0002","2026-12-28","1","yes","'=1+1"`);
  });
  test("a spreadsheet can't run a note", () => {
    for (const start of ["=", "+", "-", "@", " ="]) expect(cell(`${start}1`)).toBe(`"'${start}1"`);
    expect(cell("\t=1")).toBe(`"'\t'=1"`);
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    // Where a spreadsheet splits at ; the rest would stand at the start of a cell.
    expect(cell("hi;=1+1")).toBe(`"hi;'=1+1"`);
    expect(cell('hi";@A1')).toBe(`"hi"";'@A1"`);
  });
});

test("answers in a folder: a used number can't be used again", async () => {
  const slots = fileSlots(mkdtempSync(join(tmpdir(), "cut-here-")));
  expect([await slots.put("2026-12-28/0001", "a"), await slots.put("2026-12-28/0001", "b")]).toEqual([true, false]);
  expect([await slots.names("2026-12-28/"), await slots.read("2026-12-28/0001")]).toEqual([["2026-12-28/0001"], "a"]);
});

test("a note made to be slow to clean is still quick", () => {
  const from = performance.now();
  for (const part of ["a", "a.", "at ", "1 ", "@", "a@", "a at ", "-", "( ", "dot ", "a at a."]) cleanNote(part.repeat(BODY_MOST).slice(0, BODY_MOST));
  expect(performance.now() - from).toBeLessThan(1500);
});

test("only the published site fills the real store; all previews share the other one", () => {
  expect(storeFor("production")).toBe(STORES.live);
  for (const other of ["deploy-preview", "branch-deploy", "dev", "", undefined]) expect(storeFor(other)).toBe(STORES.previews);
});

test("Netlify's store is asked to refuse a used name", async () => {
  const calls: unknown[] = [];
  const store = { set: async (...all: unknown[]) => { calls.push(all); return { modified: false }; } };
  expect(await blobSlots(store as never).put("d/0001", "x")).toBe(false);
  expect(calls).toEqual([["d/0001", "x", { onlyIfNew: true }]]);
});

test("the real function, with Netlify's own store program on this computer", async () => {
  const store = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), "cut-here-blobs-")), token: "made-up" });
  const { port } = await store.start();
  const at = `http://localhost:${port}`;
  vi.stubEnv("NETLIFY_BLOBS_CONTEXT", Buffer.from(JSON.stringify({ edgeURL: at, uncachedEdgeURL: at, siteID: "made-up", deployID: "made-up", token: "made-up" })).toString("base64"));
  try {
    const post = (context: string, note: string) => feedback(new Request(`${HERE}/api/feedback`, {
      method: "POST", headers: { origin: HERE, "content-type": "application/json", "user-agent": "SomeBrowser/9" }, body: JSON.stringify({ ...YES, note }),
    }), { ip: "203.0.113.7", deploy: { context } });
    expect([(await post("production", "one")).status, (await post("production", "two")).status, (await post("branch-deploy", "three")).status]).toEqual([204, 204, 204]);
    const { getStore } = await import("@netlify/blobs");
    const day = new Date().toISOString().slice(0, 10);
    for (const [name, notes] of [[STORES.live, ["one", "two"]], [STORES.previews, ["three"]]] as const) {
      const slots = blobSlots(getStore({ name, consistency: "strong" }));
      expect((await slots.names("")).sort()).toEqual(notes.map((_, i) => `${day}/000${i + 1}`));
      expect(await Promise.all(notes.map((_, i) => slots.read(`${day}/000${i + 1}`)))).toEqual(notes.map((note) => JSON.stringify({ ...YES, note })));
      expect(await slots.put(`${day}/0001`, "again")).toBe(false);
    }
  } finally {
    vi.unstubAllEnvs();
    await store.stop();
  }
});

describe("the site's address", () => {
  const page = "<title>x</title>\n";
  test("without one, nothing is made up", () => {
    expect(withAddress(page, "index.html", "")).toBe(page);
    expect(Object.keys(forSearch(""))).toEqual(["robots.txt"]);
  });
  test("with one, pages, robots.txt and the sitemap name it; the page for testers isn't listed", () => {
    const site = siteFrom("https://cut-here.example/");
    expect(withAddress(page, "/index.html", site)).toContain('rel="canonical" href="https://cut-here.example/"');
    expect(withAddress(page, "/method.html", site)).toContain('rel="canonical" href="https://cut-here.example/method"');
    expect(withAddress(`${page}<meta name="robots" content="noindex" />`, "/test.html", site)).not.toContain("canonical");
    const files = forSearch(site);
    expect(files["robots.txt"]).toContain("Sitemap: https://cut-here.example/sitemap.xml");
    expect(files["sitemap.xml"]!.match(/<loc>.*?<\/loc>/g)).toEqual(["/", "/method", "/privacy"].map((p) => `<loc>https://cut-here.example${p}</loc>`));
    expect(Object.values(files).join()).not.toMatch(/test|api/);
  });
  test("anything else is refused", () => {
    for (const bad of ["http://cut-here.example", "https://cut-here.example/x", "cut-here"]) expect(() => siteFrom(bad)).toThrow();
  });
});

describe("off means off", () => {
  test("a page keeps only the parts that fit", () => {
    const page = "a\n  <!-- feedback:on -->\n  yes\n  <!-- /feedback:on -->\n  <!-- feedback:off -->\n  no\n  <!-- /feedback:off -->\nb";
    expect(keepFlagged(page, true)).toBe("a\n  yes\nb");
    expect(keepFlagged(page, false)).toBe("a\n  no\nb");
    expect(() => keepFlagged("<!-- feedback:on --> x", false)).toThrow();
  });
  test("the committed settings keep it off", () => {
    expect(readFileSync("netlify.toml", "utf8")).toMatch(/^\s*FEEDBACK = "off"$/m);
  });
});
