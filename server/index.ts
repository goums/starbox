import { createServer, type Server } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env";
import { ServerFleet } from "./fleet";
import { inspectAll } from "./inspect";

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".map": "application/json", ".woff2": "font/woff2" };

export interface AppOptions { env: Record<string, string | undefined>; staticDir?: string; pollSeconds?: number; fullPollSeconds?: number; version?: string; allowedHosts?: string[] }

/** Local-first HTTP handler: JSON fleet endpoint + static frontend. Sends NO CORS headers; checks Host to stop DNS rebinding (loopback only unless allowedHosts is set). */
/** STARBOX_<name>, falling back to the legacy SIMBOX_<name>. */
const pick = (env: Record<string, string | undefined>, name: string) => env[`STARBOX_${name}`] ?? env[`SIMBOX_${name}`];

export function createApp(opts: AppOptions) {
  const fleet = new ServerFleet(opts.env, opts.pollSeconds ?? 15, opts.version ?? "0", opts.fullPollSeconds ?? 300);
  const staticDir = opts.staticDir ? resolve(opts.staticDir) : undefined;
  let port = 0;
  const extraHosts = new Set((opts.allowedHosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean));
  const hostAllowed = (host: string) => {
    if (new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]).has(host)) return true;
    return extraHosts.has(host) || extraHosts.has(host.replace(/:\d+$/, ""));
  };
  const handler: Parameters<typeof createServer>[1] = async (req, res) => {
    const send = (code: number, body: string | Buffer, type = "text/plain; charset=utf-8") => {
      res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
      res.end(body);
    };
    const host = (req.headers.host ?? "").toLowerCase();
    if (!hostAllowed(host)) return send(403, "Forbidden host");
    const origin = req.headers.origin;
    if (origin && origin.toLowerCase() !== `http://${host}` && !(extraHosts.size && origin.toLowerCase() === `https://${host}`)) return send(403, "Forbidden origin");
    const url = new URL(req.url ?? "/", `http://${host}`);
    const recentValue = Number(url.searchParams.get("recent"));
    const recent = Number.isFinite(recentValue) && recentValue > 0 && recentValue <= 1440 ? { recentMinutes: recentValue } : undefined;
    if (url.pathname === "/api/fleet" && req.method === "GET") return send(200, JSON.stringify(fleet.snapshot(url.searchParams.get("stopped") === "1", recent)), "application/json");
    if (url.pathname === "/api/refresh" && req.method === "POST") { await fleet.refresh(url.searchParams.get("full") === "1"); return send(200, JSON.stringify(fleet.snapshot(url.searchParams.get("stopped") === "1", recent)), "application/json"); }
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
    console.log("starbox: your running sandboxes as a 3D RTS fleet in space (local-first)\n\nUsage: starbox [--port N] [--env FILE] [--no-open] [--inspect] [--allow-host HOST]... [--host ADDR]\n\n  --allow-host HOST  also accept this Host/Origin (repeatable; or STARBOX_ALLOWED_HOSTS=a,b) so Simbox can sit behind a reverse proxy\n  --host ADDR        bind address (default 127.0.0.1); a non-loopback address needs --allow-host\n  --inspect-zones  like --inspect, plus each provider's zone names (id-like segments masked) with the field that produced them\n  --inspect   call each configured provider once and print the redacted shape (keys and types, no values) of its first raw list item, then exit\n\nReads API keys from ./.env (see .env.example). Binds 127.0.0.1 unless --host and --allow-host are both given; keys never reach the browser.");
    return;
  }
  const envPath = resolve(val("--env") ?? ".env");
  const fileEnv = loadEnvFile(envPath);
  const env = { ...fileEnv, ...process.env };
  if (flag("--inspect") || flag("--inspect-zones")) { await inspectAll(env, console.log, { zones: flag("--inspect-zones") }); return; }
  const pkg = JSON.parse(await readFile(join(here, "..", "package.json"), "utf8").catch(() => "{}")) as { version?: string };
  const pollSeconds = Math.max(5, Number(pick(env, "POLL_SECONDS")) || 15);
  const fullPollSeconds = Math.max(30, Number(pick(env, "FULL_POLL_SECONDS")) || 300);
  const allowedHosts = [...argv.flatMap((a, i) => (a === "--allow-host" && argv[i + 1] ? [argv[i + 1]] : [])), ...(pick(env, "ALLOWED_HOSTS") ?? "").split(",")].map((h) => h.trim().toLowerCase()).filter(Boolean);
  const bindHost = val("--host") ?? pick(env, "HOST") ?? "127.0.0.1";
  const loopback = bindHost === "127.0.0.1" || bindHost === "localhost" || bindHost === "::1";
  if (!loopback && !allowedHosts.length) { console.error(`simbox: --host ${bindHost} exposes the server beyond this machine, so it also needs --allow-host <public hostname> (or STARBOX_ALLOWED_HOSTS). Refusing to start.`); process.exit(1); }
  const app = createApp({ env, staticDir: join(here, "..", "dist"), pollSeconds, fullPollSeconds, version: pkg.version ?? "0", allowedHosts });
  const explicit = val("--port") ?? pick(env, "PORT");
  const port = await app.listen(explicit ? Number(explicit) : 1420, !!explicit, bindHost);
  const configured = app.fleet.configuredIds();
  console.log(`\n  ⚔️  Starbox running at http://127.0.0.1:${port}  (${loopback ? "local only" : `bound to ${bindHost}, accepting Host ${allowedHosts.join(", ")}`}, keys stay on this machine)`);
  if (!loopback) console.log("  WARNING: no login screen. Anyone who can reach this address sees your fleet (not your keys). Keep the proxy private.");
  console.log(fileEnv ? `  Keys from ${envPath}` : `  No .env found at ${envPath}: copy .env.example to .env and add keys (demo mode still works in the UI).`);
  console.log(`  Providers configured: ${configured.length ? configured.join(", ") : "none"}\n`);
  if (!flag("--no-open") && pick(env, "OPEN") !== "0") openBrowser(`http://127.0.0.1:${port}`);
  const quit = () => { app.close(); process.exit(0); };
  process.on("SIGINT", quit); process.on("SIGTERM", quit);
}
