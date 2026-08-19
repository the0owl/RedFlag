import { defineConfig } from "vitest/config";

// Unit tests target the pure analysis logic (date parsing, hashing, consensus
// aggregation, discovery ranking). Node environment — no DOM needed.
// `resolve.tsconfigPaths` makes the `@/*` alias resolve the same way it does in
// the Next.js build (native Vite support — no extra plugin needed).
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
