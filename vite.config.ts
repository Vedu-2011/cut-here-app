import { defineConfig } from "vitest/config";
import { forSearch, siteFrom, withAddress } from "./src/address.ts";
import { allFigures, fillFigures, readFinal } from "./src/figures.ts";
import { keepFlagged } from "./src/flag.ts";
import { withOverlays } from "./src/overlay.ts";

// Set PORT to use another port. strictPort: stop if that port is taken.
const port = Number(process.env.PORT ?? 3410);

/** "Did this help?" sends an answer only when the site is built with FEEDBACK=on. Off, there is no code for it in the build. */
const feedback = process.env.FEEDBACK === "on";
/** The final web address (netlify.toml). Empty until there is one. */
const site = siteFrom(process.env.SITE_URL);

export default defineConfig({
  define: { __FEEDBACK__: JSON.stringify(feedback) },
  plugins: [
    // /test carries the words of /method and /privacy, so no link there leaves the tree. First, so the next two fill them in too.
    { name: "pages-over-the-tree", transformIndexHtml: { order: "pre", handler: (html) => withOverlays(html) } },
    { name: "feedback-flag", transformIndexHtml: { order: "pre", handler: (html) => keepFlagged(html, feedback) } },
    { name: "saved-figures", transformIndexHtml: { order: "pre", handler: (html) => fillFigures(html, allFigures(), readFinal()) } },
    {
      name: "address",
      transformIndexHtml: { order: "pre", handler: (html, { path }) => withAddress(html, path, site) },
      generateBundle() {
        for (const [fileName, source] of Object.entries(forSearch(site))) this.emitFile({ type: "asset", fileName, source });
      },
    },
  ],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  // Four pages: /, /test, /method and /privacy.
  build: { rolldownOptions: { input: ["index.html", "test.html", "method.html", "privacy.html"] } },
  test: { include: ["tests/**/*.test.ts"] },
});
