import { defineConfig } from "@playwright/test";

const dev = 3103;
const prod = 3104;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  projects: [
    { name: "dev", use: { baseURL: `http://localhost:${dev}/` } },
    { name: "prod", testIgnore: "edits.spec.ts", use: { baseURL: `http://localhost:${prod}/` } },
  ],
  webServer: [
    { command: `PORT=${dev} node ../dist/cli.js dev`, port: dev, reuseExistingServer: false },
    { command: `node ../dist/cli.js dev build && PORT=${prod} node dist/server/index.js`, port: prod, reuseExistingServer: false },
  ],
});
