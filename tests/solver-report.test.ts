import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";

test("every table in docs/SOLVER.md is what the saved results say", () => {
  expect(() => execFileSync("python3", ["-B", "cli/solver_report.py", "check"], { stdio: "pipe" })).not.toThrow();
}, 60_000);
