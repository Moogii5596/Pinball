import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4181", ...devices["Pixel 7"], locale: "mn-MN", trace: "off" },
  webServer: {
    command: "npm run build && PORT=4181 node scripts/serve-out.mjs",
    url: "http://localhost:4181",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
