import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND_SHARE, flavorOf, FLAVORS, lineFor } from "../src/voice";
import { PROVIDERS } from "../src/providers";
import type { Unit } from "../src/types";

const unit = (provider: Unit["provider"], state: Unit["state"] = "running", n = 0): Unit =>
  ({ id: `${provider}:${n}`, provider, providerId: String(n), name: "x", state });

test("every provider has brand lines that are short, and briq has its own voice settings", () => {
  for (const { id } of PROVIDERS) {
    const f = flavorOf(id);
    assert.ok(f.brand.length >= 3, `${id} brand lines`);
    for (const line of f.brand) assert.ok(line.length <= 60 && /[.!?]$/.test(line), `${id}: ${line}`);
  }
  const briq = FLAVORS.briq;
  assert.ok(briq.pitch! < 1 && briq.rate! >= 1 && briq.voice?.test("Fred"));
  const groundbox = flavorOf("groundbox");
  assert.ok(groundbox.brand.length >= 4 && groundbox.pitch < 1 && groundbox.rate > 1);
});

test("a share of running and sleeping lines come from the provider's own claims, never when stopped or in trouble", () => {
  const brand = new Set(flavorOf("boat").brand);
  let calls = 0;
  const low = () => { calls++; return calls % 2 ? BRAND_SHARE - .01 : 0; };
  assert.ok(brand.has(lineFor(unit("boat", "running", 1), low)));
  calls = 0;
  assert.ok(brand.has(lineFor(unit("boat", "sleeping", 2), low)));
  for (const state of ["stopped", "error", "stopping"] as const) {
    assert.ok(!brand.has(lineFor(unit("boat", state, 10), () => 0)), state);
  }
  assert.ok(!brand.has(lineFor(unit("boat", "running", 3), () => .99)));
});
