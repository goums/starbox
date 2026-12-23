import { test } from "node:test";
import assert from "node:assert/strict";
import { ADAPTERS } from "../src/adapters";
import { ProviderError, type ProviderId, type Unit } from "../src/types";

interface Call { url: string; method: string; headers: Record<string, string>; body?: any }
function stub(pages: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  let i = 0;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    calls.push({ url: String(input), method: init?.method ?? "GET", headers, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const p = pages[Math.min(i++, pages.length - 1)];
    return new Response(JSON.stringify(p.body), { status: p.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

type Case = { id: ProviderId; pages: unknown[]; extra?: Record<string, string>; auth: [string, string]; url: RegExp; expect: Partial<Unit>; count: number; check?: (calls: Call[]) => void };

const sb = { created: "2026-12-14T10:00:00Z" };
const cases: Case[] = [
  { id: "boat", url: /^https:\/\/boat\.dev\/api\/v1\/sandboxes\?limit=100/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ sandboxes: [{ id: "sbx_1", name: "api-build", state: "running", vcpu: 4, memoryGB: 8, labels: { project: "api", team: "core" }, orgId: "org1" }], pageInfo: { hasMore: true, nextCursor: "c2" } },
            { sandboxes: [{ id: "sbx_2", name: "idle", state: "archived", vcpu: 2, memoryGB: 4 }], pageInfo: { hasMore: false } }],
    expect: { id: "boat:sbx_1", name: "api-build", state: "running", vcpu: 4, memGb: 8, project: "api", projectSource: "label:project" },
    check: (c) => assert.match(c[1].url, /cursor=c2/) },
  { id: "munito", url: /^https:\/\/api\.munito\.ai\/sandboxes\/v1\/sandboxes\?limit=100/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ object: "list", data: [{ id: "sbx_1", object: "sandbox", status: "running", template: "ubuntu", size: "medium", vcpus: 2, memory_mib: 4096, disk_gib: 20, cpu_kind: "shared", internet: true, persistent: false, metadata: { ci_router_env: "prod-ci", ci_router_run: "run-77" }, created_at: 1765800000, started_at: 1765800005, expires_at: 1765803600, ended_at: null, end_reason: null, public_ports: [], ssh_keys: [], hostname: null, networks: [] }], has_more: true },
            { object: "list", data: [{ id: "sbx_2", status: "stopped", vcpus: 1, memory_mib: 2048 }], has_more: false }],
    expect: { id: "munito:sbx_1", name: "run-77", state: "running", vcpu: 2, memGb: 4, diskGb: 20, project: "prod-ci", projectSource: "metadata.ci_router_env", createdAt: "2025-12-15T12:00:00.000Z" },
    check: (c) => assert.match(c[1].url, /after=sbx_1/) },
  { id: "briq", url: /^https:\/\/api\.briq\.cloud\/v1\/briqs/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ briqs: [{ id: "b1", name: "shop-api", state: "sleeping", stack: "shop" }], nextCursor: "n1" }, { briqs: [{ id: "b2", name: "x", state: "running" }] }],
    expect: { id: "briq:b1", state: "sleeping", project: "shop" }, check: (c) => assert.match(c[1].url, /cursor=n1/) },
  { id: "instabox", url: /^https:\/\/api\.instabox\.sh\/v1\/machines/, auth: ["authorization", "Bearer KEY"], count: 1,
    pages: [[{ id: "m_1", state: "running", metadata: { repo: "goums/simbox" } }]],
    expect: { id: "instabox:m_1", state: "running", project: "goums/simbox" } },
  { id: "luxor", url: /^https:\/\/api\.luxor\.ai\/tenki\.sandbox\.v1\.SandboxService\/ListWorkspaceSandboxes$/, auth: ["authorization", "Bearer KEY"], count: 2, extra: { workspaceId: "ws1" },
    pages: [{ sessions: [{ id: "x1", name: "ci-runner", state: "RUNNING", cpuCores: 4, memoryMb: 8192, diskSizeGb: 50, workspaceId: "ws1", tags: ["ci"] }], nextPageToken: "p2" }, { sessions: [{ id: "x2", state: "PAUSED" }] }],
    expect: { id: "luxor:x1", state: "running", vcpu: 4, memGb: 8, diskGb: 50 },
    check: (c) => { assert.equal(c[0].method, "POST"); assert.equal(c[0].body.workspaceId, "ws1"); assert.equal(c[1].body.pageToken, "p2"); } },
  { id: "agents37", url: /^https:\/\/api\.agent37\.com\/v1\/instances$/, auth: ["authorization", "Bearer KEY"], count: 1,
    pages: [{ data: [{ id: "i1", name: "agent", status: "sleeping", resources: { cpu: 2, memory: 4, disk: 20 }, region: "us-east", created: 1765800000, template: "claude-box", metadata: { owner: "me" } }] }],
    expect: { id: "agents37:i1", state: "sleeping", vcpu: 2, memGb: 4, diskGb: 20, region: "us-east", project: "claude-box" } },
  { id: "runcloud", url: /^https:\/\/api\.run\.cloud\/run-cloud\/sandboxes\?limit=200/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ items: [{ id: "r1", org_id: "o", name: "job", image: "node:22", size_class: "m", milli_cpu: 2000, mem_mb: 4096, disk_mb: 10240, state: "running", host_id: "h", idle_pause_seconds: 60, timeout_seconds: 600, created_at: "2026-12-14T00:00:00Z", last_active_at: null, state_changed_at: "2026-12-14T00:00:01Z", destroyed_at: null, fleet_group: "ci-fleet", tags: { project: "web" } }], nextCursor: "z" },
            { items: [{ id: "r2", state: "destroyed", destroyed_at: "2026-12-14T01:00:00Z", milli_cpu: 125, mem_mb: 512 }], nextCursor: null }],
    expect: { id: "runcloud:r1", state: "running", vcpu: 2, memGb: 4, diskGb: 10, project: "web", projectSource: "tags.project", createdAt: "2026-12-14T00:00:00Z" }, check: (c) => assert.match(c[1].url, /cursor=z/) },
  { id: "lizard", url: /^https:\/\/lizard\.build\/api\/sandboxes$/, auth: ["authorization", "Bearer KEY"], count: 2, extra: { projectId: "p9" },
    pages: [{ sandboxes: [{ sandboxId: "l1", id: "l1", template: "node-22", status: "running", region: "fra", cpus: 2, memoryMb: 4096, size: "small", startedAt: "2026-12-14T00:00:00Z", endAt: null, expiresAt: "2026-12-14T01:00:00Z", guestIp: "10.0.0.2", onTimeout: "kill", idleTimeoutMs: 600000 },
                              { sandboxId: "l2", template: "node-22", status: "paused", size: "mini" }] }],
    expect: { id: "lizard:l1", state: "running", vcpu: 2, memGb: 4, region: "fra", project: "node-22", projectSource: "template" },
    check: (c) => assert.equal(c[0].headers["x-project-id"], "p9") },
  { id: "celesto", url: /^https:\/\/api\.celesto\.ai\/v1\/computers$/, auth: ["authorization", "Bearer KEY"], count: 1,
    pages: [[{ id: "c1", name: "box", status: "restorable", vcpus: 4, ram_mb: 8192, disk_size_mb: 51200, template_id: "ubuntu" }]],
    expect: { id: "celesto:c1", state: "sleeping", vcpu: 4, memGb: 8, diskGb: 50, project: "ubuntu" } },
  { id: "superserve", url: /^https:\/\/api\.superserve\.ai\/sandboxes\?limit=200&offset=0$/, auth: ["x-api-key", "KEY"], count: 1,
    pages: [[{ id: "ss1", name: "n", status: "active", created_at: sb.created, metadata: { project: "agents" } }]],
    expect: { id: "superserve:ss1", state: "running", project: "agents" } },
  { id: "orble", url: /^https:\/\/orble\.tech\/v1\/boxes$/, auth: ["authorization", "Bearer KEY"], count: 2, extra: { project: "proj" },
    pages: [[{ project: "cr-prod", name: "box-1", hostname: "box-1.orble.tech", state: "running", desktop: false, vcpus: 4, mem_mib: 8192, disk_gib: 64, ipv6: "::1", host_key: "k", spent_micros: 1200, created_at: "2026-12-14T00:00:00Z", last_active_at: "2026-12-15T00:00:00Z" }, { name: "box-2", state: "sleeping", project: "" }]],
    expect: { providerId: "box-1", state: "running", vcpu: 4, memGb: 8, diskGb: 64, project: "cr-prod", projectSource: "project" }, check: (c) => assert.equal(c[0].headers["orble-project"], "proj") },
  { id: "depot", url: /^https:\/\/api\.depot\.dev\/depot\.sandbox\.v1\.SandboxService\/ListSandboxes$/, auth: ["authorization", "Bearer KEY"], count: 2, extra: { orgId: "org9" },
    pages: [{ sandboxes: [{ sandboxId: "d1", name: "build", status: "running", resources: { vcpus: 4, memoryMb: 16384, diskGb: 100 }, organizationId: "org9" }], nextPageToken: "t" }, { sandboxes: [{ sandboxId: "d2", status: "finished" }] }],
    expect: { id: "depot:d1", state: "running", vcpu: 4, memGb: 16, diskGb: 100 },
    check: (c) => { assert.equal(c[0].headers["x-depot-org"], "org9"); assert.equal(c[1].body.pageToken, "t"); } },
  { id: "styne", url: /^https:\/\/api\.styne\.ai\/v1\/vms/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ data: [{ id: "v1", state: "running", region: "iad", vcpus: 2, memory_mib: 4096, created_at: sb.created, metadata: { project: "ci" } }], has_more: true, next_cursor: "k" }, { data: [{ id: "v2", state: "paused" }], has_more: false }],
    expect: { id: "styne:v1", state: "running", vcpu: 2, memGb: 4, region: "iad", project: "ci" }, check: (c) => assert.match(c[1].url, /cursor=k/) },
  { id: "avrea", url: /^https:\/\/api\.avrea\.com\/orgs\/org_1\/vms\?limit=100$/, auth: ["authorization", "Bearer KEY"], count: 3, extra: { orgId: "org_1" },
    pages: [{ data: [{ customer_vm_id: "vm_1", display_name: "dev", state: "RUNNING", cpu_count: 4, memory_mb: 8192, disk_gb: 64, os_type: "linux", architecture: "x86_64", created_at: sb.created, repository_full_name: "acme/api" }, { customer_vm_id: "vm_2", display_name: "idle", state: "PAUSED", cpu_count: 2, memory_mb: 4096 }], pagination: { next_cursor: "c2" } },
            { data: [{ customer_vm_id: "vm_3", state: "FAILED", stopped_at: sb.created }], pagination: { next_cursor: null } }],
    expect: { id: "avrea:vm_1", name: "dev", state: "running", vcpu: 4, memGb: 8, diskGb: 64, project: "acme/api", projectSource: "repo" },
    check: (c) => assert.match(c[1].url, /cursor=c2/) },
  { id: "archil", url: /^https:\/\/control\.green\.eu-west-1\.aws\.prod\.archil\.com\/api\/sandboxes$/, auth: ["authorization", "Bearer KEY"], count: 3, extra: { region: "aws-eu-west-1" },
    pages: [{ success: true, data: { sandboxes: [{ sandbox_id: "11111111-1111-4111-8111-111111111111", name: "agent-work", status: "running", vcpu_count: 2, mem_size_mib: 2048, created_at: sb.created, base_image: "ubuntu:24.04", platform: "amd64" }, { sandbox_id: "22222222-2222-4222-8222-222222222222", name: "p", status: "paused", vcpu_count: 1, mem_size_mib: 512 }, { sandbox_id: "33333333-3333-4333-8333-333333333333", name: "s", status: "exited", finished_at: sb.created }] } }],
    expect: { name: "agent-work", state: "running", vcpu: 2, memGb: 2, createdAt: sb.created } },
  { id: "groundbox", url: /^https:\/\/api\.groundbox\.dev\/v1\/sandboxes\?limit=200$/, auth: ["authorization", "Bearer KEY"], count: 3,
    pages: [{ data: [{ id: "sbx_AbCd1234", status: "running", cpus: 4, memory_gb: 16, disk_gb: 40, created_at: sb.created, started_at: sb.created, stopped_at: null, metadata: { "ci-router-env": "staging", "ci-router-run": "run-9" }, template: { id: "tpl_1", name: "node-22", version: 2 }, checkout: { repo: "acme/api", ref: "main", path: "/work", push: false, status: "ready", error: null }, start: "warm", cost_micros: 1200 },
                      { id: "sbx_EfGh5678", status: "paused", cpus: 2, memory_gb: 8, disk_gb: 20, created_at: sb.created, metadata: {} }], next_cursor: "cur_2" },
            { data: [{ id: "sbx_IjKl9012", status: "stopped", cpus: 1, memory_gb: 2, created_at: sb.created, stopped_at: "2026-12-18T10:00:00Z", stop_reason: "timeout", metadata: {} }], next_cursor: null }],
    expect: { id: "groundbox:sbx_AbCd1234", providerId: "sbx_AbCd1234", name: "run-9", state: "running", vcpu: 4, memGb: 16, diskGb: 40, createdAt: sb.created, project: "staging", projectSource: "metadata.ci_router_env" },
    check: (c) => assert.match(c[1].url, /cursor=cur_2/) },
];

for (const c of cases) {
  test(`${c.id}: request shape, pagination and field mapping`, async () => {
    const calls = stub(c.pages.map((body) => ({ body })));
    const units = await ADAPTERS[c.id].list({ token: "KEY", extra: c.extra });
    assert.equal(units.length, c.count);
    assert.match(calls[0].url, c.url);
    assert.equal(calls[0].headers[c.auth[0]], c.auth[1]);
    for (const [k, v] of Object.entries(c.expect)) assert.equal((units[0] as any)[k], v, `${c.id}.${k}`);
    assert.equal(units[0].provider, c.id);
    assert.ok(units.every((u) => u.id.startsWith(c.id + ":")));
    c.check?.(calls);
  });

  test(`${c.id}: 401 maps to auth, network failure maps to cors/network, 500 maps to http`, async () => {
    stub([{ status: 401, body: { error: "unauthorized" } }]);
    await assert.rejects(ADAPTERS[c.id].list({ token: "KEY" }), (e: ProviderError) => e instanceof ProviderError && e.kind === "auth");
    globalThis.fetch = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch;
    await assert.rejects(ADAPTERS[c.id].list({ token: "KEY" }), (e: ProviderError) => e instanceof ProviderError && (e.kind === "cors" || e.kind === "network"));
    stub([{ status: 500, body: {} }]);
    await assert.rejects(ADAPTERS[c.id].list({ token: "KEY" }), (e: ProviderError) => e instanceof ProviderError && e.kind === "http");
  });
}

test("munito: a 404 (what an unknown key returns) is reported as an auth problem", async () => {
  stub([{ status: 404, body: { title: "Not Found" } }]);
  await assert.rejects(ADAPTERS.munito.list({ token: "KEY" }), (e: ProviderError) => e.kind === "auth");
});

test("states are always normalised to the known vocabulary", async () => {
  const ok = new Set(["running", "sleeping", "deploying", "stopping", "stopped", "error"]);
  for (const c of cases) {
    stub(c.pages.map((body) => ({ body })));
    for (const u of await ADAPTERS[c.id].list({ token: "KEY", extra: c.extra })) assert.ok(ok.has(u.state), `${c.id}: ${u.state}`);
  }
});

test("munito: activeOnly asks the API for each non-stopped status separately", async () => {
  const calls = stub([{ body: { data: [{ id: "a", status: "running" }], has_more: false } }]);
  await ADAPTERS.munito.list({ token: "KEY" }, undefined, { activeOnly: true });
  assert.deepEqual(calls.map((c) => new URL(c.url).searchParams.get("status")), ["running", "paused", "pending", "failed"]);
  const all = stub([{ body: { data: [], has_more: false } }]);
  await ADAPTERS.munito.list({ token: "KEY" });
  assert.equal(new URL(all[0].url).searchParams.get("status"), null);
});

test("runcloud: activeOnly filters server-side by state; wire snake_case and camelCase both map", async () => {
  const calls = stub([{ body: { items: [{ id: "a", state: "running", milliCpu: 4000, memMb: 8192 }] } }]);
  const units = await ADAPTERS.runcloud.list({ token: "KEY" }, undefined, { activeOnly: true });
  assert.deepEqual(calls.map((c) => new URL(c.url).searchParams.get("state")), ["running", "paused"]);
  assert.equal(units[0].vcpu, 4); assert.equal(units[0].memGb, 8);
});

test("zero or missing sizes are never reported as 0 (scene falls back to a default unit)", async () => {
  stub([{ body: { items: [{ id: "a", state: "running", milli_cpu: 0, mem_mb: 0 }] } }]);
  const [u] = await ADAPTERS.runcloud.list({ token: "KEY" });
  assert.equal(u.vcpu, undefined); assert.equal(u.memGb, undefined);
  stub([{ body: [{ name: "o", state: "running", vcpus: 0, mem_mib: 0 }] }]);
  const [o] = await ADAPTERS.orble.list({ token: "KEY" });
  assert.equal(o.vcpu, undefined); assert.equal(o.memGb, undefined);
});

test("boat: 403 says the key may be CI-scoped", async () => {
  stub([{ status: 403, body: { error: "forbidden" } }, { status: 403, body: { error: "forbidden" } }]);
  await assert.rejects(ADAPTERS.boat.list({ token: "KEY" }), (e: ProviderError) => e.status === 403 && /not allowed to list sandboxes \(CI-scoped key\?\)/.test(e.message));
});

test("boat: falls back to the legacy route on 403, sends X-Boat-Org, maps stoppedAt and environment", async () => {
  const calls = stub([{ status: 403, body: { error: "api_key_action_forbidden" } }, { body: { sandboxes: [{ id: "bx_a", name: "ci", state: "archived", type: "default", vcpu: 4, memoryGB: 8, stoppedAt: "2026-12-16T10:00:00Z", environment: "base", createdAt: "2026-12-16T09:00:00Z" }, { id: "bx_b", state: "provisioning" }], pageInfo: { hasMore: false } } }]);
  const units = await ADAPTERS.boat.list({ token: "KEY", extra: { org: "team_1" } });
  assert.match(calls[0].url, /^https:\/\/boat\.dev\/api\/v1\/sandboxes/); assert.match(calls[1].url, /^https:\/\/boat\.dev\/api\/box\/v1\/sandboxes/);
  assert.equal(JSON.stringify(calls[0].headers).includes("team_1"), true);
  assert.equal(units[0].state, "stopped"); assert.equal(units[0].stoppedAt, "2026-12-16T10:00:00Z"); assert.equal(units[0].project, "base"); assert.equal(units[0].projectSource, "environment");
  assert.equal(units[1].state, "deploying");
});

test("groundbox: every status maps into the known vocabulary; stopped units carry stoppedAt; the repo checkout is the zone when no metadata names one", async () => {
  const statuses = ["queued", "starting", "running", "pausing", "paused", "resuming", "shutting_down", "shut_down", "stopping", "stopped", "failed", "weird"];
  stub([{ body: { data: statuses.map((status, i) => ({ id: `sbx_${i}`, status, cpus: 2, memory_gb: 4, stopped_at: "2026-12-18T10:00:00Z", ...(i === 0 ? { checkout: { repo: "acme/web", ref: null, path: "/w", push: false, status: "ready", error: null } } : {}) })), next_cursor: null } }]);
  const u = await ADAPTERS.groundbox.list({ token: "KEY" });
  assert.deepEqual(u.map((x) => x.state), ["deploying", "deploying", "running", "stopping", "sleeping", "deploying", "stopping", "stopped", "stopping", "stopped", "error", "error"]);
  assert.equal(u[9].stoppedAt, "2026-12-18T10:00:00Z"); assert.equal(u[2].stoppedAt, undefined);
  assert.equal(u[0].project, "acme/web"); assert.equal(u[0].projectSource, "repo"); assert.equal(u[1].project, undefined);
  assert.equal(u[0].name, "sbx_0");
  stub([{ body: { data: [{ id: "sbx_u", status: "running", metadata: { ci_router_env: "production", ci_router_run: "run-1" } }, { id: "sbx_p", status: "running", metadata: { project: "web", "ci-router-env": "staging" }, checkout: { repo: "acme/web" } }, { id: "sbx_n", status: "running", metadata: null }], next_cursor: null } }]);
  const v = await ADAPTERS.groundbox.list({ token: "KEY" });
  assert.deepEqual(v.map((x) => [x.name, x.project, x.projectSource]), [["run-1", "production", "metadata.ci_router_env"], ["sbx_p", "web", "metadata.project"], ["sbx_n", undefined, undefined]]);
});

test("groundbox: activeOnly asks for every status that is not over, with no stopped; a missing scope (403) and a bad key (401) are auth errors; 429 is http", async () => {
  const calls = stub([{ body: { data: [{ id: "sbx_a", status: "running" }], next_cursor: null } }]);
  await ADAPTERS.groundbox.list({ token: "KEY" }, undefined, { activeOnly: true });
  const status = new URL(calls[0].url).searchParams.get("status")!.split(",");
  assert.ok(status.includes("running") && status.includes("failed") && status.includes("paused") && !status.includes("stopped") && !status.includes("shut_down"));
  const all = stub([{ body: { data: [], next_cursor: null } }]);
  await ADAPTERS.groundbox.list({ token: "KEY" });
  assert.equal(new URL(all[0].url).searchParams.get("status"), null);
  stub([{ status: 403, body: { error: { code: "missing_scope", message: "x" } } }]);
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }), (e: ProviderError) => e.kind === "auth" && e.status === 403 && /sandboxes:read/.test(e.message));
  stub([{ status: 401, body: {} }]);
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }), (e: ProviderError) => e.kind === "auth" && e.status === 401);
  stub([{ status: 429, body: { error: { code: "rate_limited" } } }]);
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }), (e: ProviderError) => e.kind === "http" && e.status === 429);
});

test("groundbox: a body without a data array is a parse error; paging is capped even if the cursor never ends", async () => {
  stub([{ body: { sandboxes: [] } }]);
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }), (e: ProviderError) => e.kind === "parse");
  let n = 0;
  globalThis.fetch = (async () => new Response(JSON.stringify({ data: [{ id: `sbx_${n++}`, status: "running" }], next_cursor: `c${n}` }), { status: 200 })) as typeof fetch;
  assert.equal((await ADAPTERS.groundbox.list({ token: "KEY" })).length, 10);
  n = 0;
  n = 0;
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }, undefined, { activeOnly: true }), (e: ProviderError) => e.kind === "http" && /too long/.test(e.message));
  globalThis.fetch = (async () => new Response(JSON.stringify({ data: [], next_cursor: "same" }), { status: 200 })) as typeof fetch;
  await assert.rejects(ADAPTERS.groundbox.list({ token: "KEY" }), (e: ProviderError) => e.kind === "parse" && /cursor/.test(e.message));
  stub([{ body: { data: [null, 7, { id: "sbx_ok", status: "running", metadata: { ci_router_env: 0, "ci-router-env": "production", name: "" , "ci-router-run": "r1" } }], next_cursor: null } }]);
  const [ok, ...rest] = await ADAPTERS.groundbox.list({ token: "KEY" });
  assert.equal(rest.length, 0); assert.equal(ok.project, "production"); assert.equal(ok.name, "r1");
});

test("avrea: finds its organization from the service token, then from the user, and lists each", async () => {
  const calls = stub([{ body: { organization_id: "org_9" } }, { body: { data: [{ customer_vm_id: "v", state: "STARTING" }], pagination: {} } }]);
  const [u] = await ADAPTERS.avrea.list({ token: "KEY" });
  assert.match(calls[0].url, /\/service-tokens\/self$/); assert.match(calls[1].url, /\/orgs\/org_9\/vms\?limit=100$/); assert.equal(u.state, "deploying");
  const calls2 = stub([{ status: 403, body: {} }, { body: { data: [{ organization_id: "o1" }, { organization_id: "o2" }] } }, { body: { data: [], pagination: {} } }, { body: { data: [], pagination: {} } }]);
  await ADAPTERS.avrea.list({ token: "KEY" });
  assert.deepEqual(calls2.map((c) => new URL(c.url).pathname), ["/service-tokens/self", "/users/me/organizations", "/orgs/o1/vms", "/orgs/o2/vms"]);
});

test("avrea: stopped units carry stoppedAt; every state maps into the known vocabulary", async () => {
  stub([{ body: { data: ["PENDING", "STARTING", "RUNNING", "PAUSING", "PAUSED", "STOPPING", "DELETING", "FAILED", "STOPPED", "WEIRD"].map((state, i) => ({ customer_vm_id: `v${i}`, state, stopped_at: "2026-12-16T10:00:00Z" })), pagination: {} } }]);
  const u = await ADAPTERS.avrea.list({ token: "KEY", extra: { orgId: "o" } });
  assert.deepEqual(u.map((x) => x.state), ["deploying", "deploying", "running", "stopping", "sleeping", "stopping", "stopping", "error", "stopped", "error"]);
  assert.equal(u[8].stoppedAt, "2026-12-16T10:00:00Z"); assert.equal(u[0].stoppedAt, undefined);
});

test("archil: without a region it tries the default control plane and falls through the others only on auth failures", async () => {
  const hosts: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const host = new URL(String(input)).hostname; hosts.push(host);
    return host.includes("eu-west-1") ? new Response(JSON.stringify({ success: true, data: { sandboxes: [{ sandbox_id: "a", name: "n", status: "running" }] } })) : new Response("{}", { status: 403 });
  }) as typeof fetch;
  const creds = { token: "REGIONKEY" };
  const u = await ADAPTERS.archil.list(creds);
  assert.equal(u.length, 1); assert.ok(hosts[0].includes("us-east-1")); assert.ok(hosts[hosts.length - 1].includes("eu-west-1"));
  hosts.length = 0;
  await ADAPTERS.archil.list(creds);
  assert.deepEqual(hosts.map((h) => h.split(".")[2]), ["eu-west-1"], "the working region is remembered for that credentials object, not by token string");
  hosts.length = 0;
  await ADAPTERS.archil.list({ token: "REGIONKEY" });
  assert.ok(hosts[0].includes("us-east-1"));
  await assert.rejects(ADAPTERS.archil.list({ token: "K", extra: { region: "mars-1" } }), (e: ProviderError) => e.kind === "auth");
  stub([{ status: 500, body: {} }]);
  await assert.rejects(ADAPTERS.archil.list({ token: "OTHER" }), (e: ProviderError) => e.kind === "http");
});

test("projectSource is set if and only if a project was found, for every provider fixture", async () => {
  for (const c of cases) {
    stub(c.pages.map((body) => ({ body })));
    for (const u of await ADAPTERS[c.id].list({ token: "KEY", extra: c.extra })) assert.equal(u.project !== undefined, u.projectSource !== undefined, `${c.id}:${u.providerId}`);
  }
});

test("lizard: an explicit projectId or metadata.project wins over template", async () => {
  stub([{ body: { sandboxes: [{ sandboxId: "a", template: "t", projectId: "P" }, { sandboxId: "b", template: "t", metadata: { project: "M" } }, { sandboxId: "c" }] } }]);
  const u = await ADAPTERS.lizard.list({ token: "KEY" });
  assert.deepEqual(u.map((x) => [x.project, x.projectSource]), [["P", "projectId"], ["M", "metadata.project"], [undefined, undefined]]);
});

test("briq: a GET /v1/briqs answer names a size, not vCPU and memory", async () => {
  const briq = (id: string, size: string, over: Record<string, unknown> = {}) => ({
    id, labels: {}, teamId: "tm_1", stackId: "st_1", name: id, image: "alpine:3.22", size, state: "running", internalHost: `${id}.internal`,
    endpoints: [], createdAt: "2026-12-23T10:00:00.000Z", startedAt: "2026-12-23T10:00:05.000Z", region: "paris", volume: null, ...over,
  });
  stub([{ body: { costLine: "", briqs: [
    briq("pico", "pico"), briq("micro", "micro"), briq("nano", "nano"), briq("small", "small"), briq("medium", "medium"), briq("large", "large"),
    briq("xlarge", "xlarge", { volume: { mount: "/data", gb: 20 }, labels: { "managed-by": "ci-router", "ci-router-env": "production" } }),
    briq("new", "2xlarge"), briq("odd", "constructor"), briq("explicit", "small", { vcpus: 6, memoryMb: 3072 }),
  ] } }]);
  const units = await ADAPTERS.briq.list({ token: "KEY" });
  assert.deepEqual(units.map((u) => [u.providerId, u.vcpu, u.memGb]), [
    ["pico", 1, 0.125], ["micro", 1, 0.25], ["nano", 1, 0.5], ["small", 1, 2], ["medium", 2, 4], ["large", 4, 8], ["xlarge", 8, 16],
    ["new", undefined, undefined], ["odd", undefined, undefined], ["explicit", 6, 3],
  ]);
  const xl = units[6];
  assert.deepEqual([xl.project, xl.projectSource, xl.diskGb, xl.region], ["production", "metadata.ci_router_env", 20, "paris"]);
  assert.equal(units[0].project, undefined, "the opaque stackId is not a project");
});

test("briq: every state of the API maps to a feed state", async () => {
  const states = ["creating", "running", "stopping", "stopped", "sleeping", "starting", "resizing", "moving", "destroying", "destroyed", "error"];
  stub([{ body: { costLine: "", briqs: states.map((state) => ({ id: state, name: state, size: "small", state })) } }]);
  assert.deepEqual((await ADAPTERS.briq.list({ token: "KEY" })).map((u) => u.state), ["deploying", "running", "stopping", "stopped", "sleeping", "deploying", "deploying", "deploying", "stopping", "stopped", "error"]);
});
