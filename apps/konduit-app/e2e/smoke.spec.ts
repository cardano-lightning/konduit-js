import { test, expect } from "./fixtures";

// Skeleton smoke test: the production build boots to its first screen with no
// uncaught errors or console.error calls (checked by the fixture). It
// deliberately assumes nothing about routes, names or page content yet, only
// that the app mounts into #app (index.html); see
// notes/proposals/playwright-smoke-tests.md.
test("app boots to its first screen without errors", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("#app > *").first()).toBeAttached();
  // Give startup async work (store init, network calls) a chance to fail.
  await page.waitForLoadState("networkidle");
});
