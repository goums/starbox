import { defineConfig } from "vite";

export default defineConfig({
  build: {
    ssr: true, outDir: "dist-server", emptyOutDir: true, target: "node20", minify: false,
    rollupOptions: { input: { cli: "server/cli.ts", lib: "server/lib.ts" }, output: { format: "es", entryFileNames: "[name].mjs", chunkFileNames: "chunks/[name]-[hash].mjs" } },
  },
  ssr: { noExternal: true },
});
