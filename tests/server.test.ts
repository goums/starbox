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
  if (url.includes("api.munito.ai")) {
    const status = new URL(url).searchParams.get("status");
    const mk = (id: string, st: string, at: number) => ({ id, status: st, vcpus: 2, memory_mib: 4096, created_at: at, ...(st === "stopped" ? { ended_at: 1765800000 } : {}) });
    const all = [mk("m1", "running", 1765800000), mk("m2", "stopped", 1765700000), mk("m3", "stopped", 1765600000), mk("m4", "paused", 1765500000)];
    return new Response(JSON.stringify({ data: status ? all.filter((x) => x.status === status) : all, has_more: false }), { status: 200 });
  }
  if (url.includes("boat.dev")) return new Response("{}", { status: 403 });
  if (url.includes("api.briq.cloud")) return new Response(JSON.stringify({ briqs: [{ id: "b1", name: "shop-api", state: "running", stack: "shop" }] }), { status: 200 });
  if (url.includes("lizard.build")) return new Response("{}", { status: 401 });
  if (url.includes("api.styne.ai")) throw new TypeError(`fetch failed for key ${SECRET}`);
  return new Response("{}", { status: 500 });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

const dir = mkdtempSync(join(tmpdir(), "starbox-"));
writeFileSync(join(dir, "index.html"), "<h1>hi</h1>");
const app = createApp({ env: { BRIQ_API_KEY: SECRET, LIZARD_API_KEY: SECRET, STYNE_API_KEY: SECRET, MUNITO_API_KEY: SECRET, BOAT_API_KEY: SECRET }, staticDir: dir, pollSeconds: 60 });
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
    assert.equal(by.boat.state, "forbidden");
  assert.match(by.boat.message, /CI-scoped/);
  assert.equal(j.units.some((u: any) => u.id === "briq:b1"), true);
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

test("stopped units are hidden by default but counted; stopped=1 reveals them (capped)", async () => {
  await app.fleet.refresh(true);
  const hidden = JSON.parse((await get("/api/fleet")).body);
  const m = hidden.providers.find((p: any) => p.id === "munito");
  assert.equal(m.state, "ok");
  assert.equal(m.count, 2, "running + paused only");
  assert.equal(m.stopped, 2); assert.equal(m.stoppedKnown, true);
  assert.equal(hidden.units.filter((u: any) => u.state === "stopped").length, 0);
  const shown = JSON.parse((await get("/api/fleet?stopped=1")).body);
  assert.equal(shown.units.filter((u: any) => u.state === "stopped").length, 2);
  assert.equal(shown.providers.find((p: any) => p.id === "munito").stoppedShown, 2);
  const recent = JSON.parse((await get("/api/fleet?recent=30")).body);
  assert.equal(recent.providers.find((p: any) => p.id === "munito").recentStopped, 0);
  assert.equal(recent.units.filter((u: any) => u.state === "stopped").length, 0, "fixture timestamps are outside recent window");
});

test("a provider without a server-side filter is listed once per cycle and stopped units are split out", async () => {
  const body = JSON.parse((await get("/api/fleet")).body);
  assert.equal(body.providers.find((p: any) => p.id === "briq").stopped, 0);
});

test("--allow-host extends the Host/Origin allowlist; default stays strict", async () => {
  const proxied = createApp({ env: {}, staticDir: dir, pollSeconds: 60, allowedHosts: ["Preview.Example.com"] });
  const p = await proxied.listen(0, true);
  after(() => proxied.close());
  const hit = (headers: Record<string, string>, method = "GET") => new Promise<number>((ok, fail) => {
    const r = request({ host: "127.0.0.1", port: p, path: "/api/fleet", method, headers }, (res) => { res.resume(); res.on("end", () => ok(res.statusCode!)); });
    r.on("error", fail); r.end();
  });
  assert.equal(await hit({ host: "preview.example.com" }), 200);
  assert.equal(await hit({ host: "preview.example.com:443" }), 200);
  assert.equal(await hit({ host: "preview.example.com", origin: "https://preview.example.com" }), 200);
  assert.equal(await hit({ host: "preview.example.com", origin: "https://evil.example" }), 403);
  assert.equal(await hit({ host: "evil.example" }), 403);
  assert.equal(await hit({ host: `127.0.0.1:${p}` }), 200);
  assert.equal((await get("/api/fleet", { host: "preview.example.com" })).status, 403);
  assert.equal((await get("/api/refresh", { origin: `https://127.0.0.1:${port}` }, "POST")).status, 403);
});
