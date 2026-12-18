import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, providerTotals } from "../src/feed";
import { configuredFeeds, Feeds, feedSource, hasWarning, isStale, isUpcoming, limitFleet, mergeFeeds } from "../src/feeds";
import { DemoFleet } from "../src/demo";
import { statusText } from "../src/onboarding";
import { layout } from "../src/scene/layout";
import { purgeLegacySettings } from "../src/store";
import { FACTIONS } from "../src/factions";

function document() {
  const ids = "boat munito briq instabox luxor agents37 runcloud lizard celesto superserve orble depot styne".split(" ");
  return {
    format: "sandbox-activity-feed/v2", generatedAt: "2026-12-16T10:00:12Z", intervalSeconds: 10, recentMinutes: 30,
    providers: ids.map((id, i) => ({ id, status: i === 1 ? "ok" : "disabled", live: +(i === 1), recent: +(i === 1), at: i === 1 ? 29174400 : 0 })),
    units: { n: 2, id: ["Qk3x0e-aB9Lm", "_bCdExp1kya8"], p: [1, 1], s: [0, 4], c: [4, 0], m: [8.1, 0], a: [1, 3], e: [0, 2] },
  };
}

/** The previous format: zones, source kinds and minute timestamps. Still read (no zone is kept, the minutes become buckets) so a producer can be upgraded after the frontend. */
function documentV1() {
  const d = document() as any;
  return { ...d, format: "sandbox-activity-feed/v1", zones: ["production", "unassigned"], units: { ...d.units, z: [0, 1], k: [3, 0], a: [29956870, 0], e: [0, 29956918] } };
}

test("feed columns produce only anonymous units, coarse timing buckets and provider statuses", () => {
  const feed = parseFeed(document(), "alpha");
  const [live, stopped] = feed.units;
  assert.deepEqual(live, {
    id: "alpha:Qk3x0e-aB9Lm", providerId: "Qk3x0e-aB9Lm", provider: "munito", name: "sbx-Qk3x0e", state: "running",
    vcpu: 4, memGb: 8.1, ageBucket: 1, stoppedBucket: undefined,
  });
  assert.ok(!("project" in live) && !("createdAt" in live) && !("stoppedAt" in live));
  assert.equal(stopped.vcpu, undefined);
  assert.equal(stopped.memGb, undefined);
  assert.equal(stopped.ageBucket, 3);
  assert.equal(stopped.stoppedBucket, 2);
  assert.equal(stopped.state, "stopped");
  assert.deepEqual(feed.providers, document().providers);
});

test("a v1 feed is still read: zones and source kinds are dropped and minute timestamps become buckets", () => {
  const [live, stopped] = parseFeed(documentV1(), "old").units;
  assert.equal(live.ageBucket, 2); assert.equal(live.stoppedBucket, undefined);
  assert.equal(stopped.stoppedBucket, 1); assert.equal(stopped.ageBucket, undefined);
  for (const u of [live, stopped]) assert.ok(!("project" in u) && !("projectSource" in u) && !("createdAt" in u) && !("stoppedAt" in u));
  const bad = documentV1(); bad.units.k[0] = 99;
  assert.throws(() => parseFeed(bad), /Invalid feed/);
  const extra = documentV1(); delete (extra as any).zones;
  assert.throws(() => parseFeed(extra), /Invalid feed/);
});

test("invalid columns, numbers, dictionaries or envelope reject the whole document", () => {
  const cases: Record<string, (d: ReturnType<typeof document>) => void> = {
    format: d => d.format += "x", invalidDate: d => d.generatedAt = "2026-02-31T12:00:00Z",
    unknownField: d => Object.assign(d, { raw: "secret" }),
    duplicateProvider: d => d.providers[0].id = "munito", providerStatus: d => d.providers[1].status = "loading",
    providerCount: d => d.providers[0].live = 1.5, negativeAge: d => d.providers[0].at = -1,
    interval: d => d.intervalSeconds = 0, window: d => d.recentMinutes = Infinity,
    zonesReturn: d => Object.assign(d, { zones: [] }), zoneColumn: d => Object.assign(d.units, { z: [0, 0] }), kindColumn: d => Object.assign(d.units, { k: [0, 0] }),
    oversizeCount: d => d.units.n = 50_001,
    badId: d => d.units.id[1] = "A", duplicateId: d => d.units.id[1] = d.units.id[0],
    state: d => d.units.s[1] = 6, provider: d => d.units.p[1] = 13,
    ageBucket: d => d.units.a[1] = 4, stoppedBucket: d => d.units.e[1] = 4, stoppedWithoutBucket: d => d.units.e[1] = 0, runningWithBucket: d => d.units.e[0] = 1, fraction: d => d.units.s[1] = 0.2, nan: d => d.units.m[1] = NaN,
    memory: d => d.units.m[1] = 0.05, cpu: d => d.units.c[1] = Infinity, time: d => d.units.a[1] = 1e13,
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const doc = document(); mutate(doc);
    assert.throws(() => parseFeed(doc), /Invalid feed: /, name);
  }
  for (const key of ["id", "p", "s", "c", "m", "a", "e"] as const) {
    const doc = document(); doc.units[key].pop();
    assert.throws(() => parseFeed(doc), new RegExp(`units\\.${key} length`));
  }
});

test("13, 15 and 16 provider feeds resolve units by each feed's own dictionary, including reordered and unknown ids", () => {
  const doc = document();
  assert.equal(parseFeed(doc).providers.length, 13);
  doc.providers.push(...["avrea", "archil"].map(id => ({ ...doc.providers[1], id })));
  doc.units.p = [13, 14];
  const current = parseFeed(doc);
  assert.equal(current.providers.length, 15);
  assert.deepEqual(current.units.map(u => u.provider), ["avrea", "archil"]);
  doc.providers.push({ ...doc.providers[1], id: "groundbox" });
  doc.units.p = [13, 15];
  assert.equal(parseFeed(doc).providers.length, 16);
  assert.deepEqual(parseFeed(doc).units.map(u => u.provider), ["avrea", "groundbox"]);
  doc.providers.pop();
  doc.units.p = [13, 14];
  doc.providers.reverse();
  doc.units.p = [0, 1];
  assert.deepEqual(parseFeed(doc).units.map(u => u.provider), ["archil", "avrea"]);
  doc.providers[0].id = "future";
  const mixed = parseFeed(doc);
  assert.equal(mixed.providers.length, 14);
  assert.deepEqual(mixed.units.map(u => u.provider), ["avrea"]);
  doc.units.p[0] = 15;
  assert.throws(() => parseFeed(doc), /provider index/);
  const demo = new DemoFleet().snapshot();
  for (const id of ["archil", "avrea", "groundbox"]) assert.ok(demo.some(u => u.provider === id && u.state !== "stopped"));
});

test("every feed merges into one fleet: no sectors or labels, unique ids, fair cap per provider", () => {
  const a = parseFeed(document(), "a"), b = parseFeed(document(), "b");
  const units = mergeFeeds([a.units, b.units]);
  assert.equal(units.length, 4);
  assert.equal(new Set(units.map(u => u.id)).size, 4);
  assert.ok(units.every(u => !("sector" in u)));
  assert.deepEqual(mergeFeeds([a.units]), a.units);
  assert.deepEqual(mergeFeeds([]), []);
  const map = layout(units);
  assert.equal(map.bases.length, 16);
  assert.deepEqual(map.bases.map(b => b.key), FACTIONS);
  assert.equal(map.bases.find(b => b.key === "munito")!.members.length, 4);
  assert.deepEqual(limitFleet(units, 2).map(u => u.provider), ["munito", "munito"]);
  const mixed = [...units, ...parseFeed(document(), "c").units.map(u => ({ ...u, provider: "boat" as const, id: `boat:${u.id}` }))];
  assert.deepEqual(limitFleet(mixed, 4).map(u => u.provider).sort(), ["boat", "boat", "munito", "munito"]);
  b.providers[1].status = "auth";
  assert.deepEqual(providerTotals([a, b]).get("munito"), { ...a.providers[1], live: 2, recent: 2, status: "auth" });
});

test("Pages seeds keep spaces in names and subscribe to each canonical URL once", () => {
  const env = "ci-router staging=https://feed.stg.ci-router.com/feed.json,ci-router production=https://feed.ci-router.com/feed.json";
  const seeds = configuredFeeds(`${env},ci-router staging=https://feed.stg.ci-router.com/feed.json#same`);
  assert.deepEqual(seeds, [
    { name: "ci-router staging", url: "https://feed.stg.ci-router.com/feed.json" },
    { name: "ci-router production", url: "https://feed.ci-router.com/feed.json" },
  ]);
  assert.equal(new Feeds({ seeds: [...seeds, seeds[0]], embedded: true, onChange() {} }).active.length, 2);
});

test("only unreachable seeds that never answered are upcoming; stale and previously live feeds warn", async t => {
  let now = Date.parse(document().generatedAt), online = false;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () => online ? Response.json(document()) : Response.error());
  const feeds = new Feeds({ seeds: configuredFeeds("Seed=https://example.org/feed.json"), embedded: true, onChange() {} });
  const s = feeds.sources[0];
  const poll = async () => { feeds.poll(); await new Promise(resolve => setImmediate(resolve)); now += 15_000; };
  await poll();
  assert.equal(isUpcoming(s), true);
  assert.equal(statusText(s), "Offline · coming soon");
  assert.equal(hasWarning(s), false);
  assert.equal(hasWarning({ ...s, seeded: false }), true);
  assert.equal(hasWarning({ ...s, error: "Invalid feed" }), true);
  online = true;
  await poll();
  assert.equal(statusText(s), "OK");
  online = false;
  await poll();
  assert.equal(isUpcoming(s), false);
  assert.equal(hasWarning(s), true);
  assert.equal(statusText(s), "Stale · Feed unreachable");
  now += 600_000;
  await poll();
  assert.equal(s.data, undefined);
  assert.equal(hasWarning(s), true);
  assert.equal(statusText(s), "Feed unreachable");
});

test("feed sources validate both seed formats, reject credentials and deduplicate URLs", () => {
  const parsed = configuredFeeds("East=https://example.org/a, http://example.org/b?a=b, data:text/html, bad",
    [{ url: "https://example.org/a", name: "West" }, { url: "file:///tmp" }, null]);
  assert.deepEqual(parsed, [{ url: "https://example.org/a", name: "West" }, { url: "http://example.org/b?a=b", name: "example.org" }]);
  assert.equal(feedSource("https://user:pw@example.org/x"), undefined);
  assert.equal(feedSource("javascript:alert(1)"), undefined);
  assert.equal(feedSource(123), undefined);
});

test("startup purges old credential and sign-in storage only; feed preferences stay validated", t => {
  const entries = new Map([["sandbox-rts:v1", "old"], ["sandbox-rts:oauth", "old"], ["sandbox-rts:muted", "1"],
    ["starbox:feeds", JSON.stringify([{ url: "file:///tmp" }, { url: "https://example.org/a", name: "West", enabled: false }])]]);
  const storage = { getItem: (key: string) => entries.get(key), removeItem: (key: string) => entries.delete(key),
    setItem: (key: string, value: string) => entries.set(key, value) };
  for (const key of ["localStorage", "sessionStorage"]) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value: storage, configurable: true });
    t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : Reflect.deleteProperty(globalThis, key));
  }
  purgeLegacySettings();
  assert.deepEqual([...entries.keys()], ["sandbox-rts:muted", "starbox:feeds"]);
  const opts = { seeds: [], embedded: false, onChange() {} };
  const feeds = new Feeds(opts);
  assert.equal(feeds.sources.length, 1);
  assert.equal(feeds.active.length, 0);
  feeds.toggleDemo();
  assert.equal(new Feeds(opts).demoEnabled, true);
  assert.equal(new Feeds({ ...opts, embedded: true }).sources.length, 0);
  feeds.remove(feeds.sources[0]);
  assert.equal(new Feeds(opts).sources.length, 0);
});

test("polling uses a simple credentialless request, throttles, retains, expires and recovers", async t => {
  let now = Date.parse(document().generatedAt);
  t.mock.method(Date, "now", () => now);
  let error = false, count = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    count++;
    assert.equal(options.cache, "default");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers, undefined);
    assert.ok(options.signal);
    return Response.json(error ? { message: "private detail" } : document());
  });
  const feeds = new Feeds({ seeds: [{ url: "https://example.org", name: "East" }], embedded: true, onChange() {} });
  const poll = async () => { feeds.poll(); await new Promise(resolve => setImmediate(resolve)); };
  const source = feeds.sources[0];
  await poll(); assert.equal(feeds.units().length, 2);
  now += 14_999; await poll(); assert.equal(count, 1);
  error = true;
  now += 1; await poll(); assert.equal(source.error, "Invalid feed");
  assert.equal(feeds.units().length, 2);
  assert.equal(isStale(source), false);
  now += 30_000; await poll(); assert.equal(isStale(source), true);
  now += 555_000; await poll(); assert.equal(feeds.units().length, 0);
  error = false;
  now += 15_000; await poll();
  assert.equal(source.error, undefined);
  assert.equal(feeds.units().length, 2);
});

test("legacy fleet fallback requires an explicit embedded host and no feed", async t => {
  const options = { seeds: [], embedded: true, apiUrl: "/host/api", onChange() {} };
  assert.equal(new Feeds({ ...options, embedded: false }).sources.length, 0);
  assert.equal(new Feeds({ ...options, apiUrl: undefined }).sources.length, 0);
  const seeded = new Feeds({ ...options, seeds: [{ name: "East", url: "https://example.org/feed.json" }] });
  assert.equal(seeded.sources.length, 1);
  assert.equal(seeded.sources[0].legacy, undefined);
  Object.defineProperty(globalThis, "document", { value: { baseURI: "https://example.org/app/" }, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, "document"));
  const legacy = new Feeds(options);
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(url.href, "https://example.org/host/api/fleet?recent=30");
    assert.equal(init.headers, undefined);
    return Response.json({ starbox: 1, providers: [{ id: "boat", configured: true, state: "ok", count: 1 }],
      units: [{ id: "boat:1", provider: "boat", providerId: "1", name: "one", state: "running", command: "hidden", metadata: { raw: "hidden" } }] });
  });
  legacy.poll();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(legacy.units().length, 1);
  assert.equal(legacy.units()[0].command, undefined);
  assert.equal(legacy.units()[0].metadata, undefined);
});
