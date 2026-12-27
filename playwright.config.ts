import { defineConfig, devices } from "@playwright/test";

// Playwright's own Chromium only, always headless. Runs against the built site: `npm run build` first.
const port = Number(process.env.PORT ?? 3410);
/** AT = a server that is already running, or the preview link. Without it the tests start their own. */
const at = process.env.AT;
/** The build with feedback on. AT_ON = one that is already running. */
export const FEEDBACK_ON = process.env.AT_ON ?? "http://localhost:3421";
const baseURL = at ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: { baseURL },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  // Two builds: the site as it goes out, and one with "Did this help?" on. `npm run build && npm run build:feedback` first.
  webServer: at ? undefined : [
    { command: "npm run serve", url: baseURL, reuseExistingServer: false },
    { command: "npm run serve:feedback", url: FEEDBACK_ON, reuseExistingServer: false },
  ],
});
