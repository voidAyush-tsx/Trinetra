import { defineConfig } from "vitest/config";

export default defineConfig({
  ssr: { resolve: { conditions: ["node", "react-server"] }, noExternal: ["server-only"] },
  test: { include: ["tests/**/*.test.ts"] },
});
