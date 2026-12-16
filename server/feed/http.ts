import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { FeedProducer, Snapshot } from "./producer";

export interface Reply { status: number; headers: Record<string, string>; body?: Buffer | string }

const CORS = { "access-control-allow-origin": "*", "access-control-expose-headers": "ETag" };
const BASE = { ...CORS, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "cross-origin" };

/** Picks br, then gzip, then identity from an Accept-Encoding header (q=0 refuses a coding). */
export function pickEncoding(header: string | undefined): "br" | "gzip" | "identity" {
  const ok = new Set<string>();
  for (const part of (header ?? "").slice(0, 512).split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    if (name && !(q && Number(q.slice(2)) === 0)) ok.add(name);
  }
  return ok.has("br") ? "br" : ok.has("gzip") ? "gzip" : "identity";
}

const matches = (inm: string | undefined, tag: string) => !!inm && inm.slice(0, 1024).split(",").some((t) => { const v = t.trim().replace(/^W\//, ""); return v === "*" || v === tag; });

/** The whole HTTP surface, as a pure function of (method, path, two headers) and the producer's last snapshot. Nothing here reaches the poller. */
export function respond(producer: Pick<FeedProducer, "snapshot" | "intervalSeconds">, method: string, target: string, headers: { acceptEncoding?: string; ifNoneMatch?: string }, now = Date.now()): Reply {
  const path = target.startsWith("/") ? target.split(/[?#]/, 1)[0] : "";
  const known = path === "/feed.json" || path === "/healthz";
  if (!known) return { status: 404, headers: { ...BASE, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, body: "Not found\n" };
  if (method === "OPTIONS") return { status: 204, headers: { ...BASE, "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-allow-headers": "if-none-match", "access-control-max-age": "86400", "access-control-allow-private-network": "true", allow: "GET, HEAD, OPTIONS" } };
  if (method !== "GET" && method !== "HEAD") return { status: 405, headers: { ...BASE, allow: "GET, HEAD, OPTIONS", "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, body: "Method not allowed\n" };
  const head = method === "HEAD";
  const snap: Snapshot | undefined = producer.snapshot;
  if (path === "/healthz") {
    const age = snap ? Math.max(0, Math.round((now - snap.builtAt) / 1000)) : -1;
    const ok = !!snap && age <= Math.max(120, 4 * producer.intervalSeconds);
    return { status: ok ? 200 : 503, headers: { ...BASE, "content-type": "application/json", "cache-control": "no-store" }, body: head ? undefined : JSON.stringify(ok ? { ok: true, ageSeconds: age } : { ok: false }) };
  }
  if (!snap) return { status: 503, headers: { ...BASE, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "5" }, body: head ? undefined : "No snapshot yet\n" };
  const enc = pickEncoding(headers.acceptEncoding);
  const body = enc === "br" ? snap.br : enc === "gzip" ? snap.gzip : snap.json;
  const tag = `"${snap.tag}${enc === "identity" ? "" : `-${enc}`}"`;
  const common = { ...BASE, etag: tag, vary: "Accept-Encoding", "cache-control": `public, max-age=${producer.intervalSeconds}, stale-while-revalidate=${producer.intervalSeconds * 4}`, ...(enc === "identity" ? {} : { "content-encoding": enc }) };
  if (matches(headers.ifNoneMatch, tag)) return { status: 304, headers: common };
  return { status: 200, headers: { ...common, "content-type": "application/json; charset=utf-8", "content-length": String(body.length) }, body: head ? undefined : body };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Node handler: always answers from the last snapshot; unknown paths are 404 (it never calls next()). */
export function nodeHandler(producer: FeedProducer) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const r = respond(producer, req.method ?? "", req.url ?? "", { acceptEncoding: one(req.headers["accept-encoding"]), ifNoneMatch: one(req.headers["if-none-match"]) });
    res.writeHead(r.status, r.headers);
    res.end(r.body);
  };
}

/** Fetch-API handler (Hono, Bun, Deno, Workers-style hosts). */
export function fetchHandler(producer: FeedProducer) {
  return async (request: Request): Promise<Response> => {
    const u = new URL(request.url);
    const r = respond(producer, request.method, u.pathname, { acceptEncoding: request.headers.get("accept-encoding") ?? undefined, ifNoneMatch: request.headers.get("if-none-match") ?? undefined });
    return new Response(r.body === undefined ? null : new Uint8Array(typeof r.body === "string" ? Buffer.from(r.body) : r.body), { status: r.status, headers: r.headers });
  };
}

export interface ServeOptions { host?: string; port?: number; maxConnections?: number }

/** A hardened standalone server: small headers, no bodies, short timeouts, bounded connections. Resolves once listening. */
export function serveFeed(producer: FeedProducer, options: ServeOptions = {}): Promise<{ server: Server; port: number; close(): Promise<void> }> {
  const handle = nodeHandler(producer);
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 10_000, headersTimeout: 8_000, keepAliveTimeout: 5_000, connectionsCheckingInterval: 5_000 }, (req, res) => {
    if (Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"]) { res.writeHead(413, { connection: "close", ...BASE }); res.end(); req.destroy(); return; }
    handle(req, res);
  });
  server.timeout = 15_000;
  server.on("connection", (socket) => socket.setTimeout(15_000));
  server.maxConnections = options.maxConnections ?? 256;
  server.maxRequestsPerSocket = 1000;
  server.on("clientError", (_e, socket) => { socket.destroy(); });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 8787, options.host ?? "127.0.0.1", () => {
      const a = server.address();
      resolve({ server, port: typeof a === "object" && a ? a.port : options.port ?? 0, close: () => new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections(); }) });
    });
  });
}
