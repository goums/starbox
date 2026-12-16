import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ENV_SPECS, PROVIDER_ORDER } from "../src/envVars";
import type { ProviderId, Unit } from "../src/types";
import type { StarboxConfig, SimboxConfig } from "../src/config";
import { ServerFleet, type FleetSnapshot, type ServerProviderStatus } from "./fleet";

export type { FleetSnapshot, ServerProviderStatus, ProviderId, Unit, StarboxConfig, SimboxConfig };
export { PROVIDER_ORDER, ENV_SPECS };

/** One provider's key: a bare token, or an object with the token and the provider's extra settings (workspaceId, projectId, orgId, project). */
export type ProviderKey = string | { key?: string; token?: string; apiKey?: string; [extra: string]: string | undefined };
/** Keys by provider id ({ boat: "…", lizard: { key: "…", projectId: "…" } }) and/or by the .env variable names (BOAT_API_KEY, LIZARD_PROJECT_ID…). */
export type FleetKeys = Partial<Record<ProviderId, ProviderKey>> & Record<string, ProviderKey | undefined>;

export interface FleetOptions {
  /** Seconds between active-sandbox polls while the handler is in use. Default 15. */
  pollSeconds?: number;
  /** Seconds between full listings that also refresh the stopped sandboxes. Default 300. */
  fullPollSeconds?: number;
  /** Reported in the snapshot's `version`. */
  version?: string;
}

/** Absolute path of the built frontend (index.html + assets/). Serve it with your own static middleware, behind your own auth. */
export const frontendDir = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");

/**
 * The built index.html with `window.STARBOX_CONFIG` injected (also aliased as `window.SIMBOX_CONFIG`) (mode defaults to "embedded"). Pass `basePath` (e.g. "/admin/simbox") to also add a
 * <base href> so assets and the default "./api" resolve under that path even when the page is opened without a trailing slash.
 */
export function indexHtml(config: StarboxConfig & { basePath?: string } = {}): string {
  return injectConfig(readFileSync(join(frontendDir, "index.html"), "utf8"), config);
}

/** The same injection on any HTML string (useful when your app serves its own copy of the built index.html). */
export function injectConfig(html: string, config: StarboxConfig & { basePath?: string } = {}): string {
  const { basePath, ...cfg } = config;
  const payload = JSON.stringify({ mode: "embedded", ...cfg }).replace(/</g, "\\u003c");
  const base = basePath ? `<base href="${basePath.replace(/\/+$/, "").replace(/[&"<>]/g, "")}/">` : "";
  return html.replace("<head>", `<head>${base}<script>window.STARBOX_CONFIG=window.SIMBOX_CONFIG=${payload}</script>`);
}

/** Normalises a keys object to the env-var shape the fleet code reads. */
export function keysToEnv(keys: FleetKeys): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(keys)) {
    if (value === undefined || value === null) continue;
    const id = PROVIDER_ORDER.find((p) => p === name);
    if (!id) { if (typeof value === "string" && value) env[name] = value; continue; }
    const spec = ENV_SPECS[id];
    if (typeof value === "string") { if (value) env[spec.key] = value; continue; }
    const token = value.key ?? value.token ?? value.apiKey;
    if (token) env[spec.key] = token;
    for (const [extra, envName] of Object.entries(spec.extra ?? {})) if (value[extra]) env[envName] = value[extra]!;
  }
  return env;
}

export interface FleetService {
  fleet: ServerFleet;
  /** Latest cached snapshot; `stopped` adds the capped list of stopped sandboxes. */
  snapshot(stopped?: boolean, opts?: { recentMinutes?: number }): FleetSnapshot;
  /** Re-list now (full = also refresh stopped sandboxes). */
  refresh(full?: boolean): Promise<void>;
  close(): void;
}

/** A polling fleet service: keeps a cached snapshot fresh while in use. Call close() on shutdown. */
export function createFleetService(keys: FleetKeys, options: FleetOptions = {}): FleetService {
  const fleet = new ServerFleet(keysToEnv(keys), Math.max(5, options.pollSeconds ?? 15), options.version ?? "embedded", Math.max(30, options.fullPollSeconds ?? 300));
  return { fleet, snapshot: (stopped = false, opts) => fleet.snapshot(stopped, opts), refresh: (full = false) => fleet.refresh(full), close: () => fleet.stop() };
}

/** Framework-agnostic one-shot: list every configured provider once and return the snapshot. No background timers. */
export async function getFleet(keys: FleetKeys, options: FleetOptions & { includeStopped?: boolean } = {}): Promise<FleetSnapshot> {
  const fleet = new ServerFleet(keysToEnv(keys), 15, options.version ?? "embedded", 300);
  await fleet.refresh(true);
  return fleet.snapshot(!!options.includeStopped);
}

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (status: number, body: unknown) => ({ status, body: JSON.stringify(body) });

function createCore(keys: FleetKeys, options: FleetOptions) {
  const service = createFleetService(keys, options);
  let started: Promise<void> | undefined;
  const ensure = () => (started ??= service.refresh(true).then(() => service.fleet.start(false), () => service.fleet.start(false)));
  async function handle(method: string, pathname: string, stopped: boolean, full: boolean, recent?: number): Promise<{ status: number; body: string } | null> {
    const last = pathname.replace(/\/+$/, "").split("/").pop();
    const opts = recent !== undefined && recent > 0 && recent <= 1440 ? { recentMinutes: recent } : undefined;
    if (last === "fleet" && (method === "GET" || method === "HEAD")) { await ensure(); return json(200, service.snapshot(stopped, opts)); }
    if (last === "refresh" && method === "POST") { await ensure(); await service.refresh(full); return json(200, service.snapshot(stopped, opts)); }
    return null;
  }
  return { service, handle };
}

export interface FleetFetchHandler { (request: Request): Promise<Response>; service: FleetService; close(): void }
export interface FleetNodeHandler { (req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void): void; service: FleetService; close(): void }

/**
 * Fetch-API handler (Hono, Next route handlers, Bun, Deno, Workers-style hosts): GET <mount>/fleet[?stopped=1] and POST <mount>/refresh[?full=1].
 * It matches on the last path segment, so it works under any mount prefix. It does NO authentication and sends NO CORS headers: put it behind your own auth.
 */
export function createFleetHandler(keys: FleetKeys, options: FleetOptions = {}): FleetFetchHandler {
  const { service, handle } = createCore(keys, options);
  const fn = (async (request: Request) => {
    const url = new URL(request.url);
    try {
      const rawRecent = Number(url.searchParams.get("recent"));
      const out = await handle(request.method, url.pathname, url.searchParams.get("stopped") === "1", url.searchParams.get("full") === "1", Number.isFinite(rawRecent) ? rawRecent : undefined);
      if (!out) return new Response("Not found", { status: 404 });
      return new Response(request.method === "HEAD" ? null : out.body, { status: out.status, headers: JSON_HEADERS });
    } catch { return new Response("Fleet error", { status: 500 }); }
  }) as FleetFetchHandler;
  fn.service = service; fn.close = () => service.close();
  return fn;
}

/** Node `(req, res, next?)` handler for Express, Fastify (via middie), Connect or plain http. Same routes and caveats as createFleetHandler; unmatched requests go to next() when given. */
export function createNodeHandler(keys: FleetKeys, options: FleetOptions = {}): FleetNodeHandler {
  const { service, handle } = createCore(keys, options);
  const fn = ((req: IncomingMessage, res: ServerResponse, next?: (err?: unknown) => void) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const rawRecent = Number(url.searchParams.get("recent"));
    handle(req.method ?? "GET", url.pathname, url.searchParams.get("stopped") === "1", url.searchParams.get("full") === "1", Number.isFinite(rawRecent) ? rawRecent : undefined).then((out) => {
      if (!out) { if (next) return next(); res.writeHead(404, { "content-type": "text/plain" }); return void res.end("Not found"); }
      res.writeHead(out.status, JSON_HEADERS); res.end(req.method === "HEAD" ? undefined : out.body);
    }, (err) => { if (next) return next(err); res.writeHead(500); res.end("Fleet error"); });
  }) as FleetNodeHandler;
  fn.service = service; fn.close = () => service.close();
  return fn;
}

export { createFeedProducer, createFeedProducerFromEnv, FeedProducer, type FeedOptions } from "./feed/producer";
export { serveFeed } from "./feed/http";
export { ALLOWED_HOSTS, ALLOWLIST } from "./feed/guard";
export { validateDocument, FORMAT as FEED_FORMAT, type FeedDocument } from "./feed/spec";
export type { FeedKeys } from "./feed/keys";
