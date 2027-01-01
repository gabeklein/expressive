import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('../', import.meta.url));
const react = 5180;
const dom = 5181;

export default defineConfig({
  testDir: '..',
  testMatch: ['examples/**/*.spec.ts', 'packages/*/examples/**/*.spec.ts'].map(
    (path) => `${root}${path}`
  ),
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    browserName: 'chromium',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {}
  },
  projects: [
    { name: 'react', use: { baseURL: `http://localhost:${react}/` } },
    { name: 'dom', use: { baseURL: `http://localhost:${dom}/` } }
  ],
  webServer: [
    { command: `bun run dev --port ${react} --strictPort`, port: react, reuseExistingServer: !process.env.CI },
    { command: `bun run dev:dom --port ${dom} --strictPort`, port: dom, reuseExistingServer: !process.env.CI }
  ]
});
