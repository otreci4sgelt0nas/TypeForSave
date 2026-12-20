// @ts-check
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { viewport: { width: 1280, height: 800 } },
  projects: [
    // The real unpacked extension loaded into Chromium (content script injected by the browser).
    { name: 'chromium-extension', use: { engine: 'chromium' } },
    // Gecko engine: the content scripts and styles are injected at document start (Playwright can't load add-ons).
    { name: 'firefox', use: { engine: 'firefox' } },
  ],
});
