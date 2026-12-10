import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import wasm from "vite-plugin-wasm";

// https://vite.dev/config/
export default defineConfig({
  // Public path the app is served from. Defaults to "/" (dev server, `vite
  // preview`, the NixOS/nginx deployment). The GitHub Pages build sets
  // KONDUIT_APP_BASE=/konduit-js/. Asset URLs, the router, the PWA manifest
  // (start_url, scope) and the service worker all follow it.
  base: process.env.KONDUIT_APP_BASE || "/",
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
