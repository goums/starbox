import type { ProviderId } from "../../src/types";

/** The ONLY provider calls the feed producer can make: list endpoints, per provider. Everything else is refused before the network. */
export interface Rule { method: "GET" | "POST"; host: string; path: string; /** when set, matches the path instead of `path` (which is then only documentation) */ pathRegex?: RegExp; bodyKeys?: readonly string[] }

export const ALLOWLIST: Readonly<Record<ProviderId, readonly Rule[]>> = Object.freeze({
  boat: [{ method: "GET", host: "boat.dev", path: "/api/v1/sandboxes" }, { method: "GET", host: "boat.dev", path: "/api/box/v1/sandboxes" }],
  munito: [{ method: "GET", host: "api.munito.ai", path: "/sandboxes/v1/sandboxes" }],
  briq: [{ method: "GET", host: "api.briq.cloud", path: "/v1/briqs" }],
  instabox: [{ method: "GET", host: "api.instabox.sh", path: "/v1/machines" }],
  luxor: [{ method: "POST", host: "api.luxor.ai", path: "/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes", bodyKeys: ["pageSize", "pageToken", "workspaceId"] }],
  agents37: [{ method: "GET", host: "api.agent37.com", path: "/v1/instances" }],
  runcloud: [{ method: "GET", host: "api.run.cloud", path: "/run-cloud/sandboxes" }],
  lizard: [{ method: "GET", host: "lizard.build", path: "/api/sandboxes" }],
  celesto: [{ method: "GET", host: "api.celesto.ai", path: "/v1/computers" }],
  superserve: [{ method: "GET", host: "api.superserve.ai", path: "/sandboxes" }],
  orble: [{ method: "GET", host: "orble.tech", path: "/v1/boxes" }],
  depot: [{ method: "POST", host: "api.depot.dev", path: "/depot.sandbox.v1.SandboxService/ListSandboxes", bodyKeys: ["pageSize", "pageToken"] }],
  styne: [{ method: "GET", host: "api.styne.ai", path: "/v1/vms" }],
  avrea: [
    { method: "GET", host: "api.avrea.com", path: "/service-tokens/self" },
    { method: "GET", host: "api.avrea.com", path: "/users/me/organizations" },
    { method: "GET", host: "api.avrea.com", path: "/orgs/{org_id}/vms", pathRegex: /^\/orgs\/[A-Za-z0-9_-]{1,80}\/vms$/ },
  ],
  groundbox: [{ method: "GET", host: "api.groundbox.dev", path: "/v1/sandboxes" }],
  archil: [
    { method: "GET", host: "control.green.us-east-1.aws.prod.archil.com", path: "/api/sandboxes" },
    { method: "GET", host: "control.green.eu-west-1.aws.prod.archil.com", path: "/api/sandboxes" },
    { method: "GET", host: "control.green.us-west-2.aws.prod.archil.com", path: "/api/sandboxes" },
    { method: "GET", host: "control.blue.us-central1.gcp.prod.archil.com", path: "/api/sandboxes" },
  ],
});

export const ALLOWED_HOSTS: readonly string[] = [...new Set(Object.values(ALLOWLIST).flatMap((rules) => rules.map((r) => r.host)))].sort();

const HEADERS = new Set(["authorization", "x-api-key", "content-type", "accept", "x-project-id", "x-depot-org", "orble-project", "x-boat-org"]);
const QUERY = /^[A-Za-z0-9_=&.%:+,-]*$/;
export const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
export const MAX_INFLIGHT_BYTES = 96 * 1024 * 1024;
export const MAX_CALLS_PER_LIST = 100;
export const MAX_BYTES_PER_LIST = 48 * 1024 * 1024;
let inflight = 0;
const MAX_BODY_BYTES = 2048;

export class GuardViolation extends Error {
  constructor(reason: string) { super(`blocked provider request: ${reason}`); this.name = "GuardViolation"; }
}

export interface GuardOptions {
  /** token -> providers that own it (built from the configured keys). */
  tokens: ReadonlyMap<string, readonly ProviderId[]>;
  fetchImpl?: typeof fetch;
  maxResponseBytes?: number;
  /** Per-list-operation budget: at most `calls` requests and `bytes` of response, no request repeated (a repeated cursor). Defaults apply when omitted. */
  maxCalls?: number; maxBytes?: number; maxInflightBytes?: number;
}

function headerList(h: unknown): Array<[string, string]> {
  if (h === undefined || h === null) return [];
  if (h instanceof Headers) return [...h.entries()];
  if (Array.isArray(h)) return h.map((p) => [String(p[0]), String(p[1])]);
  if (typeof h === "object") return Object.entries(h as Record<string, unknown>).map(([k, v]) => [k, String(v)]);
  throw new GuardViolation("headers");
}

/** Validates one request against ALLOWLIST and returns the provider whose rule matched. Throws GuardViolation; never includes secrets in the message. */
export function checkRequest(input: unknown, init: unknown, tokens: ReadonlyMap<string, readonly ProviderId[]>): { url: URL; provider: ProviderId; rule: Rule; method: string; headers: Array<[string, string]>; body?: string } {
  if (typeof input !== "string" && !(input instanceof URL)) throw new GuardViolation("request must be a URL");
  let url: URL;
  try { url = new URL(String(input)); } catch { throw new GuardViolation("bad URL"); }
  if (url.protocol !== "https:") throw new GuardViolation("https only");
  if (url.username || url.password) throw new GuardViolation("credentials in URL");
  if (url.port && url.port !== "443") throw new GuardViolation("port");
  if (url.hash) throw new GuardViolation("fragment");
  const query = url.search.slice(1);
  if (query.length > 256 || !QUERY.test(query)) throw new GuardViolation("query");

  const opts = (init ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(opts)) if (!["method", "headers", "body", "signal"].includes(k)) throw new GuardViolation(`option ${k}`);
  const method = String(opts.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") throw new GuardViolation("method");

  const headers = headerList(opts.headers);
  let token: string | undefined;
  for (const [name, value] of headers) {
    const n = name.toLowerCase();
    if (!HEADERS.has(n)) throw new GuardViolation(`header ${n}`);
    if (/[\r\n\0]/.test(value) || value.length > 4096) throw new GuardViolation("header value");
    if (n === "authorization" || n === "x-api-key") {
      if (token !== undefined) throw new GuardViolation("several credentials");
      token = n === "authorization" ? value.replace(/^Bearer\s+/i, "") : value;
    }
  }
  const owners = token === undefined ? undefined : tokens.get(token);
  if (!owners?.length) throw new GuardViolation("unknown credential");

  const matches = owners.map((provider) => ({ provider, rule: ALLOWLIST[provider].find((r) => r.method === method && r.host === url.hostname && (r.pathRegex ? r.pathRegex.test(url.pathname) : r.path === url.pathname)) })).find((m) => m.rule);
  if (!matches?.rule) throw new GuardViolation("host/path/method not allowed for this credential");
  const { provider, rule } = matches;

  let body: string | undefined;
  if (method === "GET") {
    if (opts.body !== undefined && opts.body !== null) throw new GuardViolation("body on GET");
  } else {
    if (typeof opts.body !== "string" || opts.body.length > MAX_BODY_BYTES) throw new GuardViolation("body");
    let parsed: unknown;
    try { parsed = JSON.parse(opts.body); } catch { throw new GuardViolation("body is not JSON"); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new GuardViolation("body shape");
    for (const [k, v] of Object.entries(parsed)) {
      if (!rule.bodyKeys?.includes(k)) throw new GuardViolation(`body key ${k}`);
      if (typeof v !== "string" && typeof v !== "number") throw new GuardViolation("body value");
    }
    body = opts.body;
  }
  return { url, provider, rule, method, headers, body };
}

/** One fetch wrapper for every provider call: allowlisted (method, host, path) bound to the key's provider, no redirects, capped responses. */
export function createGuardedFetch(options: GuardOptions): typeof fetch {
  const real = options.fetchImpl ?? globalThis.fetch;
  const cap = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  const maxCalls = options.maxCalls ?? MAX_CALLS_PER_LIST, maxBytes = options.maxBytes ?? MAX_BYTES_PER_LIST, maxInflight = options.maxInflightBytes ?? MAX_INFLIGHT_BYTES;
  const seen = new Set<string>();
  let used = 0;
  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const ok = checkRequest(input, init, options.tokens);
    const signature = `${ok.method} ${ok.url.href} ${ok.body ?? ""}`;
    if (seen.has(signature)) throw new GuardViolation("repeated request (pagination loop)");
    if (seen.size >= maxCalls) throw new GuardViolation("too many requests for one listing");
    seen.add(signature);
    const res = await real(ok.url.toString(), { method: ok.method, headers: Object.fromEntries(ok.headers), body: ok.body, signal: (init as RequestInit | undefined)?.signal, redirect: "error", credentials: "omit", cache: "no-store" });
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > cap) { void res.body?.cancel(); throw new GuardViolation("response too large"); }
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      if (reader) for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength; inflight += value.byteLength; used += value.byteLength;
        if (size > cap) { void reader.cancel(); throw new GuardViolation("response too large"); }
        if (used > maxBytes) { void reader.cancel(); throw new GuardViolation("listing too large"); }
        if (inflight > maxInflight) { void reader.cancel(); throw new GuardViolation("too many bytes in flight"); }
        chunks.push(value);
      }
    } finally { inflight -= size; }
    return new Response(chunks.length ? Buffer.concat(chunks) : null, { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
  }) as typeof fetch;
}
