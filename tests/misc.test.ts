import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ENV_SPECS, credsFromEnv } from "../src/envVars";
import { parseEnv } from "../server/env";
import { inferProjects } from "../src/projects";
import type { Unit } from "../src/types";

test(".env.example lists every provider variable", () => {
  const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  for (const spec of Object.values(ENV_SPECS)) {
    assert.match(text, new RegExp(`^${spec.key}=`, "m"), spec.key);
    for (const v of Object.values(spec.extra ?? {})) assert.match(text, new RegExp(`^# ${v}=`, "m"), v);
  }
  assert.equal(Object.keys(ENV_SPECS).length, 13);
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
