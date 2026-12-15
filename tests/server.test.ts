import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { createApp } from "../server/index";

const realFetch = globalThis.fetch;
const SECRET = "sk_super_secret_value_999";
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.includes("api.briq.cloud")) return new Response(JSON.stringify({ briqs: [{ id: "b1", name: "shop-api", state: "running", stack: "shop" }] }), { status: 200 });
  if (url.includes("lizard.build")) return new Response("{}", { status: 401 });
  if (url.includes("api.styne.ai")) throw new TypeError(`fetch failed for key ${SECRET}`);
  return new Response("{}", { status: 500 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const dir = mkdtempSync(join(tmpdir(), "simbox-"));
writeFileSync(join(dir, "index.html"), "<h1>hi</h1>");
const app = createApp({ env: { BRIQ_API_KEY: SECRET, LIZARD_API_KEY: SECRET, STYNE_API_KEY: SECRET }, staticDir: dir, pollSeconds: 60 });
const port = await app.listen(0, true);
after(() => app.close());

function get(path: string, headers: Record<string, string> = {}, method = "GET"): Promise<{ status: number; body: string; headers: Record<string, any> }> {
  return new Promise((ok, fail) => {
    const r = request({ host: "127.0.0.1", port, path, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let b = ""; res.on("data", (d) => (b += d)); res.on("end", () => ok({ status: res.statusCode!, body: b, headers: res.headers }));
    });
    r.on("error", fail); r.end();
  });
}

test("binds loopback only", () => { assert.equal((app.server.address() as any).address, "127.0.0.1"); });

test("fleet endpoint: normalised units, per-provider status, secrets never leave the server", async () => {
  await app.fleet.refresh();
  const r = await get("/api/fleet");
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes(SECRET), "key must not appear in any response");
  const j = JSON.parse(r.body);
  const by = Object.fromEntries(j.providers.map((p: any) => [p.id, p]));
  assert.equal(j.providers.length, 13);
  assert.equal(by.briq.state, "ok");
  assert.equal(by.briq.count, 1);
  assert.equal(by.lizard.state, "auth");
  assert.equal(by.styne.state, "network");
  assert.equal(by.boat.state, "not-configured");
  assert.equal(j.units.length, 1);
  assert.equal(j.units[0].id, "briq:b1");
});

test("static frontend served; no CORS headers; traversal and bad Host/Origin refused", async () => {
  const idx = await get("/");
  assert.equal(idx.status, 200); assert.match(idx.body, /<h1>hi<\/h1>/);
  assert.equal(idx.headers["access-control-allow-origin"], undefined);
  assert.equal((await get("/../../etc/passwd")).status === 200, false);
  assert.equal((await get("/api/fleet", { host: "evil.example" })).status, 403);
  assert.equal((await get("/api/refresh", { origin: "https://evil.example" }, "POST")).status, 403);
  assert.equal((await get("/api/refresh", {}, "POST")).status, 200);
});
