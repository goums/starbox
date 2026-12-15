import { createServer, type Server } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env";
import { ServerFleet } from "./fleet";
import { inspectAll } from "./inspect";

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".map": "application/json", ".woff2": "font/woff2" };

export interface AppOptions { env: Record<string, string | undefined>; staticDir?: string; pollSeconds?: number; fullPollSeconds?: number; version?: string }

/** Local-only HTTP handler: JSON fleet endpoint + static frontend. Sends NO CORS headers; checks Host to stop DNS rebinding. */
export function createApp(opts: AppOptions) {
  const fleet = new ServerFleet(opts.env, opts.pollSeconds ?? 15, opts.version ?? "0", opts.fullPollSeconds ?? 300);
  const staticDir = opts.staticDir ? resolve(opts.staticDir) : undefined;
  let port = 0;
  const handler: Parameters<typeof createServer>[1] = async (req, res) => {
    const send = (code: number, body: string | Buffer, type = "text/plain; charset=utf-8") => {
      res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
      res.end(body);
    };
    const host = (req.headers.host ?? "").toLowerCase();
    if (!new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]).has(host)) return send(403, "Forbidden host");
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) return send(403, "Forbidden origin");
    const url = new URL(req.url ?? "/", `http://${host}`);
    if (url.pathname === "/api/fleet" && req.method === "GET") return send(200, JSON.stringify(fleet.snapshot(url.searchParams.get("stopped") === "1")), "application/json");
    if (url.pathname === "/api/refresh" && req.method === "POST") { await fleet.refresh(url.searchParams.get("full") === "1"); return send(200, JSON.stringify(fleet.snapshot(url.searchParams.get("stopped") === "1")), "application/json"); }
    if (url.pathname.startsWith("/api/")) return send(404, "Not found");
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Method not allowed");
    if (!staticDir) return send(404, "No frontend build found");
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    if (rel === "" || rel.endsWith(sep)) rel = join(rel, "index.html");
    const file = resolve(staticDir, rel);
    if (file !== staticDir && !file.startsWith(staticDir + sep)) return send(403, "Forbidden");
    try {
      if (!(await stat(file)).isFile()) throw new Error("nf");
      send(200, await readFile(file), MIME[extname(file)] ?? "application/octet-stream");
    } catch { send(404, "Not found"); }
  };
  const server: Server = createServer((req, res) => { void Promise.resolve(handler(req, res)).catch(() => { try { res.writeHead(500); res.end("error"); } catch { /* closed */ } }); });
  return {
    fleet, server,
    listen(preferred: number, strict: boolean, host = "127.0.0.1"): Promise<number> {
      return new Promise((ok, fail) => {
        let p = preferred;
        const tryListen = () => {
          server.once("error", (e: NodeJS.ErrnoException) => {
            if (e.code === "EADDRINUSE" && !strict && p < preferred + 20) { p++; tryListen(); } else fail(e);
          });
          server.listen(p, host, () => { port = (server.address() as { port: number }).port; fleet.start(); ok(port); });
        };
        tryListen();
      });
    },
    close() { fleet.stop(); server.close(); },
  };
}

function openBrowser(url: string) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { const c = spawn(cmd, args, { stdio: "ignore", detached: true }); c.on("error", () => undefined); c.unref(); } catch { /* no browser available */ }
}

export async function main(argv = process.argv.slice(2)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const flag = (n: string) => argv.includes(n);
  const val = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  if (flag("--help") || flag("-h")) {
    console.log("simbox: your running sandboxes as a 3D RTS battlefield (local-first)\n\nUsage: simbox [--port N] [--env FILE] [--no-open] [--inspect]\n\n  --inspect   call each configured provider once and print the redacted shape (keys and types, no values) of its first raw list item, then exit\n\nReads API keys from ./.env (see .env.example). Binds 127.0.0.1 only; keys never reach the browser.");
    return;
  }
  const envPath = resolve(val("--env") ?? ".env");
  const fileEnv = loadEnvFile(envPath);
  const env = { ...fileEnv, ...process.env };
  if (flag("--inspect")) { await inspectAll(env); return; }
  const pkg = JSON.parse(await readFile(join(here, "..", "package.json"), "utf8").catch(() => "{}")) as { version?: string };
  const pollSeconds = Math.max(5, Number(env.SIMBOX_POLL_SECONDS) || 15);
  const fullPollSeconds = Math.max(30, Number(env.SIMBOX_FULL_POLL_SECONDS) || 300);
  const app = createApp({ env, staticDir: join(here, "..", "dist"), pollSeconds, fullPollSeconds, version: pkg.version ?? "0" });
  const explicit = val("--port") ?? env.SIMBOX_PORT;
  const port = await app.listen(explicit ? Number(explicit) : 1420, !!explicit);
  const configured = app.fleet.configuredIds();
  console.log(`\n  ⚔️  Simbox running at http://127.0.0.1:${port}  (local only, keys stay on this machine)`);
  console.log(fileEnv ? `  Keys from ${envPath}` : `  No .env found at ${envPath}: copy .env.example to .env and add keys (demo mode still works in the UI).`);
  console.log(`  Providers configured: ${configured.length ? configured.join(", ") : "none"}\n`);
  if (!flag("--no-open") && env.SIMBOX_OPEN !== "0") openBrowser(`http://127.0.0.1:${port}`);
  const quit = () => { app.close(); process.exit(0); };
  process.on("SIGINT", quit); process.on("SIGTERM", quit);
}
