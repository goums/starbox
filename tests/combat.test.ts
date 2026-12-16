import { test } from "node:test";
import assert from "node:assert/strict";
import { Director, MAX_CONCURRENT, MAX_KILLS_WAITING, SKIRMISH_GAP } from "../src/combat";
import { neighbours } from "../src/factions";
import { loadSettings, saveSettings } from "../src/settings";
import { createSfx } from "../src/sfx";
import { DemoFleet } from "../src/demo";
import type { ProviderId, Unit } from "../src/types";

const unit = (provider: ProviderId, n: number, state: Unit["state"] = "running"): Unit =>
  ({ id: `${provider}:${n}`, provider, providerId: String(n), name: `sbx-${n}`, state });
function clock(random = () => .5) {
  let now = 1_000_000;
  return { random, now: () => now, advance(ms: number) { now += ms; } };
}
const fleet = (...providers: ProviderId[]) => providers.flatMap((p, i) => [unit(p, i), unit(p, i + 100)]);

test("skirmishes start 20 to 40 seconds apart between neighbouring factions", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "instabox", "orble", "luxor"));
  assert.deepEqual(d.tick().start, []);
  t.advance(SKIRMISH_GAP[0] - 1);
  assert.deepEqual(d.tick().start, []);
  t.advance(SKIRMISH_GAP[1] - SKIRMISH_GAP[0]);
  const [first] = d.tick().start;
  assert.equal(first.kind, "skirmish");
  if (first.kind !== "skirmish") return;
  assert.ok(neighbours(first.attacker).includes(first.defender));
  assert.ok(first.ships >= 1 && first.ships <= 4);
  d.finish(first.id);
  t.advance(29_999);
  assert.equal(d.tick().start.length, 0, "the next one is not due before the gap has passed");
  t.advance(2);
  assert.equal(d.tick().start.length, 1);
});

test("at most two fights at the same time, and an event that never reports done is expired", () => {
  const t = clock(() => 0);
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "instabox", "orble", "luxor"));
  t.advance(SKIRMISH_GAP[0]);
  assert.equal(d.tick().start.length, 1);
  t.advance(SKIRMISH_GAP[0]);
  assert.equal(d.tick().start.length, 1);
  assert.equal(d.running, 2);
  assert.ok(d.trigger() === undefined, "manual triggers obey the cap too");
  t.advance(SKIRMISH_GAP[0]);
  const result = d.tick();
  assert.equal(result.expired.length, 1);
  assert.ok(d.running <= MAX_CONCURRENT);
});

test("the random gap stays inside the 20 to 40 second window", () => {
  for (const r of [0, .25, .999]) {
    const t = clock(() => r);
    const d = new Director({ now: t.now, random: t.random });
    d.update(fleet("boat", "instabox"));
    t.advance(SKIRMISH_GAP[0] - 1);
    assert.equal(d.tick().start.length, 0);
    t.advance(SKIRMISH_GAP[1]);
    assert.equal(d.tick().start.length, 1);
  }
});

test("no fight without two neighbouring factions with a running ship; sleeping and stopped units do not fight", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update([...fleet("boat", "runcloud"), unit("instabox", 9, "sleeping"), unit("orble", 9, "stopped")]);
  assert.ok(!neighbours("boat").includes("runcloud"));
  t.advance(SKIRMISH_GAP[1] + 1);
  assert.deepEqual(d.tick().start, []);
  assert.equal(d.trigger(), undefined);
  d.update(fleet("boat", "instabox"));
  t.advance(6000);
  assert.equal(d.tick().start.length, 1, "retries a few seconds later");
});

test("a stopped sandbox is attacked by a neighbour, falling back to any faction, never by itself", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "runcloud"));
  assert.equal(d.queueKill(unit("instabox", 1, "running")), true);
  const [kill] = d.tick().start;
  assert.equal(kill.kind, "kill");
  if (kill.kind !== "kill") return;
  assert.equal(kill.attacker, "boat", "boat neighbours instabox");
  assert.equal(kill.unitId, "instabox:1");
  d.finish(kill.id);
  d.update([unit("styne", 1)]);
  assert.equal(d.queueKill(unit("styne", 2)), false, "nobody else is alive to attack");
  d.update([]);
  assert.equal(d.queueKill(unit("boat", 3)), false);
});

test("kills wait for a free slot, give up after 20 seconds, and the queue is capped", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "instabox", "orble"));
  for (let i = 0; i < MAX_KILLS_WAITING; i++) assert.equal(d.queueKill(unit("instabox", 10 + i)), true);
  assert.equal(d.queueKill(unit("instabox", 99)), false, "queue is full");
  const { start } = d.tick();
  assert.equal(start.length, MAX_CONCURRENT, "two at a time");
  assert.equal(d.queued, MAX_KILLS_WAITING - 2);
  t.advance(20_001);
  const result = d.tick();
  assert.equal(result.start.length, 0);
  assert.equal(result.dropped.length, MAX_KILLS_WAITING - 2);
  assert.equal(result.expired.length, 0);
  t.advance(30_000);
  assert.equal(d.tick().expired.length, MAX_CONCURRENT, "events that never report done are expired");
});

test("the Settings toggle stops skirmishes and kills, drops waiting kills, and turns back on", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "instabox"));
  for (let i = 0; i < 4; i++) d.queueKill(unit("instabox", i));
  assert.equal(d.queued, 4);
  assert.deepEqual(d.setEnabled(false).sort(), ["instabox:0", "instabox:1", "instabox:2", "instabox:3"]);
  assert.equal(d.queueKill(unit("instabox", 7)), false);
  t.advance(SKIRMISH_GAP[1] + 1);
  assert.deepEqual(d.tick().start, []);
  d.setEnabled(true);
  t.advance(SKIRMISH_GAP[1] + 1);
  assert.equal(d.tick().start.length, 1);
});

test("the demo trigger fights on demand and does not wait for the timer", () => {
  const t = clock();
  const d = new Director({ now: t.now, random: t.random });
  d.update(fleet("boat", "instabox", "orble"));
  const a = d.trigger(), b = d.trigger();
  assert.ok(a && b);
  assert.equal(d.trigger(), undefined, "the cap still applies");
  assert.equal(d.running, 2);
});

test("the demo fleet can stop one running sandbox on demand", () => {
  const demo = new DemoFleet(37);
  const before = demo.snapshot().filter(u => u.state === "running").length;
  assert.equal(demo.stopOne(), true);
  const after = demo.snapshot();
  assert.equal(after.filter(u => u.state === "running").length, before - 1);
  const stopped = after.filter(u => u.state === "stopped" && u.stoppedAt && Date.now() - Date.parse(u.stoppedAt) < 5000);
  assert.equal(stopped.length, 1);
});

test("sound respects mute and waits for the browser to allow audio; shots are throttled", () => {
  const calls: string[] = [];
  const context = (state: AudioContextState) => ({
    state, currentTime: 0, sampleRate: 8000, destination: {}, resume(this: { state: AudioContextState }) { calls.push("resume"); this.state = "running"; },
    createGain: () => ({ connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }),
    createOscillator: () => ({ connect() {}, start() { calls.push("laser"); }, stop() {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(8000) }), createBufferSource: () => ({ connect() {}, start() { calls.push("boom"); } }),
    createBiquadFilter: () => ({ connect() {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }),
  }) as unknown as AudioContext;
  let muted = true, time = 0;
  const { play, unlock } = createSfx({ muted: () => muted, context: () => context("suspended"), now: () => time });
  assert.equal(play("boom"), false);
  assert.deepEqual(calls, [], "muted: nothing created, nothing played");
  muted = false;
  assert.equal(play("laser"), false, "suspended context asks to resume");
  assert.deepEqual(calls, ["resume"]);
  time = 1000;
  assert.equal(play("laser"), true);
  time = 1050;
  assert.equal(play("laser"), false, "throttled");
  time = 1200;
  assert.equal(play("laser"), true);
  assert.equal(play("boom"), true);
  muted = true;
  assert.equal(play("boom"), false);
  assert.deepEqual(calls, ["resume", "laser", "laser", "boom"]);
  unlock();
});

test("the skirmish setting defaults on, persists, and ignores corrupt storage", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.deepEqual(loadSettings(storage), { skirmishes: true });
  saveSettings({ skirmishes: false }, storage);
  assert.deepEqual(loadSettings(storage), { skirmishes: false });
  store.set("starbox:settings", "{nope");
  assert.deepEqual(loadSettings(storage), { skirmishes: true });
  store.set("starbox:settings", JSON.stringify({ skirmishes: "yes" }));
  assert.deepEqual(loadSettings(storage), { skirmishes: true });
});
