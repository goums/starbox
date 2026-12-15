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
  { id: "boat", url: /^https:\/\/boat\.dev\/api\/box\/v1\/sandboxes\?limit=100/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ sandboxes: [{ id: "sbx_1", name: "api-build", state: "running", vcpu: 4, memoryGB: 8, labels: { project: "api", team: "core" }, orgId: "org1" }], pageInfo: { hasMore: true, nextCursor: "c2" } },
            { sandboxes: [{ id: "sbx_2", name: "idle", state: "archived", vcpu: 2, memoryGB: 4 }], pageInfo: { hasMore: false } }],
    expect: { id: "boat:sbx_1", name: "api-build", state: "running", vcpu: 4, memGb: 8, project: "api", projectSource: "label:project" },
    check: (c) => assert.match(c[1].url, /cursor=c2/) },
  { id: "munito", url: /^https:\/\/api\.munito\.ai\/sandboxes\/v1\/sandboxes\?limit=100/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ data: [{ id: "s1", name: "web-dev", status: "running", vcpus: 2, memory_mib: 4096, disk_gib: 20, region: "eu", created_at: sb.created, metadata: { project: "web" } }], has_more: true },
            { data: [{ id: "s2", status: "paused" }], has_more: false }],
    expect: { id: "munito:s1", state: "running", vcpu: 2, memGb: 4, diskGb: 20, region: "eu", project: "web" },
    check: (c) => assert.match(c[1].url, /after=s1/) },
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
    pages: [{ items: [{ id: "r1", name: "job", state: "running", milliCpu: 2000, memMb: 4096, createdAt: sb.created }], nextCursor: "z" }, { items: [{ id: "r2", state: "failed" }], nextCursor: null }],
    expect: { id: "runcloud:r1", state: "running", vcpu: 2, memGb: 4 }, check: (c) => assert.match(c[1].url, /cursor=z/) },
  { id: "lizard", url: /^https:\/\/lizard\.build\/api\/sandboxes$/, auth: ["authorization", "Bearer KEY"], count: 1, extra: { projectId: "p9" },
    pages: [{ sandboxes: [{ sandboxId: "l1", status: "running", size: "small", memoryMb: 4096, region: "fra", startedAt: sb.created, projectId: "p9", metadata: { a: "b" } }] }],
    expect: { id: "lizard:l1", state: "running", vcpu: 2, memGb: 4, region: "fra", project: "p9" },
    check: (c) => assert.equal(c[0].headers["x-project-id"], "p9") },
  { id: "celesto", url: /^https:\/\/api\.celesto\.ai\/v1\/computers$/, auth: ["authorization", "Bearer KEY"], count: 1,
    pages: [[{ id: "c1", name: "box", status: "restorable", vcpus: 4, ram_mb: 8192, disk_size_mb: 51200, template_id: "ubuntu" }]],
    expect: { id: "celesto:c1", state: "sleeping", vcpu: 4, memGb: 8, diskGb: 50, project: "ubuntu" } },
  { id: "superserve", url: /^https:\/\/api\.superserve\.ai\/sandboxes\?limit=200&offset=0$/, auth: ["x-api-key", "KEY"], count: 1,
    pages: [[{ id: "ss1", name: "n", status: "active", created_at: sb.created, metadata: { project: "agents" } }]],
    expect: { id: "superserve:ss1", state: "running", project: "agents" } },
  { id: "orble", url: /^https:\/\/orble\.tech\/v1\/boxes$/, auth: ["authorization", "Bearer KEY"], count: 1, extra: { project: "proj" },
    pages: [[{ name: "o1", state: "running", size: "m" }]],
    expect: { providerId: "o1", state: "running", vcpu: 4, memGb: 8 }, check: (c) => assert.equal(c[0].headers["orble-project"], "proj") },
  { id: "depot", url: /^https:\/\/api\.depot\.dev\/depot\.sandbox\.v1\.SandboxService\/ListSandboxes$/, auth: ["authorization", "Bearer KEY"], count: 2, extra: { orgId: "org9" },
    pages: [{ sandboxes: [{ sandboxId: "d1", name: "build", status: "running", resources: { vcpus: 4, memoryMb: 16384, diskGb: 100 }, organizationId: "org9" }], nextPageToken: "t" }, { sandboxes: [{ sandboxId: "d2", status: "finished" }] }],
    expect: { id: "depot:d1", state: "running", vcpu: 4, memGb: 16, diskGb: 100 },
    check: (c) => { assert.equal(c[0].headers["x-depot-org"], "org9"); assert.equal(c[1].body.pageToken, "t"); } },
  { id: "styne", url: /^https:\/\/api\.styne\.ai\/v1\/vms/, auth: ["authorization", "Bearer KEY"], count: 2,
    pages: [{ data: [{ id: "v1", state: "running", region: "iad", vcpus: 2, memory_mib: 4096, created_at: sb.created, metadata: { project: "ci" } }], has_more: true, next_cursor: "k" }, { data: [{ id: "v2", state: "paused" }], has_more: false }],
    expect: { id: "styne:v1", state: "running", vcpu: 2, memGb: 4, region: "iad", project: "ci" }, check: (c) => assert.match(c[1].url, /cursor=k/) },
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
