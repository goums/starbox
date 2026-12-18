import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createFleetHandler, createNodeHandler, createFleetService, getFleet, keysToEnv, frontendDir, injectConfig } from "../server/lib";

const realFetch = globalThis.fetch;
const SECRET = "sk_embed_secret_123456";
let calls = 0;
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input);
  if (url.includes("api.briq.cloud")) { calls++; assert.equal(init?.headers?.Authorization ?? init?.headers?.authorization, `Bearer ${SECRET}`); return new Response(JSON.stringify({ briqs: [{ id: "b1", name: "shop-api", state: "running", stack: "shop" }] }), { status: 200 }); }
  return new Response("{}", { status: 500 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

test("keysToEnv accepts provider ids (string or object with extras) and raw env names", () => {
  assert.deepEqual(keysToEnv({ briq: "a", lizard: { key: "b", projectId: "p1" }, DEPOT_TOKEN: "c", orble: { token: "d", project: "pr" }, boat: "" }),
    { BRIQ_API_KEY: "a", LIZARD_API_KEY: "b", LIZARD_PROJECT_ID: "p1", DEPOT_TOKEN: "c", ORBLE_API_KEY: "d", ORBLE_PROJECT: "pr" });
});

test("getFleet lists configured providers once; secrets never appear", async () => {
  const snap = await getFleet({ briq: SECRET });
  assert.equal(snap.simbox, 1);
  assert.equal(snap.starbox, 1);
  assert.equal(snap.providers.length, 16);
  assert.equal(snap.providers.find((p) => p.id === "briq")!.state, "ok");
  assert.equal(snap.providers.find((p) => p.id === "boat")!.state, "not-configured");
  assert.equal(snap.units.length, 1);
  assert.equal(snap.units[0].id, "briq:b1");
  assert.ok(!JSON.stringify(snap).includes(SECRET));
});

test("Fetch handler: any mount prefix, cached between requests, refresh re-lists, 404 elsewhere", async () => {
  calls = 0;
  const h = createFleetHandler({ briq: SECRET }, { pollSeconds: 3600 });
  after(() => h.close());
  const r = await h(new Request("http://host/admin/simbox/api/fleet"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  const body = await r.json() as any;
  assert.equal(body.units[0].id, "briq:b1");
  const before = calls;
  await h(new Request("http://host/anything/fleet?stopped=1"));
  assert.equal(calls, before, "cached");
  assert.equal((await h(new Request("http://host/api/refresh", { method: "POST" }))).status, 200);
  assert.ok(calls > before, "refresh listed again");
  assert.equal((await h(new Request("http://host/api/other"))).status, 404);
  assert.equal((await h(new Request("http://host/api/fleet", { method: "DELETE" }))).status, 404);
});

test("Node handler works as plain http handler and calls next() when it does not match", async () => {
  const h = createNodeHandler({ briq: SECRET }, { pollSeconds: 3600 });
  after(() => h.close());
  const server = createServer((req, res) => h(req, res, () => { res.writeHead(418); res.end("next"); }));
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  after(() => server.close());
  const port = (server.address() as any).port;
  const a = await realFetch(`http://127.0.0.1:${port}/x/api/fleet`);
  assert.equal(a.status, 200);
  assert.equal(((await a.json()) as any).providers.length, 16);
  assert.equal((await realFetch(`http://127.0.0.1:${port}/other`)).status, 418);
});

test("service exposes snapshot/refresh/close and frontendDir points at the build folder", async () => {
  const s = createFleetService({ briq: SECRET });
  await s.refresh(true);
  assert.equal(s.snapshot().units.length, 1);
  s.close();
  assert.ok(frontendDir.endsWith("dist"));
  assert.ok(typeof existsSync(join(frontendDir, "index.html")) === "boolean");
});

test("injectConfig adds STARBOX_CONFIG (and the legacy SIMBOX_CONFIG alias) (embedded by default) and an optional <base>, escaping markup", () => {
  const html = injectConfig("<html><head><title>x</title></head></html>", { apiUrl: "/a/api", basePath: "/admin/simbox/", headers: { "x-k": "</script>" } });
  assert.match(html, /^<html><head><base href="\/admin\/simbox\/"><script>window\.STARBOX_CONFIG=window\.SIMBOX_CONFIG=\{"mode":"embedded","apiUrl":"\/a\/api"/);
  assert.ok(!html.includes("</script>\"") && !/<\/script>"}/.test(html));
  assert.equal(injectConfig("<head></head>", { mode: "auto" }).includes('"mode":"auto"'), true);
});
