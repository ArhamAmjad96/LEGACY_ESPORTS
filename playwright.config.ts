import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  timeout: 90000,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:3100",
    reducedMotion: "reduce",
  },
});
