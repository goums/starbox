import { test } from "node:test";
import assert from "node:assert/strict";
import { shortZone, sourceLabel, zoneSubtitle, zoneSources, zoneTitle } from "../src/zones";
import type { Unit } from "../src/types";

const u = (provider: any, project: string | undefined, projectSource?: string): Unit => ({ id: `${provider}:${project}:${Math.random()}`, provider, providerId: "x", name: "n", state: "running", rawState: "running", project, projectSource } as Unit);

test("sourceLabel shortens provider fields to what a person reads", () => {
  assert.equal(sourceLabel("metadata.ci_router_env"), "env");
  assert.equal(sourceLabel("metadata.ci_router_run"), "run");
  assert.equal(sourceLabel("label:project"), "project");
  assert.equal(sourceLabel("tags.repo"), "repo");
  assert.equal(sourceLabel("fleet_group"), "fleet group");
  assert.equal(sourceLabel("template"), "template");
  assert.equal(sourceLabel("name-prefix"), "name prefix");
  assert.equal(sourceLabel(undefined), "");
});

test("shortZone keeps short names and shortens long ids to prefix + last 6", () => {
  assert.equal(shortZone("production"), "production");
  assert.equal(shortZone("scratch"), "scratch");
  const long = "ci-router-stg-7f3a9c21d84e5b6a";
  const s = shortZone(long);
  assert.ok(s.length <= 24 + 1, s);
  assert.ok(s.endsWith(long.slice(-6)) && s.includes("…") && s.startsWith("ci-router-"), s);
  assert.equal(shortZone("snap-0a1b2c3d4e5f6a7b8c9d"), "snap-0a1b2c3d4e5f…7b8c9d");
});

test("zone subtitles name the provider and field; mixed zones show the main source plus a count", () => {
  assert.equal(zoneSubtitle("production", [u("munito", "production", "metadata.ci_router_env"), u("munito", "production", "metadata.ci_router_env")]), "Munito · env");
  assert.equal(zoneSubtitle("alpha", [u("orble", "alpha", "project"), u("lizard", "alpha", "template")]), "Orble · project +1");
  assert.match(zoneSubtitle("x", [u("orble", "x", "project"), u("lizard", "x", "template"), u("runcloud", "x", "fleet_group")]), /^Orble · project \+2$/);
  assert.equal(zoneSubtitle("", [u("briq", undefined)]), "no project field");
  const src = zoneSources([u("munito", "p", "metadata.ci_router_run"), u("munito", "p", "metadata.ci_router_run"), u("orble", "p", "project")]);
  assert.deepEqual(src.map((s) => [s.provider, s.n]), [["munito", 2], ["orble", 1]]);
  assert.match(zoneTitle("p", [u("munito", "p", "metadata.ci_router_run")]), /Munito: metadata\.ci_router_run \(1\)/);
});

test("zonePattern masks id-like segments but keeps the naming convention", async () => {
  const { zonePattern, zoneBreakdown } = await import("../server/inspect");
  assert.equal(zonePattern("production"), "production");
  assert.equal(zonePattern("ci-router-stg-7f3a9c21d84e"), "ci-router-stg-<id>");
  assert.equal(zonePattern("run_01JHXQ8ZK4M2W9T6B3N5"), "run_<id>");
  assert.equal(zonePattern("snap-0a1b2c3d4e5f"), "snap-<id>");
  assert.equal(zonePattern("scratch"), "scratch");
  const rows = zoneBreakdown([u("munito", "ci-router-stg-7f3a9c21d84e", "metadata.ci_router_env"), u("munito", "ci-router-stg-aaaaaa11bbbb", "metadata.ci_router_env"), u("orble", undefined)]);
  assert.deepEqual(rows.map((r) => [r.source, r.zone, r.units]), [["metadata.ci_router_env", "ci-router-stg-<id>", 2], ["(none)", "(none)", 1]]);
});
