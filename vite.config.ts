import { defineConfig } from "vitest/config";
import { figures, fillFigures, readFinal } from "./src/figures.ts";
import { keepFlagged } from "./src/flag.ts";

// Set PORT to use another port. strictPort: stop if that port is taken.
const port = Number(process.env.PORT ?? 3410);

/** "Did this help?" sends an answer only when the site is built with FEEDBACK=on. Off, there is no code for it in the build. */
const feedback = process.env.FEEDBACK === "on";

export default defineConfig({
  define: { __FEEDBACK__: JSON.stringify(feedback) },
  plugins: [
    { name: "feedback-flag", transformIndexHtml: { order: "pre", handler: (html) => keepFlagged(html, feedback) } },
    { name: "saved-figures", transformIndexHtml: { order: "pre", handler: (html) => fillFigures(html, figures(), readFinal()) } },
  ],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  // Four pages: /, /test, /method and /privacy.
  build: { rolldownOptions: { input: ["index.html", "test.html", "method.html", "privacy.html"] } },
  test: { include: ["tests/**/*.test.ts"] },
});
