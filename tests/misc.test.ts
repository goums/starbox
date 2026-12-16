import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ENV_SPECS, credsFromEnv } from "../src/envVars";
import { parseEnv } from "../server/env";
import { inferProjects } from "../src/projects";
import type { Unit } from "../src/types";
import { shapeOf, firstItem } from "../server/inspect";

test(".env.example lists every provider variable", () => {
  const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  for (const spec of Object.values(ENV_SPECS)) {
    assert.match(text, new RegExp(`^${spec.key}=`, "m"), spec.key);
    for (const v of Object.values(spec.extra ?? {})) assert.match(text, new RegExp(`^# ${v}=`, "m"), v);
  }
  assert.equal(Object.keys(ENV_SPECS).length, 15);
});

test("parseEnv handles quotes, comments and export", () => {
  const e = parseEnv(`# c\nA=1\nexport B="two words" # trailing\nC='x#y'\nD=val # comment\nEMPTY=\nbad line\n`);
  assert.deepEqual(e, { A: "1", B: "two words", C: "x#y", D: "val", EMPTY: "" });
});

test("credsFromEnv: empty means unconfigured, alias and extras work", () => {
  assert.equal(credsFromEnv("boat", { BOAT_API_KEY: "" }), undefined);
  assert.deepEqual(credsFromEnv("depot", { DEPOT_TOKEN: "t", DEPOT_ORG_ID: "o" }), { token: "t", extra: { orgId: "o" } });
});

test("inferProjects groups shared name prefixes only", () => {
  const mk = (name: string, project?: string): Unit => ({ id: name, provider: "boat", providerId: name, name, state: "running", project });
  const out = inferProjects([mk("api-1"), mk("api-2"), mk("solo-1"), mk("x", "labelled")]);
  assert.deepEqual(out.map((u) => u.project), ["api", "api", undefined, "labelled"]);
});

test("inspect: shapes carry keys and types only, never values", () => {
  const body = { object: "list", data: [{ id: "secret-id-123", status: "running", vcpus: 2, ended_at: null, metadata: { token: "s3cr3t" }, tags: [] }], has_more: false };
  const f = firstItem(body)!;
  assert.equal(f.path, "data[0]");
  const out = JSON.stringify(shapeOf(f.item));
  assert.deepEqual(JSON.parse(out), { id: "string", status: "string", vcpus: "number", ended_at: "null", metadata: { token: "string" }, tags: "[] (empty)" });
  assert.ok(!out.includes("secret") && !out.includes("s3cr3t"));
  assert.deepEqual(f.envelope, { object: "string", has_more: "boolean" });
  assert.equal(firstItem([{ a: 1 }])!.path, "[0]");
  assert.equal(firstItem([]), undefined);
});

test("inspectAll prints the raw first item shape without any values", async () => {
  const { inspectAll } = await import("../server/inspect");
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ briqs: [{ id: "very-secret-briq-id", name: "n", state: "running", stack: "shop", size: 3 }], nextCursor: null }), { status: 200 })) as typeof fetch;
  const lines: string[] = [];
  try { await inspectAll({ BRIQ_API_KEY: "key_abcdef123456" }, (s) => lines.push(s)); } finally { globalThis.fetch = realFetch; }
  const out = lines.join("\n");
  assert.match(out, /"firstRawItemShape"/);
  assert.match(out, /"listItemPath": "briqs\[0\]"/);
  assert.match(out, /"stack": "string"/);
  assert.ok(!out.includes("very-secret-briq-id") && !out.includes("key_abcdef123456"));
  assert.match(out, /"rawStates"/);
});

test("inspect: firstItem looks inside a data envelope and finds the list, not the envelope fields", async () => {
  const { firstItem } = await import("../server/inspect");
  const hit = firstItem({ success: true, data: { sandboxes: [{ sandbox_id: "x", status: "running" }] } });
  assert.equal(hit?.path, "data.sandboxes[0]");
  assert.equal(firstItem({ sandboxes: [{ id: "x" }], pageInfo: {} })?.path, "sandboxes[0]");
});
