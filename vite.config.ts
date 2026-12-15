import { defineConfig } from "vite";
export default defineConfig({ base: process.env.SIMBOX_BASE || "./", build: { chunkSizeWarningLimit: 1500 } });
