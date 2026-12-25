import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://localhost:5173",
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: [
    { command: "npm run api", url: "http://127.0.0.1:3000/api/v1/health" },
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      reuseExistingServer: process.env.REUSE_VITE === "1",
    },
  ],
});
