import { test as base, expect } from "@playwright/test";

// Errors we accept. Each entry matches against the recorded message and must
// say why it is harmless. Keep this list short: anything here is a blind spot.
export const allowedErrors: { pattern: RegExp; reason: string }[] = [];

// Fails any test whose page throws an uncaught error or logs console.error.
// This is what catches bundling and CJS interop bugs that type checks and
// `vite build` miss (e.g. "Decimal is not a constructor").
export const test = base.extend<{ failOnPageErrors: void }>({
  failOnPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => {
        errors.push(`pageerror: ${error.stack ?? error.message}`);
      });
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const { url, lineNumber } = message.location();
        errors.push(`console.error: ${message.text()} (${url}:${lineNumber})`);
      });

      await use();

      const unexpected = errors.filter(
        (error) => !allowedErrors.some(({ pattern }) => pattern.test(error)),
      );
      expect(unexpected, "uncaught errors or console.error calls").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
