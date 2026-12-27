import { defineConfig } from "vitest/config";

// Set PORT to use another port. strictPort: stop if that port is taken.
const port = Number(process.env.PORT ?? 3410);

export default defineConfig({
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  // Two pages: / and /test.
  build: { rolldownOptions: { input: ["index.html", "test.html"] } },
  test: { include: ["tests/**/*.test.ts"] },
});
