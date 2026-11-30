import { defineConfig, devices } from "@playwright/test";

// Runs against the static export with the browser-only backend: no database is touched.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", ...devices["Pixel 7"], locale: "mn-MN", trace: "off" },
  webServer: {
    command: "NEXT_PUBLIC_DATA_BACKEND=local npm run build && node scripts/serve-out.mjs",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
