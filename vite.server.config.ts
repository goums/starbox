import { defineConfig } from "vite";

export default defineConfig({
  build: {
    ssr: "server/cli.ts", outDir: "dist-server", emptyOutDir: true, target: "node20", minify: false,
    rollupOptions: { output: { format: "es", entryFileNames: "cli.mjs" } },
  },
  ssr: { noExternal: true },
});
