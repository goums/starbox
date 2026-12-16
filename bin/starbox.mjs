#!/usr/bin/env node
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const major = Number(process.versions.node.split(".")[0]);
if (major < 20) { console.error(`starbox needs Node 20+ (you have ${process.versions.node}).`); process.exit(1); }
const entry = fileURLToPath(new URL("../dist-server/cli.mjs", import.meta.url));
if (!existsSync(entry)) { console.error("starbox is not built yet. Run: npm run build (or: pnpm build)"); process.exit(1); }
await import(entry);
