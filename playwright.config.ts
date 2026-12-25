import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL },
  webServer: {
    command: "pnpm dev --port 3100",
    url: `${baseURL}/api/health`,
    env: {
      ENABLE_DEMO_SIGN_IN: "true", NODE_OPTIONS: "",
      APP_ENV: "test", CLOCK_MODE: "fixture", APP_ORIGIN: baseURL,
      MODEL_MODE: "fixture", PAYMENTS_MODE: "fixture", ENABLE_DEMO_CONTROLS: "false",
    },
  },
});
