import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Smoke tests against production builds (see
// notes/proposals/playwright-smoke-tests.md). Expects two builds of the app:
// dist/ (base /) and dist-pages/ (base /konduit-js/). From the repo root,
// `yarn test:smoke` makes both and runs the suite; CI builds them itself (see
// .github/workflows/ci.yml).
//
// Browsers come from nixpkgs via PLAYWRIGHT_BROWSERS_PATH (nix develop).

const rootPort = 4173;
const pagesPort = 4174;
const pagesBase = "/konduit-js/";
// apps/konduit-app, where dist/ and dist-pages/ are.
const appDir = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  testDir: ".",
  outputDir: "../test-results",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [
        ["github"],
        ["html", { outputFolder: "../playwright-report", open: "never" }],
      ]
    : [
        ["list"],
        ["html", { outputFolder: "../playwright-report", open: "never" }],
      ],
  use: {
    ...devices["Desktop Chrome"],
    // A test can opt in with test.use({ serviceWorkers: "allow" }). Blocked by
    // default so a cached worker never masks a broken build.
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [
    {
      // dist/: base "/", as served by `vite preview` and the NixOS deployment.
      name: "root",
      use: { baseURL: `http://127.0.0.1:${rootPort}/` },
    },
    {
      // dist-pages/: base /konduit-js/ with 404.html, as on GitHub Pages.
      name: "pages",
      use: { baseURL: `http://127.0.0.1:${pagesPort}${pagesBase}` },
    },
  ],
  webServer: [
    {
      command: `vite preview --host 127.0.0.1 --port ${rootPort} --strictPort`,
      url: `http://127.0.0.1:${rootPort}/`,
      cwd: appDir,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node e2e/pages-server.ts dist-pages ${pagesBase} ${pagesPort}`,
      url: `http://127.0.0.1:${pagesPort}${pagesBase}`,
      cwd: appDir,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
