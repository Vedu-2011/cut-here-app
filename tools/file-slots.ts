import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Slots } from "../src/feedback/slots.ts";

/** Answers in a folder on this computer, for tests and for trying it here. Same rule: a name can only be used once. */
export const fileSlots = (folder: string): Slots => ({
  async names(start) {
    if (!existsSync(folder)) return [];
    return readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).slice(join(folder, "/").length)).filter((n) => n.startsWith(start));
  },
  async put(name, text) {
    const file = join(folder, name);
    mkdirSync(dirname(file), { recursive: true });
    try {
      writeFileSync(file, text, { flag: "wx" });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    }
  },
  async read(name) {
    return readFileSync(join(folder, name), "utf8");
  },
});
