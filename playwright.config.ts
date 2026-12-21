import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Use a system Chromium when one is provided (e.g. CI images with a preinstalled browser).
const executablePath = process.env.PW_CHROMIUM_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

const PORT = 3100;
export const E2E_ENV = {
  MONGODB_URI: process.env.E2E_MONGODB_URI || "mongodb://127.0.0.1:27017",
  MONGODB_DB: "skqrmenu_e2e",
  AUTH_SECRET: "e2e-secret-value-that-is-long-enough-0123456789abcdef",
  APP_URL: `http://localhost:${PORT}`,
  AUTH_URL: `http://localhost:${PORT}`,
  SETUP_TOKEN: "e2e-setup-token-0123456789",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off", screenshot: "only-on-failure", launchOptions: executablePath ? { executablePath } : {} },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/, dependencies: ["desktop"] },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { ...E2E_ENV, NODE_ENV: "production" },
  },
});
