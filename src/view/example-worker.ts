import { engine } from "./engine-port.ts";
import { EXAMPLE } from "./example.ts";
import type { Worked } from "./example.ts";
import { makeCut, nextSummer, start } from "./game.ts";

// Runs beside the page, so the page never waits for it.
const cut = makeCut(engine, start(engine, EXAMPLE.seed), { node: EXAMPLE.first, kind: "thin" });
postMessage({ cut, summer: nextSummer(engine, cut) } satisfies Worked);
