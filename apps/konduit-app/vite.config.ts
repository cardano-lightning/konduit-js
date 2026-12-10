import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import wasm from "vite-plugin-wasm";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Build info shown in Settings. The app version is the one in package.json.
const appVersion: string = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
).version;

// The commit the app was built from. The Nix build has no .git, so it passes
// KONDUIT_GIT_REV (`self.shortRev`, or `self.dirtyShortRev`, which already ends
// in "-dirty"). Otherwise ask git, and fall back to "unknown".
const gitRev = ((): string => {
  if (process.env.KONDUIT_GIT_REV) return process.env.KONDUIT_GIT_REV;
  try {
    const git = (args: string) =>
      execSync(`git ${args}`, { cwd: import.meta.dirname, encoding: "utf8" });
    const rev = git("rev-parse --short HEAD").trim();
    return git("status --porcelain").trim() ? `${rev}-dirty` : rev;
  } catch {
    return "unknown";
  }
})();

// Static hosts without rewrites (GitHub Pages) answer unknown paths with
// 404.html. Emitting a copy of the final index.html under that name lets a
// fresh load of a deep link (e.g. /konduit-js/wallet) boot the app, whose
// router then takes over. Hosts with an SPA fallback (nginx, `vite preview`)
// never serve it.
const spaFallback404: Plugin = {
  name: "konduit:spa-fallback-404",
  apply: "build",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") {
        this.error("index.html is missing from the bundle");
      }
      this.emitFile({
        type: "asset",
        fileName: "404.html",
        source: index.source,
      });
    },
  },
};

// https://vite.dev/config/
export default defineConfig({
  // Public path the app is served from. Defaults to "/" (dev server, `vite
  // preview`, the NixOS/nginx deployment). CI sets it for the GitHub Pages
  // build: KONDUIT_APP_BASE=/konduit-js/. Asset URLs, the router, the PWA
  // manifest (start_url, scope) and the service worker all follow it.
  base: process.env.KONDUIT_APP_BASE || "/",
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_GIT_REV__: JSON.stringify(gitRev),
  },
  resolve: {
    alias: [
      // @undecaf/barcode-detector-polyfill hard-codes a CDN import of zbar.
      // Bundle the locally installed copy instead (its zbar.wasm is emitted
      // as an asset), so the app works offline and loads no third-party code.
      {
        find: "https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.9.16/dist/main.js",
        replacement: "@undecaf/zbar-wasm",
      },
      // decimal.js-i18n's "browser" field points at a UMD build, which Vite
      // prefers over its ESM "module" build. The UMD build require()s the CJS
      // decimal.js, so the app bundled two Decimal classes and the default
      // import came out as a non-constructor at runtime. Use the ESM build so
      // it shares decimal.mjs with everything else.
      {
        find: /^decimal\.js-i18n$/,
        replacement: "decimal.js-i18n/index.mjs",
      },
    ],
  },
  build: {
    rolldownOptions: {
      onLog(level, log, handler) {
        // zbar-wasm's Emscripten loader has a Node-only branch that does
        // `await import("module")`. It never runs in the browser, and Vite
        // already stubs the import, so drop that one warning.
        if (
          log.plugin === "rolldown:vite-resolve" &&
          log.message.includes('Module "module" has been externalized') &&
          log.message.includes("@undecaf/zbar-wasm")
        )
          return;
        handler(level, log);
      },
    },
  },
  // Module workers (supported by all current browsers) so the QR scan worker
  // can use ES imports.
  worker: {
    format: "es",
  },
  plugins: [
    vue(),
    wasm(),
    spaFallback404,
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      pwaAssets: {
        disabled: false,
        config: true,
      },
      manifest: {
        name: "konduit-app",
        short_name: "konduit-app",
        description: "A Cardano to Bitcoin Lightning Pipe",
        theme_color: "#fff1f2",
      },

      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,wasm}"],
        // Only for hosts without rewrites; the worker's navigateFallback
        // already serves index.html for every in-scope navigation.
        globIgnores: ["404.html"],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },

      devOptions: {
        enabled: false,
        navigateFallback: "index.html",
        suppressWarnings: true,
        type: "module",
      },
    }),
  ],
});
