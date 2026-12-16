import { defineConfig } from "vite";
export default defineConfig({ base: process.env.STARBOX_BASE || process.env.SIMBOX_BASE || "./", build: { chunkSizeWarningLimit: 1500 } });
