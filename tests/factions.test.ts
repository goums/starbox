import { test } from "node:test";
import assert from "node:assert/strict";
import { borders, FACTION_GRID, FACTIONS, neighbours, SETTLEMENTS, settlementLabel, settlementName, townTier } from "../src/factions";
import { layout } from "../src/scene/layout";
import { PROVIDERS } from "../src/providers";
import type { ProviderId, Unit } from "../src/types";

const unit = (provider: ProviderId, n: number, state: Unit["state"] = "running", command?: string): Unit =>
  ({ id: `${provider}:${n}`, provider, providerId: String(n), name: `sbx-${n}`, state, vcpu: 2, memGb: 4, command });
const fleet = (provider: ProviderId, running: number, other: Unit["state"] = "sleeping", rest = 0) =>
  [...Array.from({ length: running }, (_, i) => unit(provider, i, "running", "npm test")), ...Array.from({ length: rest }, (_, i) => unit(provider, 1000 + i, other))];

test("every provider is exactly one faction and the neighbour graph is symmetric and connected", () => {
  assert.deepEqual([...FACTIONS].sort(), PROVIDERS.map(p => p.id).sort());
  assert.equal(new Set(FACTIONS).size, 16);
  for (const a of FACTIONS) {
    assert.ok(neighbours(a).length >= 2, `${a} has neighbours`);
    for (const b of neighbours(a)) assert.ok(neighbours(b).includes(a), `${a}-${b} symmetric`);
  }
  const seen = new Set<string>([FACTIONS[0]]);
  for (const queue = [FACTIONS[0]]; queue.length;) for (const n of neighbours(queue.shift()!)) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  assert.equal(seen.size, 16);
  assert.equal(borders.length, FACTIONS.reduce((n, id) => n + neighbours(id).length, 0) / 2);
  assert.deepEqual(FACTION_GRID.map(row => row.length), [6, 5, 5]);
  assert.deepEqual([...neighbours("groundbox")].sort(), ["archil", "avrea", "depot", "orble"]);
});

test("town tier follows the running count: outpost when empty, then camp, village, town, city, capital", () => {
  assert.deepEqual([0, 1, 2, 3, 7, 8, 19, 20, 49, 50, 800].map(townTier), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test("layout always has one town per provider, grows with running VMs and never overlaps", () => {
  const empty = layout([]);
  assert.deepEqual(empty.bases.map(b => b.key), FACTIONS);
  assert.ok(empty.bases.every(b => b.tier === 0 && b.members.length === 0));
  const units = [...fleet("boat", 60), ...fleet("orble", 9), ...fleet("styne", 0, "stopped", 30), ...fleet("depot", 2)];
  const map = layout(units);
  const by = Object.fromEntries(map.bases.map(b => [b.key, b]));
  assert.equal(by.boat.tier, 5);
  assert.equal(by.orble.tier, 3);
  assert.equal(by.depot.tier, 1);
  assert.equal(by.styne.tier, 0, "stopped units do not grow a town");
  assert.equal(by.styne.members.length, 30);
  assert.equal(by.munito.tier, 0);
  assert.ok(by.boat.radius > by.orble.radius && by.orble.radius > by.depot.radius && by.depot.radius > by.munito.radius);
  assert.ok(by.boat.scale > by.orble.scale && by.orble.scale > by.munito.scale);
  assert.equal(by.boat.running, 60);
  for (const b of map.bases) for (const u of b.members) assert.ok(b.slots.has(u.id));
  for (const [i, a] of map.bases.entries()) for (const b of map.bases.slice(i + 1)) {
    assert.ok(Math.abs(a.x - b.x) >= a.halfWidth + b.halfWidth - .01 || Math.abs(a.z - b.z) >= a.radius + b.radius - .01 || false, `${a.key} and ${b.key} keep apart`);
  }
  assert.equal(map.roads.length, borders.length);
  assert.ok(map.width > 0 && map.depth > 0);
});

test("portrait layout keeps all factions and stacks them taller than wide", () => {
  const wide = layout(fleet("boat", 12)), tall = layout(fleet("boat", 12), true);
  assert.equal(tall.bases.length, 16);
  assert.ok(tall.bases.every(b => Number.isFinite(b.x) && Number.isFinite(b.z)));
  assert.ok(tall.depth > wide.depth && tall.width < wide.width);
});

test("every faction has its own ladder of six settlement names and the tier stays visible", () => {
  const ladders = new Set<string>();
  for (const id of FACTIONS) {
    const names = SETTLEMENTS[id];
    assert.equal(names.length, 6);
    assert.equal(new Set(names).size, 6, `${id} names are distinct`);
    ladders.add(names.join("|"));
  }
  assert.equal(ladders.size, 16, "no two factions share a ladder");
  assert.equal(settlementLabel("groundbox", 5), "Groundworks · T5");
  assert.equal(settlementName("boat", 2), "Docks");
  assert.equal(settlementName("briq", 5), "Monolith");
  assert.equal(settlementLabel("boat", 2), "Docks · T2");
  assert.equal(settlementName("boat", 9), "Armada");
  assert.equal(settlementName("boat", -1), "Mooring");
});
