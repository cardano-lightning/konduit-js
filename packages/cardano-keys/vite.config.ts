/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { resolve } from "path";
import dts from "vite-plugin-dts";

export default defineConfig({
  build: {
    target: "esnext",
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      name: "Bln",
      formats: ["es", "umd"],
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
  plugins: [dts()],
});
