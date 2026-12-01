import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // The design systems build every client site, so their tests run with the rest (and in CI).
    // The proof's *.render.ts files write sites to disk and stay in vitest.proof.config.mts.
    include: ["src/**/*.test.ts", "design-systems/**/*.test.tsx", "proof/**/*.test.ts"],
    environment: "node",
    // Picture and whole-site tests are heavy: on a machine busy with other work some took up to 50 s
    // (2026-12). Most are synchronous, so a timeout cannot stop them early; it would only fail them afterwards.
    testTimeout: 60_000,
  },
});
