import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve:{alias:{"@":new URL("./src",import.meta.url).pathname}},
  ssr: { resolve: { conditions: ["node", "react-server"] }, noExternal: ["server-only"] },
  test: { include: ["tests/**/*.test.ts"] },
});
