import path from "node:path";
import { defineConfig } from "vitest/config";

// Kept apart from vite.config.ts: the tests cover plain logic and need no server or browser.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
