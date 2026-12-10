/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { resolve } from "path";
import dts from "vite-plugin-dts";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  build: {
    target: "esnext",
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      name: "konduit-consumer",
      // ES only: UMD cannot express the top-level await used to init the wasm.
      formats: ["es"],
      fileName: (format) => `index.${format}.js`,
    },
    rolldownOptions: {
      external: [],
      output: {
        globals: {},
      },
    },
    outDir: "dist",
    cssCodeSplit: false,
  },
  plugins: [dts(), wasm()],
  test: {
    setupFiles: ["./test/setup.ts"],
  },
});
