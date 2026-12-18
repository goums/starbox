import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { gunzipSync, brotliDecompressSync } from "node:zlib";
import { ALLOWED_HOSTS, ALLOWLIST, GuardViolation, checkRequest, createGuardedFetch } from "../server/feed/guard";
import { DEFAULT_MAX_DELAY_SECONDS, DEFAULT_SALT_ROTATE_HOURS, createFeedProducer, createFeedProducerFromEnv, memoryClass, type FeedProducer } from "../server/feed/producer";
import { serveFeed, respond, pickEncoding } from "../server/feed/http";
import { keySetsFromEnv, keySetsFromKeys, tokenOwners } from "../server/feed/keys";
import { nameZone, parseNameZones, parseZonePatterns, zoneSelected } from "../server/feed/zonemap";
import { validateDocument, PROVIDER_IDS, STATES, type FeedDocument } from "../server/feed/spec";
import { AGE_EDGE_RANGES, opaqueId, unitEdges } from "../server/feed/anonymize";

const SALT = Buffer.alloc(32, 7);
const K = { munito: "CANARY-munito-9f3a71c2e8b4d605", munito2: "CANARY-munito-second-77ab01d93c5e", boat: "CANARY-boat-5c0e44a1f9d2873b", briq: "CANARY-briq-b81d2e07a63f9c54" };
const HOSTILE = "ACME-secret-hostname.internal 10.20.30.40 eu-west-3";
const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const min = (m: number) => Math.floor(NOW / 60000) - m;
const iso = (m: number) => new Date((Math.floor(NOW / 60000) - m) * 60000).toISOString();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Call { method: string; url: string; auth?: string }
function fakeProviders(calls: Call[], responder?: (url: URL, auth: string) => Response | undefined): typeof fetch {
  return (async (input: any, init?: any) => {
    const url = new URL(String(input));
    const auth = String(init?.headers?.authorization ?? init?.headers?.Authorization ?? "").replace(/^Bearer /, "");
    calls.push({ method: init?.method ?? "GET", url: url.toString(), auth });
    const custom = responder?.(url, auth);
    if (custom) return custom;
    if (url.hostname === "api.munito.ai") {
      const keyId = auth === K.munito2 ? "b" : "a";
      return json({ has_more: false, data: [
        { id: "shared-1", name: HOSTILE, status: "running", vcpus: 4, memory_mib: 8192, created_at: iso(10), metadata: { ci_router_env: "production" } },
        { id: `only-${keyId}`, name: HOSTILE, status: "running", vcpus: 2, memory_mib: 2048, created_at: iso(5), metadata: { ci_router_run: "run_8f31", ip: "10.20.30.40" } },
        { id: `gone-${keyId}`, name: HOSTILE, status: "stopped", vcpus: 2, memory_mib: 2048, created_at: iso(50), ended_at: Math.floor(NOW / 1000) - 600, metadata: { ci_router_env: "weird-env-name" } },
        { id: `old-${keyId}`, name: HOSTILE, status: "stopped", vcpus: 2, memory_mib: 2048, created_at: iso(500), ended_at: Math.floor(NOW / 1000) - 3 * 3600 },
      ] });
    }
    if (url.hostname === "boat.dev") return json({ error: `key ${auth} not allowed ${HOSTILE}` }, 403);
    if (url.hostname === "api.briq.cloud") return json({ briqs: [{ id: "bq-1", name: HOSTILE, state: "running", stack: "shop-stack" }] });
    return json({});
  }) as typeof fetch;
}

function decode(snap: { json: Buffer; gzip: Buffer; br: Buffer }): FeedDocument {
  const a = snap.json.toString(), b = gunzipSync(snap.gzip).toString(), c = brotliDecompressSync(snap.br).toString();
  assert.equal(a, b); assert.equal(a, c);
  return JSON.parse(a) as FeedDocument;
}

function build(keys: Parameters<typeof createFeedProducer>[0], extra: Partial<Parameters<typeof createFeedProducer>[1]> = {}, calls: Call[] = [], logs: string[] = []) {
  return createFeedProducer(keys, { salt: SALT, now: () => NOW, fetchImpl: fakeProviders(calls), log: (l) => logs.push(l), intervalSeconds: 30, ...extra });
}

// ---------- guard ----------
const tokens = tokenOwners(keySetsFromKeys({ munito: K.munito, boat: K.boat, luxor: { key: "CANARY-luxor-1234567890", workspaceId: "w1" } }));
const hdr = (t: string) => ({ headers: { Authorization: `Bearer ${t}` } });
const refused = (input: unknown, init?: unknown) => assert.throws(() => checkRequest(input, init, tokens), GuardViolation);

test("guard accepts exactly the allowlisted list calls", () => {
  assert.equal(checkRequest("https://api.munito.ai/sandboxes/v1/sandboxes?limit=100&status=running", hdr(K.munito), tokens).provider, "munito");
  assert.equal(checkRequest(new URL("https://boat.dev/api/box/v1/sandboxes"), hdr(K.boat), tokens).provider, "boat");
  assert.equal(checkRequest("https://boat.dev/api/v1/sandboxes?limit=100&cursor=abc", { headers: { Authorization: `Bearer ${K.boat}`, "X-Boat-Org": "team_1" } }, tokens).provider, "boat");
  refused("https://boat.dev/api/v1/sandboxes/bx_23456789/stop", hdr(K.boat));
  refused("https://boat.dev/api/v1/api-keys", hdr(K.boat));
  refused("https://boat.dev/api/v1/sandboxes", { method: "POST", ...hdr(K.boat), body: "{}" });
  const lux = checkRequest("https://api.luxor.ai/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes", { method: "POST", headers: { Authorization: "Bearer CANARY-luxor-1234567890", "Content-Type": "application/json" }, body: JSON.stringify({ pageSize: 100, pageToken: "", workspaceId: "w1" }) }, tokens);
  assert.equal(lux.provider, "luxor");
});

test("guard refuses every other method, host, path, header, query and body", () => {
  const ok = "https://api.munito.ai/sandboxes/v1/sandboxes";
  for (const method of ["DELETE", "PUT", "PATCH", "HEAD", "OPTIONS", "TRACE", "CONNECT"]) refused(ok, { method, ...hdr(K.munito) });
  refused("http://api.munito.ai/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://api.munito.ai:8443/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://user:pw@api.munito.ai/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes#x", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes/abc", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes/", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes/../keys", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes?limit=1;rm", hdr(K.munito));
  refused("https://api.munito.ai/sandboxes/v1/sandboxes?x=" + "a".repeat(300), hdr(K.munito));
  refused("https://evil.example/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://api.munito.ai.evil.example/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://api.munito.ai@evil.example/sandboxes/v1/sandboxes", hdr(K.munito));
  refused("https://console.munito.ai/keys", hdr(K.munito));
  refused("https://boat.dev/api/box/v1/sandboxes", hdr(K.munito));
  refused(ok, hdr("not-a-configured-key"));
  refused(ok, {});
  refused(ok, { headers: { Authorization: `Bearer ${K.munito}`, Cookie: "a=b" } });
  refused(ok, { headers: { Authorization: `Bearer ${K.munito}`, "X-Forwarded-For": "1.2.3.4" } });
  refused(ok, { headers: { Authorization: `Bearer ${K.munito}`, "x-api-key": K.munito } });
  refused(ok, { headers: { Authorization: `Bearer ${K.munito}\r\nX-Evil: 1` } });
  refused(ok, { ...hdr(K.munito), body: "{}" });
  refused(ok, { ...hdr(K.munito), redirect: "follow" });
  refused(ok, { ...hdr(K.munito), credentials: "include" });
  refused(new Request(ok), undefined);
  refused({ href: ok }, hdr(K.munito));
  refused(undefined, undefined);
  const lux = "https://api.luxor.ai/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes";
  const lh = { Authorization: "Bearer CANARY-luxor-1234567890" };
  refused(lux, { method: "POST", headers: lh });
  refused(lux, { method: "POST", headers: lh, body: "not json" });
  refused(lux, { method: "POST", headers: lh, body: "[]" });
  refused(lux, { method: "POST", headers: lh, body: JSON.stringify({ pageSize: 1, command: "rm -rf /" }) });
  refused(lux, { method: "POST", headers: lh, body: JSON.stringify({ pageSize: { a: 1 } }) });
  refused(lux, { method: "POST", headers: lh, body: JSON.stringify({ pageSize: 1, pad: "x".repeat(3000) }) });
  refused(lux.replace("ListWorkspaceSandboxes", "DeleteSandbox"), { method: "POST", headers: lh, body: "{}" });
  refused(lux, { method: "GET", headers: lh });
});

test("every allowlist entry is a list call and the host list matches the table in FEED.md", () => {
  for (const [provider, rules] of Object.entries(ALLOWLIST)) {
    assert.ok(rules.length === ({ boat: 2, avrea: 3, archil: 4 } as Record<string, number>)[provider] || rules.length === 1, provider);
    for (const r of rules) { assert.ok(/(sandboxes|briqs|machines|instances|computers|boxes|vms|ListSandboxes|ListWorkspaceSandboxes|self|organizations)$/.test(r.path), r.path); assert.ok(r.method === "GET" || r.bodyKeys); }
  }
  assert.equal(ALLOWED_HOSTS.length, 19);
  assert.ok(Object.isFrozen(ALLOWLIST));
});

test("the guarded fetch never reaches the network when refused, never follows redirects and caps responses", async () => {
  let hits = 0;
  const impl = (async () => { hits++; return new Response("x".repeat(100)); }) as typeof fetch;
  const g = createGuardedFetch({ tokens, fetchImpl: impl, maxResponseBytes: 50 });
  await assert.rejects(g("https://evil.example/", hdr(K.munito)), GuardViolation);
  await assert.rejects(g("https://api.munito.ai/sandboxes/v1/sandboxes", { method: "DELETE", ...hdr(K.munito) }), GuardViolation);
  assert.equal(hits, 0);
  await assert.rejects(g("https://api.munito.ai/sandboxes/v1/sandboxes", hdr(K.munito)), /too large/);
  assert.equal(hits, 1);
  let seen: any;
  const spy = (async (_u: any, init: any) => { seen = init; return new Response("{}"); }) as typeof fetch;
  await createGuardedFetch({ tokens, fetchImpl: spy })("https://api.munito.ai/sandboxes/v1/sandboxes", hdr(K.munito));
  assert.equal(seen.redirect, "error"); assert.equal(seen.credentials, "omit");
});

test("GuardViolation messages never contain a key", () => {
  for (const attempt of [() => checkRequest("https://evil.example/", hdr(K.munito), tokens), () => checkRequest("https://api.munito.ai/x", { headers: { Authorization: `Bearer ${K.munito}`, Cookie: K.munito } }, tokens)]) {
    try { attempt(); assert.fail("should throw"); } catch (e) { assert.ok(!String((e as Error).message).includes("CANARY")); }
  }
});

// ---------- every real adapter passes the guard ----------
test("all 16 provider adapters only make calls the guard allows (hosts, paths, methods, headers)", async () => {
  const env: Record<string, string> = {
    BOAT_API_KEY: "CANARY-b1-aaaaaaaa", MUNITO_API_KEY: "CANARY-m1-aaaaaaaa", BRIQ_API_KEY: "CANARY-q1-aaaaaaaa", INSTABOX_API_KEY: "CANARY-i1-aaaaaaaa",
    LUXOR_API_KEY: "CANARY-l1-aaaaaaaa", LUXOR_WORKSPACE_ID: "ws1", AGENTS37_API_KEY: "CANARY-a1-aaaaaaaa", RUNCLOUD_API_KEY: "CANARY-r1-aaaaaaaa",
    LIZARD_API_KEY: "CANARY-z1-aaaaaaaa", LIZARD_PROJECT_ID: "p1", CELESTO_API_KEY: "CANARY-c1-aaaaaaaa", SUPERSERVE_API_KEY: "CANARY-s1-aaaaaaaa",
    ORBLE_API_KEY: "CANARY-o1-aaaaaaaa", ORBLE_PROJECT: "op1", DEPOT_API_KEY: "CANARY-d1-aaaaaaaa", DEPOT_ORG_ID: "org1", STYNE_API_KEY: "CANARY-y1-aaaaaaaa",
    AVREA_API_KEY: "CANARY-v1-aaaaaaaa", GROUNDBOX_API_KEY: "CANARY-g1-aaaaaaaa", ARCHIL_API_KEY: "CANARY-h1-aaaaaaaa", ARCHIL_REGION: "aws-us-west-2",
  };
  const calls: Call[] = [];
  const p = createFeedProducerFromEnv(env, { salt: SALT, now: () => NOW, fetchImpl: (async (input: any, init?: any) => { calls.push({ method: init?.method ?? "GET", url: String(input) }); const u = String(input); return json(u.includes("agent37") ? { data: [] } : u.includes("archil.com") ? { success: true, data: { sandboxes: [] } } : u.includes("groundbox.dev") ? { data: [], next_cursor: null } : u.includes("avrea.com") ? (u.includes("/vms") ? { data: [], pagination: {} } : { organization_id: "org1" }) : []); }) as typeof fetch, log: () => {} });
  await p.pollNow();
  const byHost = new Map<string, Call[]>();
  for (const c of calls) { const u = new URL(c.url); byHost.set(u.hostname, [...(byHost.get(u.hostname) ?? []), c]); }
  assert.deepEqual([...byHost.keys()].sort(), ALLOWED_HOSTS.filter((h) => !/archil/.test(h) || h.includes("us-west-2")));
  for (const c of calls) { const u = new URL(c.url); assert.ok(Object.values(ALLOWLIST).flat().some((r) => r.host === u.hostname && (r.pathRegex ? r.pathRegex.test(u.pathname) : r.path === u.pathname) && r.method === c.method), `${c.method} ${u.hostname}${u.pathname}`); }
  assert.deepEqual(Object.keys(p.providersWithKeys()).sort(), [...PROVIDER_IDS].sort());
  const doc = decode(p.snapshot!);
  assert.ok(doc.providers.every((x) => x.status === "ok"), JSON.stringify(doc.providers.map((x) => [x.id, x.status])));
});

// ---------- canary ----------
test("canary: no key, hostname, IP or raw error text appears in the feed (raw, gzip, br), logs, errors or HTTP responses", async () => {
  const logs: string[] = [];
  const calls: Call[] = [];
  const p = build({ munito: [K.munito, K.munito2], boat: K.boat, briq: K.briq }, { zoneMap: "production=production,run_*=ci run" }, calls, logs);
  assert.ok(logs.some((l) => /FEED_ZONE_MAP is ignored/.test(l)));
  await p.pollNow();
  const snap = p.snapshot!;
  const sinks = [snap.json.toString("latin1"), gunzipSync(snap.gzip).toString("latin1"), brotliDecompressSync(snap.br).toString("latin1"), snap.gzip.toString("latin1"), snap.br.toString("latin1"), logs.join("\n")];
  for (const path of ["/feed.json", "/healthz", "/nope?x=" + K.munito]) for (const enc of ["br", "gzip", "identity"]) {
    const r = respond(p, "GET", path, { acceptEncoding: enc });
    sinks.push(JSON.stringify(r.headers), Buffer.isBuffer(r.body) ? r.body.toString("latin1") : String(r.body ?? ""));
  }
  const secrets = [...Object.values(K), "ACME", "secret-hostname", "10.20.30.40", "eu-west-3", "shop-stack", "run_8f31", "weird-env-name", "only-a", "shared-1", "bq-1"];
  for (const sink of sinks) for (const s of secrets) assert.ok(!sink.includes(s), `leaked ${s}`);
  assert.ok(logs.length > 0);
  assert.ok(logs.every((l) => /^feed: /.test(l)));
  assert.equal(calls.every((c) => c.auth && Object.values(K).includes(c.auth)), true);
});

test("a scrubbed log never contains a key even if a provider error carries one", async () => {
  const logs: string[] = [];
  const p = build({ munito: K.munito }, {}, [], logs);
  (p as any).log(`provider said: bad key ${K.munito}`);
  assert.ok(!logs.join("").includes(K.munito));
  const boom = createFeedProducer({ munito: K.munito }, { salt: SALT, now: () => NOW, log: (l) => logs.push(l), fetchImpl: (async () => { throw new TypeError(`connect failed for ${K.munito}`); }) as typeof fetch });
  await boom.pollNow();
  assert.ok(!logs.join("\n").includes(K.munito));
  const doc = decode(boom.snapshot!);
  assert.equal(doc.providers.find((x) => x.id === "munito")!.status, "error");
});

test("a key found inside the document makes the publish fail closed and keep the previous snapshot", async () => {
  const logs: string[] = [];
  const base = { salt: SALT, now: () => NOW, fetchImpl: fakeProviders([]), log: (l: string) => logs.push(l) };
  const ok = createFeedProducer({ munito: K.munito }, base);
  await ok.pollNow();
  const good = ok.snapshot!.tag;
  const bad = createFeedProducer({ munito: "intervalSeconds" }, base);
  await bad.pollNow();
  assert.equal(bad.snapshot, undefined, "nothing is published when the document contains a key");
  assert.ok(logs.some((l) => /publish refused/.test(l)));
  assert.equal(ok.snapshot!.tag, good);
});

// ---------- schema ----------
test("schema: the produced document validates and every field is allowlisted", async () => {
  const p = build({ munito: [K.munito, K.munito2], boat: K.boat, briq: K.briq });
  await p.pollNow();
  const doc = decode(p.snapshot!);
  validateDocument(doc);
  assert.equal(doc.format, "sandbox-activity-feed/v2");
  assert.deepEqual(Object.keys(doc).sort(), ["format", "generatedAt", "intervalSeconds", "providers", "recentMinutes", "units"]);
  assert.deepEqual(Object.keys(doc.units).sort(), ["a", "c", "e", "id", "m", "n", "p", "s"]);
  assert.equal(doc.providers.map((x) => x.id).join(), PROVIDER_IDS.join());
  const generated = Date.parse(doc.generatedAt);
  assert.ok(generated <= NOW && generated > NOW - 31_000, "generatedAt is jittered 0 to 30 s into the past");
  assert.ok(doc.units.id.every((i) => /^[A-Za-z0-9_-]{12}$/.test(i)));
});

test("schema: validateDocument rejects anything outside the format", async () => {
  const p = build({ munito: K.munito });
  await p.pollNow();
  const good = decode(p.snapshot!);
  const mut = (f: (d: any) => void) => { const d = structuredClone(good) as any; f(d); return d; };
  for (const bad of [
    mut((d) => { d.extra = 1; }), mut((d) => { d.units.name = ["x"]; }), mut((d) => { d.units.id[0] = "short"; }), mut((d) => { d.units.id[0] = "has space!!!!"; }),
    mut((d) => { d.units.s[0] = 99; }), mut((d) => { d.units.p[0] = -1; }), mut((d) => { d.units.n = 99; }), mut((d) => { d.units.m.pop(); }), mut((d) => { d.units.a[0] = 4; }), mut((d) => { d.units.e[0] = 4; }), mut((d) => { d.units.e[d.units.s.findIndex((x: number) => STATES[x] !== "stopped")] = 2; }), mut((d) => { d.units.e[d.units.s.findIndex((x: number) => STATES[x] === "stopped")] = 0; }), mut((d) => { d.units.a[0] = 1.5; }),
    mut((d) => { d.zones = ["x"]; }), mut((d) => { d.units.z = [0]; }), mut((d) => { d.units.k = [0]; }), mut((d) => { d.providers[0].error = "boom"; }),
    mut((d) => { d.providers[0].status = "great"; }), mut((d) => { d.providers.pop(); }), mut((d) => { d.format = "sandbox-activity-feed/v1"; }), mut((d) => { d.generatedAt = "yesterday"; }), mut((d) => { d.units.c[0] = 1.5; }), null, [], "x",
  ]) assert.throws(() => validateDocument(bad));
  validateDocument(good);
});

// ---------- units, dedup, zones ----------
test("units: key sets dedupe by real id, stopped units honour the recent window, unit ids are opaque", async () => {
  const p = build({ munito: [K.munito, K.munito2] });
  await p.pollNow();
  const doc = decode(p.snapshot!);
  const m = doc.providers.find((x) => x.id === "munito")!;
  assert.equal(m.live, 3, "shared-1 once + only-a + only-b");
  assert.equal(m.recent, 2, "gone-a + gone-b inside 30 min; old-* dropped");
  assert.equal(doc.units.n, 5);
  assert.equal(new Set(doc.units.id).size, 5);
  const stopped = doc.units.s.map((s, i) => [STATES[s], doc.units.e[i]] as const).filter(([s]) => s === "stopped");
  assert.equal(stopped.length, 2);
  assert.ok(stopped.every(([, e]) => e === 3 || e === 2), "stopped 10 minutes ago is the 5 to 15 min bucket (15 to 30 min only when this unit's edges are skewed down)");
  assert.ok(doc.units.id.includes(opaqueId(SALT, "munito", "shared-1")));
  const other = build({ munito: [K.munito] }, { salt: Buffer.alloc(32, 9) });
  await other.pollNow();
  const ids = new Set(decode(other.snapshot!).units.id);
  assert.ok(!doc.units.id.some((i) => ids.has(i)), "ids change with the per-process salt");
});

test("keys: env labels, comma lists, JSON, extras and dedupe", () => {
  const sets = keySetsFromEnv({ MUNITO_API_KEY: "a1,a2", MUNITO_API_KEY__PROD: "b1", LUXOR_API_KEY: "l1", LUXOR_WORKSPACE_ID: "w1", LUXOR_API_KEY__PROD: "l2", LUXOR_WORKSPACE_ID__PROD: "w2", DEPOT_TOKEN: "d1", FEED_KEYS: JSON.stringify({ munito: ["a1", { key: "c1" }], lizard: { key: "z", projectId: "p" } }) });
  const by = (p: string) => sets.filter((s) => s.provider === p).map((s) => [s.creds.token, s.creds.extra]);
  assert.deepEqual(by("munito").map((x) => x[0]), ["a1", "a2", "b1", "c1"]);
  assert.deepEqual(by("luxor"), [["l1", { workspaceId: "w1" }], ["l2", { workspaceId: "w2" }]]);
  assert.deepEqual(by("lizard"), [["z", { projectId: "p" }]]);
  assert.equal(by("depot").length, 1);
  assert.throws(() => keySetsFromEnv({ FEED_KEYS: "{oops" }), /FEED_KEYS/);
  assert.ok(!(() => { try { keySetsFromEnv({ FEED_KEYS: "{oops" + K.munito }); return ""; } catch (e) { return String((e as Error).message); } })().includes("CANARY"));
});

test("status: disabled without a key, auth when the provider rejects every key, error otherwise, last good units are kept", async () => {
  const calls: Call[] = [];
  let fail = false;
  const f = fakeProviders(calls, (url) => (fail && url.hostname === "api.munito.ai" ? json({}, 500) : undefined));
  let t = NOW;
  const p = createFeedProducer({ munito: K.munito, boat: K.boat }, { salt: SALT, now: () => t, fetchImpl: f, log: () => {} });
  await p.pollNow();
  let d = decode(p.snapshot!);
  const st = (id: string) => d.providers.find((x) => x.id === id)!.status;
  assert.equal(st("munito"), "ok"); assert.equal(st("boat"), "auth"); assert.equal(st("briq"), "disabled");
  const liveBefore = d.providers.find((x) => x.id === "munito")!.live;
  fail = true; t += 60_000;
  await p.pollNow();
  d = decode(p.snapshot!);
  assert.equal(st("munito"), "error");
  assert.equal(d.providers.find((x) => x.id === "munito")!.live, liveBefore);
  t += 31 * 60_000;
  await p.pollNow();
  t += 301_000;
  await p.pollNow();
  d = decode(p.snapshot!);
  assert.equal(d.providers.find((x) => x.id === "munito")!.live, 0, "stale units are dropped after 30 minutes without a good poll (and the removal is published within the 300 s delay window)");
});

// ---------- HTTP ----------
function call(port: number, method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<{ status: number; headers: Record<string, any>; body: Buffer }> {
  return new Promise((ok, fail) => {
    const r = request({ host: "127.0.0.1", port, method, path, headers }, (res) => { const b: Buffer[] = []; res.on("data", (d) => b.push(d)); res.on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(b) })); });
    r.on("error", fail); if (body) r.write(body); r.end();
  });
}

test("HTTP: only /feed.json and /healthz; encodings, ETag/304, CORS, and nothing from a request reaches the poller", async () => {
  const calls: Call[] = [];
  const p: FeedProducer = build({ munito: K.munito, briq: K.briq }, { now: Date.now }, calls);
  const srv = await serveFeed(p, { port: 0 });
  try {
    assert.equal((await call(srv.port, "GET", "/feed.json")).status, 503);
    assert.equal((await call(srv.port, "GET", "/healthz")).status, 503);
    await p.pollNow();
    const polled = calls.length, pollCount = p.polls;
    const raw = await call(srv.port, "GET", "/feed.json?foo=bar&x=" + K.munito);
    assert.equal(raw.status, 200);
    assert.equal(raw.headers["access-control-allow-origin"], "*");
    assert.match(String(raw.headers["cache-control"]), /^public, max-age=30, stale-while-revalidate=120$/);
    assert.equal(raw.headers.vary, "Accept-Encoding");
    assert.equal(raw.headers["x-content-type-options"], "nosniff");
    validateDocument(JSON.parse(raw.body.toString()));
    const br = await call(srv.port, "GET", "/feed.json", { "accept-encoding": "gzip, br" });
    assert.equal(br.headers["content-encoding"], "br"); assert.equal(brotliDecompressSync(br.body).toString(), raw.body.toString());
    const gz = await call(srv.port, "GET", "/feed.json", { "accept-encoding": "gzip" });
    assert.equal(gz.headers["content-encoding"], "gzip"); assert.equal(gunzipSync(gz.body).toString(), raw.body.toString());
    assert.notEqual(br.headers.etag, gz.headers.etag); assert.notEqual(raw.headers.etag, gz.headers.etag);
    const nm = await call(srv.port, "GET", "/feed.json", { "accept-encoding": "br", "if-none-match": String(br.headers.etag) });
    assert.equal(nm.status, 304); assert.equal(nm.body.length, 0); assert.equal(nm.headers.etag, br.headers.etag);
    assert.equal((await call(srv.port, "GET", "/feed.json", { "if-none-match": String(br.headers.etag) })).status, 200, "an ETag of another representation does not match");
    const head = await call(srv.port, "HEAD", "/feed.json"); assert.equal(head.status, 200); assert.equal(head.body.length, 0);
    const pre = await call(srv.port, "OPTIONS", "/feed.json"); assert.equal(pre.status, 204); assert.equal(pre.headers["access-control-allow-origin"], "*");
    const hz = await call(srv.port, "GET", "/healthz"); assert.equal(hz.status, 200); assert.deepEqual(Object.keys(JSON.parse(hz.body.toString())).sort(), ["ok"]);

    const paths = ["/", "/feed", "/feed.json/", "//feed.json", "/feed.json/../etc/passwd", "/%66eed.json", "/FEED.JSON", "/healthz/x", "/refresh", "/api/fleet", "/admin", "/.env", "/metrics", "/..%2f..%2fetc%2fpasswd", "/feed.json%00", "/feed.json;x", "http://evil.example/feed.json", "*", "", "/\\feed.json", "/" + "a".repeat(5000)];
    for (const path of paths) for (const method of ["GET", "POST", "HEAD"]) {
      try { const r = await call(srv.port, method, path); assert.equal(r.status, 404, `${method} ${path.slice(0, 40)}`); assert.ok(!r.body.toString().includes("CANARY")); } catch (e) { if ((e as any).code === "ERR_UNESCAPED_CHARACTERS") continue; throw e; }
    }
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) assert.equal((await call(srv.port, method, "/feed.json")).status, 405);
    assert.equal((await call(srv.port, "POST", "/feed.json", { "content-length": "5" }, "hello")).status, 413);
    assert.equal((await call(srv.port, "GET", "/feed.json", { "x-forwarded-host": "evil", cookie: "a=b", authorization: "Bearer " + K.munito, "accept-encoding": "x".repeat(2000) })).status, 200);
    assert.equal(calls.length, polled, "no request caused a provider call");
    assert.equal(p.polls, pollCount, "no request triggered a poll");
  } finally { await srv.close(); }
});

test("HTTP: 8 KB+ headers and many connections are cut, the server survives", async () => {
  const p = build({ munito: K.munito }, { now: Date.now });
  await p.pollNow();
  const srv = await serveFeed(p, { port: 0, maxConnections: 8 });
  try {
    await assert.rejects(call(srv.port, "GET", "/feed.json", { "x-big": "a".repeat(20_000) }));
    assert.equal((await call(srv.port, "GET", "/healthz")).status, 200);
  } finally { await srv.close(); }
});

test("pickEncoding follows Accept-Encoding", () => {
  assert.equal(pickEncoding("gzip, deflate, br"), "br"); assert.equal(pickEncoding("gzip;q=1, br;q=0"), "gzip"); assert.equal(pickEncoding(undefined), "identity"); assert.equal(pickEncoding("identity"), "identity"); assert.equal(pickEncoding("*"), "identity");
});

test("fuzz: random method/path/header combinations never produce anything but 200/304/404/405/413/503 and never touch providers", async () => {
  const calls: Call[] = [];
  const p = build({ munito: K.munito }, {}, calls);
  await p.pollNow();
  const base = calls.length;
  let seed = 12345;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const chars = "abcxyz/.%?&=#:;@ \t\\*0123456789-_~";
  const ok = new Set([200, 204, 304, 404, 405, 503]);
  for (let i = 0; i < 4000; i++) {
    const target = Array.from({ length: rnd(40) }, () => chars[rnd(chars.length)]).join("");
    const method = ["GET", "HEAD", "POST", "PUT", "OPTIONS", "DELETE", "BREW"][rnd(7)];
    const r = respond(p, method, rnd(3) === 0 ? target : "/" + target, { acceptEncoding: rnd(2) ? target : undefined, ifNoneMatch: rnd(2) ? target : undefined });
    assert.ok(ok.has(r.status), `${method} ${target} -> ${r.status}`);
    if (r.status === 200 && r.headers["content-type"]?.startsWith("text/")) assert.fail("text 200");
  }
  assert.equal(calls.length, base);
});

// ---------- review findings (Kimi k3.1 pro, round 1) ----------
test("review: a listing is bounded in calls, repeated cursors and total bytes; in-flight bytes are shared", async () => {
  const one = { tokens, maxCalls: 3 };
  const g = createGuardedFetch({ ...one, fetchImpl: (async () => new Response("{}")) as typeof fetch });
  const u = (n: number) => `https://api.munito.ai/sandboxes/v1/sandboxes?after=${n}`;
  await g(u(1), hdr(K.munito)); await g(u(2), hdr(K.munito));
  await assert.rejects(g(u(2), hdr(K.munito)), /repeated request/);
  await g(u(3), hdr(K.munito));
  await assert.rejects(g(u(4), hdr(K.munito)), /too many requests/);
  const big = createGuardedFetch({ tokens, maxBytes: 100, fetchImpl: (async () => new Response("x".repeat(60))) as typeof fetch });
  await big(u(1), hdr(K.munito));
  await assert.rejects(big(u(2), hdr(K.munito)), /listing too large/);
  const concurrent = (n: number) => Array.from({ length: n }, (_, i) => createGuardedFetch({ tokens, maxInflightBytes: 100, fetchImpl: (async () => new Response(new ReadableStream({ async start(c) { for (let k = 0; k < 3; k++) { c.enqueue(new Uint8Array(30)); await new Promise((r) => setTimeout(r, 20)); } c.close(); } }))) as typeof fetch })(u(i), hdr(K.munito)));
  const results = await Promise.allSettled(concurrent(4));
  assert.ok(results.some((r) => r.status === "rejected" && /in flight/.test(String(r.reason))), "aggregate budget enforced");
  const after = await createGuardedFetch({ tokens, fetchImpl: (async () => new Response("{}")) as typeof fetch })(u(9), hdr(K.munito));
  assert.equal(after.status, 200, "in-flight counter is released");
});

test("review: pagination loops are stopped end to end and FEED_MAX_UNITS bounds what a tracker retains", async () => {
  let n = 0;
  const calls: Call[] = [];
  const p = createFeedProducer({ briq: K.briq }, { salt: SALT, now: () => NOW, log: () => {}, maxUnits: 10, fetchImpl: fakeProviders(calls, (url) => { if (url.hostname !== "api.briq.cloud") return undefined; n++; return json({ briqs: Array.from({ length: 100 }, (_, i) => ({ id: `b${n}-${i}`, name: "x", state: "running" })), nextCursor: "same", next_cursor: "same", cursor: "same", next: "same", hasMore: true, has_more: true }); }) });
  await p.pollNow();
  assert.ok(n <= 100, `bounded calls (${n})`);
  assert.ok(decode(p.snapshot!).units.n <= 10);
});

test("review: tracker reconciliation is linear", async () => {
  let gen = 0;
  const p = createFeedProducer({ briq: K.briq }, { salt: SALT, now: () => NOW, log: () => {}, maxUnits: 50_000, fetchImpl: fakeProviders([], (url) => (url.hostname === "api.briq.cloud" ? json({ briqs: Array.from({ length: 20_000 }, (_, i) => ({ id: `g${gen}-${i}`, name: "x", state: "running" })) }) : undefined)) });
  await p.pollNow(); gen = 1;
  const t0 = Date.now();
  await p.pollNow();
  assert.ok(Date.now() - t0 < 1500, `second poll took ${Date.now() - t0} ms`);
});

test("review: the same credential for two providers is refused, short keys are refused, encoded keys are caught", async () => {
  assert.throws(() => createFeedProducer({ munito: "SHARED-SECRET-12345", boat: "SHARED-SECRET-12345" }), (e: Error) => /more than one provider/.test(e.message) && !e.message.includes("SHARED"));
  assert.throws(() => createFeedProducer({ munito: "abc" }), (e: Error) => /short/.test(e.message) && !e.message.includes("abc"));
  const key = "Secret-Key-98765";
  const p = createFeedProducer({ munito: key }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([]) });
  for (const [label, form] of [["plain", key], ["base64", Buffer.from(key).toString("base64")], ["base64url", Buffer.from(key).toString("base64url")], ["hex", Buffer.from(key).toString("hex")], ["url", encodeURIComponent(key)]] as const)
    assert.throws(() => (p as any).refuseKeys(`{"units":{"x":["pre-${form}-post"]}}`), /KeyLeakRefused/, `${label} form of a key must not publish`);
  (p as any).refuseKeys('{"units":{"n":0}}');
});

test("review: the HTTP server times out idle and non-reading sockets", async () => {
  const p = build({ munito: K.munito }, { now: Date.now });
  const srv = await serveFeed(p, { port: 0 });
  try { assert.equal(srv.server.timeout, 15_000); } finally { await srv.close(); }
});

test("avrea and archil: only the documented list routes pass the guard", () => {
  const t = tokenOwners(keySetsFromKeys({ avrea: "CANARY-avrea-1234567890", archil: "CANARY-archil-1234567890" }));
  const av = { headers: { Authorization: "Bearer CANARY-avrea-1234567890" } }, ar = { headers: { Authorization: "Bearer CANARY-archil-1234567890" } };
  for (const ok of ["https://api.avrea.com/orgs/org_1/vms?limit=100&cursor=x", "https://api.avrea.com/service-tokens/self", "https://api.avrea.com/users/me/organizations?limit=100"]) assert.equal(checkRequest(ok, av, t).provider, "avrea");
  for (const bad of ["https://api.avrea.com/orgs/org_1/vms/vm_1", "https://api.avrea.com/orgs/org_1/vms/vm_1/delete", "https://api.avrea.com/orgs/a/b/vms", "https://api.avrea.com/orgs//vms", "https://api.avrea.com/orgs/o%2F..%2Fx/vms", "https://api.avrea.com/orgs/org_1/repos", "https://api.avrea.com/service-tokens", "https://api.avrea.com/users/me"]) assert.throws(() => checkRequest(bad, av, t), GuardViolation, bad);
  assert.throws(() => checkRequest("https://api.avrea.com/orgs/org_1/vms", { method: "DELETE", ...av }, t), GuardViolation);
  assert.throws(() => checkRequest("https://api.avrea.com/orgs/org_1/vms", { method: "POST", ...av, body: "{}" }, t), GuardViolation);
  for (const host of ["control.green.us-east-1.aws.prod.archil.com", "control.green.eu-west-1.aws.prod.archil.com", "control.green.us-west-2.aws.prod.archil.com", "control.blue.us-central1.gcp.prod.archil.com"]) assert.equal(checkRequest(`https://${host}/api/sandboxes`, ar, t).provider, "archil");
  for (const bad of ["https://control.green.us-east-1.aws.prod.archil.com/api/sandboxes/abc", "https://control.green.us-east-1.aws.prod.archil.com/api/disks", "https://control.green.us-east-1.aws.prod.archil.com/api/tokens", "https://control.green.mars-1.aws.prod.archil.com/api/sandboxes", "https://api.archil.com/api/sandboxes"]) assert.throws(() => checkRequest(bad, ar, t), GuardViolation, bad);
  assert.throws(() => checkRequest("https://control.green.us-east-1.aws.prod.archil.com/api/sandboxes", { method: "DELETE", ...ar }, t), GuardViolation);
  assert.throws(() => checkRequest("https://api.avrea.com/orgs/org_1/vms", ar, t), GuardViolation, "key of another provider");
});

test("groundbox: only the documented sandbox list passes the guard", () => {
  const t = tokenOwners(keySetsFromKeys({ groundbox: "CANARY-gbx-1234567890" }));
  const g = { headers: { Authorization: "Bearer CANARY-gbx-1234567890" } };
  for (const ok of ["https://api.groundbox.dev/v1/sandboxes", "https://api.groundbox.dev/v1/sandboxes?limit=200&status=running%2Cpaused&cursor=abc"]) assert.equal(checkRequest(ok, g, t).provider, "groundbox");
  for (const bad of ["https://api.groundbox.dev/v1/sandboxes/sbx_1", "https://api.groundbox.dev/v1/sandboxes/sbx_1/exec", "https://api.groundbox.dev/v1/sandboxes/sbx_1/fork", "https://api.groundbox.dev/v1/keys", "https://api.groundbox.dev/v1/ci/runs", "https://api.groundbox.dev/v1/billing", "https://api.groundbox.dev/v1/sandboxes/../keys", "https://api.groundbox.dev/sandboxes", "https://groundbox.dev/v1/sandboxes", "http://api.groundbox.dev/v1/sandboxes", "https://api.groundbox.dev.evil.com/v1/sandboxes"]) assert.throws(() => checkRequest(bad, g, t), GuardViolation, bad);
  for (const method of ["POST", "DELETE", "PUT", "PATCH"]) assert.throws(() => checkRequest("https://api.groundbox.dev/v1/sandboxes", { method, ...g, ...(method === "POST" ? { body: "{}" } : {}) }, t), GuardViolation, method);
  assert.throws(() => checkRequest("https://api.groundbox.dev/v1/sandboxes", { headers: { Authorization: "Bearer CANARY-gbx-1234567890", "Idempotency-Key": "x" } }, t), GuardViolation);
  assert.throws(() => checkRequest("https://api.groundbox.dev/v1/sandboxes", { headers: { Authorization: "Bearer CANARY-other-1234567890" } }, t), GuardViolation, "unknown key");
});

// ---------- zone include / exclude (two deployments, shared provider accounts) ----------
function zoned(env: Record<string, string>) {
  const f = fakeProviders([], (url) => (url.hostname === "api.munito.ai" ? json({ has_more: false, data: [
    { id: "p1", status: "running", vcpus: 2, memory_mib: 2048, created_at: iso(5), metadata: { ci_router_env: "production" } },
    { id: "p2", status: "running", vcpus: 2, memory_mib: 2048, created_at: iso(5), metadata: { ci_router_env: "prod" } },
    { id: "s1", status: "running", vcpus: 2, memory_mib: 2048, created_at: iso(5), metadata: { ci_router_env: "staging" } },
    { id: "s2", status: "paused", vcpus: 2, memory_mib: 2048, created_at: iso(5), metadata: { ci_router_run: "run_77" } },
    { id: "u1", status: "running", vcpus: 2, memory_mib: 2048, created_at: iso(5) },
    { id: "g1", status: "stopped", vcpus: 2, memory_mib: 2048, created_at: iso(50), ended_at: Math.floor(NOW / 1000) - 600, metadata: { ci_router_env: "production" } },
  ] }) : undefined));
  return createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, ...env }, { salt: SALT, now: () => NOW, fetchImpl: f, log: () => {} });
}
const counts = (d: FeedDocument) => { const m = d.providers.find((x) => x.id === "munito")!; return [m.live, m.recent, d.units.n]; };

test("zone filter: include/exclude on the RAW zone, before mapping, applied to live and recently stopped units", async () => {
  const all = zoned({}); await all.pollNow();
  assert.deepEqual(counts(decode(all.snapshot!)), [5, 1, 6]);
  const prod = zoned({ FEED_ZONE_INCLUDE: "production,prod" }); await prod.pollNow();
  assert.deepEqual(counts(decode(prod.snapshot!)), [2, 1, 3]);
  const stg = zoned({ FEED_ZONE_EXCLUDE: "production,prod" }); await stg.pollNow();
  assert.deepEqual(counts(decode(stg.snapshot!)), [3, 0, 3]);
  const [a, b] = [decode(prod.snapshot!), decode(stg.snapshot!)];
  assert.ok(!a.units.id.some((i) => b.units.id.includes(i)), "the two deployments publish disjoint units");
  assert.equal(a.units.n + b.units.n, 6, "together they cover everything");
  const globs = zoned({ FEED_ZONE_INCLUDE: "run_*,stag*" }); await globs.pollNow();
  assert.equal(decode(globs.snapshot!).units.n, 2);
  const none = zoned({ FEED_ZONE_INCLUDE: "unassigned" }); await none.pollNow();
  assert.equal(decode(none.snapshot!).units.n, 1);
  const both = zoned({ FEED_ZONE_INCLUDE: "*", FEED_ZONE_EXCLUDE: "unassigned,production" }); await both.pollNow();
  assert.equal(decode(both.snapshot!).units.n, 3);
  const mapped = zoned({ FEED_ZONE_INCLUDE: "production", FEED_ZONE_MAP: "production=Live" }); await mapped.pollNow();
  assert.equal(decode(mapped.snapshot!).units.n, 2, "the filter sees the raw value; FEED_ZONE_MAP no longer publishes anything");
  assert.ok(!("zones" in decode(mapped.snapshot!)));
});

test("groundbox: ci-router's hyphenated metadata splits the two deployments of one account internally; names, ids, repos and the environment never reach the feed", async () => {
  const rows = [
    { id: "sbx_prodRun0001", status: "running", cpus: 2, memory_gb: 4, disk_gb: 20, created_at: iso(5), stopped_at: null, metadata: { "ci-router-env": "production", "ci-router-run": "SECRET-RUN-NAME" }, checkout: { repo: "secret-org/secret-repo", ref: null, path: "/w", push: false, status: "ready", error: null } },
    { id: "sbx_stagRun0001", status: "paused", cpus: 4, memory_gb: 8, disk_gb: 20, created_at: iso(5), stopped_at: null, metadata: { "ci-router-env": "staging", "ci-router-run": "stg-run" } },
    { id: "sbx_gone0000001", status: "stopped", cpus: 2, memory_gb: 4, disk_gb: 20, created_at: iso(50), stopped_at: new Date(NOW - 600_000).toISOString(), stop_reason: "timeout", metadata: { "ci-router-env": "production" } },
  ];
  const make = (env: Record<string, string>) => createFeedProducerFromEnv({ GROUNDBOX_API_KEY: "CANARY-gbx-aaaaaaaa", ...env }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], (url) => (url.hostname === "api.groundbox.dev" ? json({ data: rows, next_cursor: null }) : undefined)) });
  const all = make({}); await all.pollNow();
  const d = decode(all.snapshot!);
  const g = d.providers.find((x) => x.id === "groundbox")!;
  assert.deepEqual([g.status, g.live, g.recent], ["ok", 2, 1]);
  assert.ok(!all.snapshot!.json.toString().match(/SECRET|sbx_|stg-run|gbx|production|staging|ci-router|secret-org/));
  const prod = make({ FEED_ZONE_INCLUDE: "production,prod" }); await prod.pollNow();
  const stg = make({ FEED_ZONE_EXCLUDE: "production,prod" }); await stg.pollNow();
  assert.deepEqual([decode(prod.snapshot!).units.n, decode(stg.snapshot!).units.n], [2, 1]);
});

test("zone filter: JSON arrays, whitespace and bad input", () => {
  assert.deepEqual(parseZonePatterns('["a*", " b "]'), ["a*", "b"]); assert.deepEqual(parseZonePatterns(" a , ,b "), ["a", "b"]); assert.deepEqual(parseZonePatterns(undefined), []);
  assert.throws(() => parseZonePatterns("[oops")); assert.throws(() => parseZonePatterns("[1]")); assert.throws(() => parseZonePatterns("x".repeat(200)));
  assert.equal(zoneSelected(["a"], [], undefined), false); assert.equal(zoneSelected([], ["a*"], "abc"), false); assert.equal(zoneSelected([], [], undefined), true);
});

test("zone filter: FEED_MAX_UNITS applies after the filter", async () => {
  const p = zoned({ FEED_ZONE_INCLUDE: "production,prod", FEED_MAX_UNITS: "2" }); await p.pollNow();
  assert.equal(decode(p.snapshot!).units.n, 2);
});

test("zone from name: units without a zone get a raw zone from their name, then the include/exclude split partitions them; names are never published", async () => {
  const f = fakeProviders([], (url) => {
    if (url.hostname === "api.avrea.com") return json(url.pathname.endsWith("/vms") ? { pagination: {}, data: [
      { customer_vm_id: "a1", display_name: "ci-router-prd-aaa111", state: "RUNNING", cpu_count: 2, memory_mb: 4096, created_at: iso(5) },
      { customer_vm_id: "a2", display_name: "ci-router-stg-bbb222", state: "RUNNING", cpu_count: 2, memory_mb: 4096, created_at: iso(5) },
      { customer_vm_id: "a3", display_name: "scratch-box", state: "PAUSED", cpu_count: 2, memory_mb: 4096, created_at: iso(5) },
      { customer_vm_id: "a4", display_name: "ci-router-prd-ccc333", state: "RUNNING", cpu_count: 2, memory_mb: 4096, created_at: iso(5), repository_full_name: "acme/other" },
    ] } : { organization_id: "org1" });
    return undefined;
  });
  const mk = (env: Record<string, string>) => createFeedProducerFromEnv({ AVREA_API_KEY: "CANARY-avrea-abcdefgh", FEED_ZONE_FROM_NAME: "ci-router-prd-*=production,ci-router-stg-*=staging", ...env }, { salt: SALT, now: () => NOW, fetchImpl: f, log: () => {} });
  const prod = mk({ FEED_ZONE_INCLUDE: "production,prod" }), stg = mk({ FEED_ZONE_EXCLUDE: "production,prod" });
  await prod.pollNow(); await stg.pollNow();
  const [a, b] = [decode(prod.snapshot!), decode(stg.snapshot!)];
  assert.equal(a.units.n, 1, "only the prd-named unit without its own zone");
  assert.equal(b.units.n, 3, "staging, scratch and the unit that has its own repo zone");
  assert.ok(!a.units.id.some((i) => b.units.id.includes(i)));
  const text = [a, b].map((d) => JSON.stringify(d)).join("");
  for (const secret of ["ci-router", "aaa111", "bbb222", "acme/other", "scratch-box"]) assert.ok(!text.includes(secret), secret);
  assert.throws(() => parseNameZones("noequals")); assert.throws(() => parseNameZones("{bad"));
  assert.equal(nameZone(parseNameZones("a-*=x"), "a-1"), "x"); assert.equal(nameZone(parseNameZones("a-*=x"), "b-1"), undefined);
});

test("review 2: the cap never hides units that the filter would publish (production first, staging second, cap 1)", async () => {
  const f = fakeProviders([], (url) => (url.hostname === "api.munito.ai" ? json({ has_more: false, data: [
    { id: "p", status: "running", created_at: iso(5), metadata: { ci_router_env: "production" } },
    { id: "s", status: "running", created_at: iso(5), metadata: { ci_router_env: "staging" } },
  ] }) : undefined));
  const mk = (o: Record<string, string>) => createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, FEED_MAX_UNITS: "1", ...o }, { salt: SALT, now: () => NOW, fetchImpl: f, log: () => {} });
  const a = mk({ FEED_ZONE_INCLUDE: "production" }), b = mk({ FEED_ZONE_EXCLUDE: "production" });
  await a.pollNow(); await b.pollNow();
  assert.equal(decode(a.snapshot!).units.n + decode(b.snapshot!).units.n, 2, "the union covers every unit");
});

test("review 2: the literal 'unassigned' selects only units WITHOUT a zone, not a provider zone that is called unassigned", () => {
  assert.equal(zoneSelected(["unassigned"], [], undefined), true); assert.equal(zoneSelected(["unassigned"], [], "  "), true);
  assert.equal(zoneSelected(["unassigned"], [], "unassigned"), false);
  assert.equal(zoneSelected([], ["unassigned"], "unassigned"), true, "a real zone with that name is not excluded by the sentinel");
  assert.equal(zoneSelected([], ["unassigned"], undefined), false);
  assert.equal(zoneSelected(["*"], [], undefined), true); assert.equal(zoneSelected(["un*"], [], "unassigned"), true);
});

// ---------- format v2: what is published, and what is not ----------
const munitoRows = (rows: unknown[]) => (url: URL) => (url.hostname === "api.munito.ai" ? json({ has_more: false, data: rows }) : undefined);
const row = (id: string, m: Record<string, unknown> = {}) => ({ id, name: `${HOSTILE}-${id}`, status: "running", vcpus: 2, memory_mib: 4096, created_at: iso(10), metadata: { ci_router_env: "production", ci_router_run: `run-${id}`, repo: "secret-org/secret-repo", user: "alice@example.com", job: "deploy-prod" }, ...m });

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { out.push(k); strings(v, out); }
  return out;
}

test("privacy audit: the only strings in a v2 document are fixed words, provider ids, statuses and opaque unit ids", async () => {
  const rows = Array.from({ length: 40 }, (_, i) => row(`u${i}`, { status: i % 5 === 0 ? "stopped" : "running", ...(i % 5 === 0 ? { ended_at: Math.floor(NOW / 1000) - 120 } : {}) }));
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, BRIQ_API_KEY: K.briq, BOAT_API_KEY: K.boat }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows(rows)) });
  await p.pollNow();
  const doc = decode(p.snapshot!);
  assert.ok(doc.units.n >= 40);
  const fixed = new Set<string>(["format", "generatedAt", "intervalSeconds", "recentMinutes", "providers", "units", "id", "status", "live", "recent", "at", "n", "p", "s", "c", "m", "a", "e", doc.format, doc.generatedAt, ...PROVIDER_IDS, "ok", "auth", "error", "disabled"]);
  const ids = new Set(doc.units.id);
  const stray = strings(doc).filter((s) => !fixed.has(s) && !ids.has(s));
  assert.deepEqual(stray, [], "no string outside the fixed vocabulary and the unit ids");
  assert.ok(doc.units.id.every((i) => /^[A-Za-z0-9_-]{12}$/.test(i)));
  for (const key of ["p", "s", "c", "m", "a", "e"] as const) assert.ok(doc.units[key].every((v) => typeof v === "number"), key);
  const text = p.snapshot!.json.toString();
  for (const secret of ["secret", "alice", "deploy", "production", "run-u", "ACME", "hostname", "10.20"]) assert.ok(!text.includes(secret), secret);
  assert.ok(!("zones" in doc) && !("z" in doc.units) && !("k" in doc.units));
});

test("privacy: unit timing is a coarse bucket with per-unit skewed edges, never an exact minute", async () => {
  const mk = (ageMin: number, n: number, extra: Record<string, unknown> = {}) => Array.from({ length: n }, (_, i) => row(`age${ageMin}-${i}`, { created_at: iso(ageMin), ...extra }));
  const rows = [...mk(1, 30), ...mk(10, 30), ...mk(60, 30), ...mk(300, 30), ...mk(5, 400)];
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows(rows)) });
  await p.pollNow();
  const doc = decode(p.snapshot!);
  const bucketsOf = (age: number, n: number) => new Set(Array.from({ length: n }, (_, i) => doc.units.a[doc.units.id.indexOf(opaqueId(SALT, "munito", `age${age}-${i}`))]));
  assert.deepEqual([...bucketsOf(1, 30)], [0]); assert.deepEqual([...bucketsOf(10, 30)], [1]); assert.deepEqual([...bucketsOf(300, 30)], [3]);
  assert.ok([...bucketsOf(60, 30)].every((b) => b === 2 || b === 3), "an hour is bucket 2, or 3 where this unit's own 2 h edge is below an hour");
  assert.deepEqual([...bucketsOf(5, 400)].sort(), [0, 1], "units exactly on a bucket edge land on both sides, so a bucket change does not mark an exact start");
  assert.ok(doc.units.a.every((a) => a >= 0 && a <= 3) && doc.units.e.every((e) => e === 0));
  const text = p.snapshot!.json.toString();
  for (const exact of [String(Math.floor(NOW / 60000)), String(Math.floor(NOW / 60000) - 10), "29"]) assert.ok(!text.includes(`[${exact}`) && !text.includes(`,${exact},`), `no minute timestamps (${exact})`);
});

test("privacy: stopped units carry only a bucket (about under 5, 5 to 15, 15 to 30 minutes) and are never published past the window", async () => {
  const stoppedAgo = (m: number, i: number) => row(`stop${m}-${i}`, { status: "stopped", ended_at: Math.floor(NOW / 1000) - m * 60 });
  const ages = [1, 12, 25, 45];
  const rows = ages.flatMap((m) => Array.from({ length: 40 }, (_, i) => stoppedAgo(m, i)));
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows(rows)) });
  await p.pollNow();
  const doc = decode(p.snapshot!);
  const at = (m: number) => new Set(Array.from({ length: 40 }, (_, i) => doc.units.e[doc.units.id.indexOf(opaqueId(SALT, "munito", `stop${m}-${i}`))] ?? -1));
  assert.deepEqual([...at(1)], [1]);
  assert.deepEqual([...at(12)].sort(), [2, 3], "12 minutes ago sits between this unit's own 2nd and 3rd edge, which differ per unit");
  assert.ok([...at(25)].every((e) => e === 3 || e === -1), "25 minutes ago is bucket 3 or already past this unit's last edge");
  assert.ok([...at(45)].every((e) => e === -1), "45 minutes ago is outside the 30 minute window");
  assert.ok(doc.units.id.every((_, i) => doc.units.e[i] > 0 && doc.units.s[i] === STATES.indexOf("stopped")));
});

test("privacy: two bucket crossings cannot be combined to recover a start or stop time (the estimator that broke the first design)", async () => {
  const t5: number[] = [], t30: number[] = [];
  const errors: number[] = [];
  for (let epoch = 0; epoch < 40; epoch++) {
    const salt = Buffer.alloc(32, 100 + epoch);
    const cross = (edgeIndex: number) => {
      const edges = unitEdges(salt, "munito|probe", "age", AGE_EDGE_RANGES);
      return edges[edgeIndex] * 60_000;
    };
    const c5 = cross(0), c30 = cross(1);
    t5.push(c5); t30.push(c30);
    const estimate = c5 - 0.2 * (c30 - c5);
    errors.push(Math.abs(estimate));
  }
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
  assert.ok(mean > 60_000, `mean error of the two-crossing estimator is ${Math.round(mean / 1000)} s; it must stay above a minute`);
  assert.ok(new Set(t5.map((t) => Math.round(t / 1000))).size > 30 && new Set(t30.map((t) => Math.round(t / 1000))).size > 30, "edges are drawn independently per unit");
  const same = unitEdges(Buffer.alloc(32, 1), "a", "age", AGE_EDGE_RANGES);
  assert.deepEqual(unitEdges(Buffer.alloc(32, 1), "a", "age", AGE_EDGE_RANGES), same, "stable within a salt period");
  assert.notDeepEqual(unitEdges(Buffer.alloc(32, 2), "a", "age", AGE_EDGE_RANGES), same, "redrawn with a new salt");
  assert.ok(same.every((e, i) => i === 0 || e > same[i - 1]), "edges stay ordered");
});

test("privacy: memory is published as a class (whole GB, half GB under 1 GB), so a custom size does not fingerprint a runner", () => {
  assert.equal(memoryClass(6666 / 1024), 7); assert.equal(memoryClass(0.4), 0.5); assert.equal(memoryClass(0.2), 0.5); assert.equal(memoryClass(0), 0); assert.equal(memoryClass(8.1), 8); assert.equal(memoryClass(1e9), 65536); assert.equal(memoryClass(NaN), 0); assert.equal(memoryClass(Infinity), 65536); assert.equal(memoryClass(-3), 0);
});

test("privacy: the delay window is configurable (FEED_MAX_DELAY_SECONDS), capped at 10 minutes, and 0 disables it", async () => {
  let t = NOW;
  let rows: unknown[] = [row("old")];
  const mk = (extra: Record<string, string>) => createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, ...extra }, { salt: SALT, now: () => t, log: () => {}, fetchImpl: fakeProviders([], (url) => munitoRows(rows)(url)) });
  const none = mk({ FEED_MAX_DELAY_SECONDS: "0" }), wide = mk({ FEED_MAX_DELAY_SECONDS: "100000" });
  await none.pollNow(); await wide.pollNow();
  rows = [row("old"), ...Array.from({ length: 30 }, (_, i) => row(`d${i}`))];
  t = NOW + 1000; await none.pollNow(); await wide.pollNow();
  assert.equal(decode(none.snapshot!).units.n, 31, "no delay: everything shows at the next poll");
  assert.ok(decode(wide.snapshot!).units.n < 31, "a wide window still hides some of them");
  t = NOW + 601_000; await wide.pollNow();
  assert.equal(decode(wide.snapshot!).units.n, 31, "all shown within the 600 s cap");
});

test("privacy: appearing, changing and disappearing are each delayed by 0 to 60 s per unit (the first poll after a start is not)", async () => {
  let t = NOW;
  let rows: unknown[] = [row("old")];
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, FEED_MAX_DELAY_SECONDS: "60" }, { salt: SALT, now: () => t, log: () => {}, intervalSeconds: 10, fetchImpl: fakeProviders([], (url) => munitoRows(rows)(url)) });
  await p.pollNow();
  assert.equal(decode(p.snapshot!).units.n, 1, "the first poll publishes what exists");
  const added = Array.from({ length: 40 }, (_, i) => row(`new${i}`));
  rows = [row("old"), ...added];
  const seenAt = new Map<string, number>();
  for (let s = 0; s <= 70; s += 5) {
    t = NOW + s * 1000;
    await p.pollNow();
    const ids = new Set(decode(p.snapshot!).units.id);
    for (let i = 0; i < 40; i++) if (ids.has(opaqueId(SALT, "munito", `new${i}`)) && !seenAt.has(`new${i}`)) seenAt.set(`new${i}`, s);
  }
  assert.equal(seenAt.size, 40, "everything appears within 60 s (plus one poll step)");
  const times = [...seenAt.values()];
  assert.ok(Math.max(...times) <= 65 && Math.min(...times) < 20 && Math.max(...times) > 40, `delays are spread out: ${times.sort((a, b) => a - b).join(",")}`);
  assert.ok(times.filter((x) => x === 0).length < 40, "not everything appears at once");
  const before = decode(p.snapshot!);
  rows = [row("old", { status: "paused" }), ...added];
  t = NOW + 71_000; await p.pollNow();
  assert.equal(before.units.s[before.units.id.indexOf(opaqueId(SALT, "munito", "old"))], STATES.indexOf("running"));
  t = NOW + 140_000; await p.pollNow();
  const after = decode(p.snapshot!);
  assert.equal(after.units.s[after.units.id.indexOf(opaqueId(SALT, "munito", "old"))], STATES.indexOf("sleeping"), "the state change shows up within a minute");
  rows = [];
  t = NOW + 150_000; await p.pollNow();
  t = NOW + 215_000; await p.pollNow();
  const gone = decode(p.snapshot!);
  assert.ok(gone.units.s.every((s) => s === STATES.indexOf("stopped")) || gone.units.n === 0, "vanished units are shown as stopped (we saw them stop), none stays live");
});

test("privacy: ids are re-salted at least every 24 hours and on restart, and the jitter and buckets re-draw with them", async () => {
  let t = NOW;
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => t, log: () => {}, fetchImpl: fakeProviders([], munitoRows([row("a"), row("b")])) });
  await p.pollNow();
  const first = decode(p.snapshot!).units.id;
  t += 23 * 3_600_000; await p.pollNow();
  assert.deepEqual(decode(p.snapshot!).units.id, first, "stable inside the rotation period");
  t += 2 * 3_600_000; await p.pollNow();
  const next = decode(p.snapshot!).units.id;
  assert.ok(next.every((i) => !first.includes(i)), "new ids after 24 hours");
  t += 25 * 3_600_000; await p.pollNow();
  assert.ok(decode(p.snapshot!).units.id.every((i) => !next.includes(i) && !first.includes(i)));
  const fast = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => t, log: () => {}, saltRotateHours: 1, fetchImpl: fakeProviders([], munitoRows([row("a")])) });
  await fast.pollNow(); const f1 = decode(fast.snapshot!).units.id[0];
  t += 3_700_000; await fast.pollNow();
  assert.notEqual(decode(fast.snapshot!).units.id[0], f1, "a shorter period is honoured");
  const slow = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => t, log: () => {}, saltRotateHours: 1000, fetchImpl: fakeProviders([], munitoRows([row("a")])) });
  await slow.pollNow(); const s1 = decode(slow.snapshot!).units.id[0];
  t += 25 * 3_600_000; await slow.pollNow();
  assert.notEqual(decode(slow.snapshot!).units.id[0], s1, "the period is capped at 24 hours");
  const restart = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { log: () => {}, fetchImpl: fakeProviders([], munitoRows([row("a")])) });
  const restart2 = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { log: () => {}, fetchImpl: fakeProviders([], munitoRows([row("a")])) });
  await restart.pollNow(); await restart2.pollNow();
  assert.notEqual(decode(restart.snapshot!).units.id[0], decode(restart2.snapshot!).units.id[0], "a new process draws a new random salt");
});

test("privacy: generatedAt is jittered into the past and different snapshots do not share a rounding", async () => {
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows([row("a")])) });
  const seen = new Set<string>();
  for (let i = 0; i < 25; i++) { await p.pollNow(); const g = decode(p.snapshot!).generatedAt; seen.add(g); const d = NOW - Date.parse(g); assert.ok(d >= 0 && d <= 30_000, `${d}`); }
  assert.ok(seen.size > 5, "the jitter varies from snapshot to snapshot");
});

test("privacy: units are listed in opaque-id order, so the document order says nothing about creation, listing or stop order", async () => {
  const rows = Array.from({ length: 60 }, (_, i) => row(`o${String(i).padStart(2, "0")}`, { created_at: iso(10 + i) }));
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows(rows)) });
  await p.pollNow();
  const ids = decode(p.snapshot!).units.id;
  assert.deepEqual([...ids], [...ids].sort());
  const reversed = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => NOW, log: () => {}, fetchImpl: fakeProviders([], munitoRows([...rows].reverse())) });
  await reversed.pollNow();
  assert.deepEqual(decode(reversed.snapshot!).units.id, ids, "the same units in a different provider order give the same document order");
});

test("privacy defaults: a deployment that sets nothing gets the safe values (5 minute delay, 24 hour salt, 30 minute stopped window, no zones)", async () => {
  assert.equal(DEFAULT_MAX_DELAY_SECONDS, 300); assert.equal(DEFAULT_SALT_ROTATE_HOURS, 24);
  let t = NOW;
  let rows: unknown[] = [row("old")];
  const p = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito }, { salt: SALT, now: () => t, log: () => {}, fetchImpl: fakeProviders([], (url) => munitoRows(rows)(url)) });
  await p.pollNow();
  assert.equal(p.recentMinutes, 30);
  rows = [row("old"), ...Array.from({ length: 60 }, (_, i) => row(`def${i}`))];
  const shownAt = (s: number) => { t = NOW + s * 1000; return p.pollNow().then(() => decode(p.snapshot!).units.n - 1); };
  await shownAt(1);
  assert.ok(await shownAt(60) < 60, "after 60 s some of the new units are still hidden (the default window is 300 s)");
  assert.ok(await shownAt(150) < 60, "and after 150 s");
  assert.equal(await shownAt(302), 60, "everything is shown once 300 s have passed");
  const first = decode(p.snapshot!).units.id;
  t = NOW + 25 * 3_600_000; await p.pollNow();
  assert.ok(decode(p.snapshot!).units.id.every((i) => !first.includes(i)), "the salt rotated within a day");
  const huge = createFeedProducerFromEnv({ MUNITO_API_KEY: K.munito, FEED_MAX_DELAY_SECONDS: "99999", FEED_RECENT_MINUTES: "999", FEED_SALT_ROTATE_HOURS: "9999" }, { log: () => {}, fetchImpl: fakeProviders([]) });
  assert.equal(huge.recentMinutes, 30, "the stopped window cannot be raised past 30 minutes");
});
