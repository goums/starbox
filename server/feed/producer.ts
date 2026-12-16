import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";
import { brotliCompress, gzip, constants as zc } from "node:zlib";
import { promisify } from "node:util";
import { fetchHook } from "../../src/net";
import { inferProjects } from "../../src/projects";
import type { ProviderId, Unit } from "../../src/types";
import { kindOf, opaqueId, toMinute } from "./anonymize";
import { createGuardedFetch } from "./guard";
import { keySetsFromEnv, keySetsFromKeys, tokenOwners, type FeedKeys, type KeySet } from "./keys";
import { FORMAT, KINDS, MAX_UNITS, PROVIDER_IDS, STATES, validateDocument, type FeedDocument, type FeedProvider, type Status } from "./spec";
import { SetTracker } from "./tracker";
import { fetchHandler, nodeHandler } from "./http";
import { nameZone, parseNameZones, parseZoneMap, parseZonePatterns, publishedZone, zoneSelected, type NameZoneRule } from "./zonemap";

const als = new AsyncLocalStorage<typeof fetch>();
fetchHook.current = () => als.getStore();
const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

export interface FeedOptions {
  intervalSeconds?: number; recentMinutes?: number; fullPollSeconds?: number; staleMinutes?: number; maxUnits?: number;
  zoneMap?: string | Record<string, string>;
  /** Publish only units whose RAW zone matches (and, after that, does not match `zoneExclude`). Patterns as in FEED_ZONE_MAP; `unassigned` selects zone-less units. */
  zoneInclude?: string | readonly string[]; zoneExclude?: string | readonly string[];
  /** Raw zone for units that have none, from their NAME (`ci-router-prd-*=production`). The name itself is never published. */
  zoneFromName?: string | Record<string, string>;
  /** Test hooks. Production uses a random salt and the real clock/fetch. */
  salt?: Buffer; now?: () => number; fetchImpl?: typeof fetch;
  log?: (line: string) => void;
}

export interface Snapshot { json: Buffer; gzip: Buffer; br: Buffer; tag: string; builtAt: number; generatedAt: string }

/** Safe log line: only fixed words and numbers, scrubbed of every configured token. */
function scrubber(tokens: string[]) {
  const list = [...new Set(tokens)].filter(Boolean).sort((a, b) => b.length - a.length);
  return (s: string) => list.reduce((acc, t) => acc.split(t).join("***"), s);
}

export class FeedProducer {
  readonly intervalSeconds: number;
  readonly recentMinutes: number;
  private readonly trackers: SetTracker[];
  private readonly salt: Buffer;
  private readonly rules;
  private readonly include: string[];
  private readonly nameRules: NameZoneRule[];
  private readonly exclude: string[];
  private readonly makeGuarded: () => typeof fetch;
  private readonly tokens: string[];
  private readonly forms: string[];
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private readonly opts: Required<Pick<FeedOptions, "fullPollSeconds" | "staleMinutes" | "maxUnits">>;
  private timer?: NodeJS.Timeout;
  private stopped = false;
  private inflight?: Promise<void>;
  snapshot?: Snapshot;
  polls = 0;
  readonly nodeHandler = nodeHandler(this);
  readonly fetchHandler = fetchHandler(this);

  constructor(sets: KeySet[], options: FeedOptions = {}) {
    this.intervalSeconds = Math.max(10, Math.floor(options.intervalSeconds ?? 30));
    this.recentMinutes = Math.max(0, Math.floor(options.recentMinutes ?? 30));
    this.opts = { fullPollSeconds: Math.max(30, options.fullPollSeconds ?? 300), staleMinutes: options.staleMinutes ?? 30, maxUnits: Math.min(50_000, options.maxUnits ?? 20_000) };
    this.salt = options.salt ?? randomBytes(32);
    this.rules = parseZoneMap(options.zoneMap);
    this.nameRules = parseNameZones(options.zoneFromName);
    this.include = parseZonePatterns(options.zoneInclude, "FEED_ZONE_INCLUDE");
    this.exclude = parseZonePatterns(options.zoneExclude, "FEED_ZONE_EXCLUDE");
    this.now = options.now ?? Date.now;
    this.trackers = sets.map((s) => new SetTracker(s));
    this.tokens = sets.map((s) => s.creds.token);
    const scrub = scrubber(this.tokens);
    this.log = (line) => (options.log ?? ((l) => console.log(l)))(scrub(line));
    if (this.tokens.some((t) => t.length < 8)) throw new Error("a configured API key is implausibly short (under 8 characters)");
    const owners = tokenOwners(sets);
    this.makeGuarded = () => createGuardedFetch({ tokens: owners, fetchImpl: options.fetchImpl });
    this.forms = this.tokens.flatMap((t) => [t, Buffer.from(t).toString("base64"), Buffer.from(t).toString("base64url"), encodeURIComponent(t), Buffer.from(t).toString("hex")]);
  }

  providersWithKeys(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of this.trackers) out[t.set.provider] = (out[t.set.provider] ?? 0) + 1;
    return out;
  }

  start(): Promise<void> {
    this.stopped = false;
    const first = this.pollNow();
    const loop = () => {
      if (this.stopped) return;
      this.timer = setTimeout(() => { void this.pollNow().finally(loop); }, this.intervalSeconds * 1000);
      this.timer.unref?.();
    };
    void first.finally(loop);
    return first;
  }

  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); }

  /** One poll + publish. Internal use and tests only: no network input ever reaches it. */
  pollNow(): Promise<void> {
    this.inflight ??= this.run().finally(() => { this.inflight = undefined; });
    return this.inflight;
  }

  private async run() {
    const t0 = this.now();
    this.polls++;
    const failures: string[] = [];
    await Promise.all(this.trackers.map(async (tr) => {
      const r = await tr.poll(this.now(), {
        recentMs: this.recentMinutes * 60_000, fullEveryMs: this.opts.fullPollSeconds * 1000, timeoutMs: 40_000, staleMs: this.opts.staleMinutes * 60_000,
        maxUnits: MAX_UNITS, run: (fn) => als.run(this.makeGuarded(), fn),
      });
      if (r.kind) failures.push(`${tr.set.provider}#${tr.set.index}:${r.kind}${r.httpStatus ? `:${r.httpStatus}` : ""}`);
    }));
    try {
      await this.publish();
      this.log(`feed: poll ${this.polls} ok units=${this.lastUnits} sets=${this.trackers.length} failures=${failures.length ? failures.join(",") : "none"} ms=${this.now() - t0}`);
    } catch (e) {
      this.log(`feed: publish refused (${e instanceof Error ? e.name : "error"}), serving the previous snapshot`);
    }
  }

  private lastUnits = 0;

  private build(): FeedDocument {
    const now = this.now();
    const cutoff = now - this.recentMinutes * 60_000;
    const merged = new Map<string, { unit: Unit; stopped: boolean }>();
    for (const tr of this.trackers) {
      for (const u of tr.active.values()) merged.set(`${u.provider}|${u.providerId}`, { unit: u, stopped: false });
      for (const u of tr.stopped().values()) {
        const k = `${u.provider}|${u.providerId}`;
        if (merged.has(k) && !merged.get(k)!.stopped) continue;
        if ((Date.parse(u.stoppedAt ?? "") || 0) >= cutoff) merged.set(k, { unit: u, stopped: true });
      }
    }
    let entries = [...merged.values()];
    if (this.nameRules.length || this.include.length || this.exclude.length) {
      const named = entries.map((e) => {
        const zone = e.unit.project ? undefined : nameZone(this.nameRules, e.unit.name);
        return zone ? { ...e, unit: { ...e.unit, project: zone, projectSource: "name-prefix" } } : e;
      });
      const projected = inferProjects(named.map((e) => e.unit));
      entries = named.map((e, i) => ({ ...e, unit: projected[i] })).filter((e) => zoneSelected(this.include, this.exclude, e.unit.project));
    }
    if (entries.length > this.opts.maxUnits) {
      const live = entries.filter((e) => !e.stopped), dead = entries.filter((e) => e.stopped).sort((a, b) => (Date.parse(b.unit.stoppedAt ?? "") || 0) - (Date.parse(a.unit.stoppedAt ?? "") || 0));
      entries = live.concat(dead).slice(0, this.opts.maxUnits);
    }
    const grouped = inferProjects(entries.map((e) => e.unit));
    const zones: string[] = [], zoneIndex = new Map<string, number>();
    const cols = { n: 0, id: [] as string[], p: [] as number[], s: [] as number[], c: [] as number[], m: [] as number[], z: [] as number[], k: [] as number[], a: [] as number[], e: [] as number[] };
    const live = new Map<ProviderId, number>(), recent = new Map<ProviderId, number>();
    entries.forEach(({ stopped }, i) => {
      const u = grouped[i];
      const provider = u.provider;
      const label = publishedZone(this.rules, this.salt, u.project);
      let zi = zoneIndex.get(label);
      if (zi === undefined) { zi = zones.length; zones.push(label); zoneIndex.set(label, zi); }
      const state = stopped ? "stopped" : u.state;
      cols.id.push(opaqueId(this.salt, provider, u.providerId));
      cols.p.push(PROVIDER_IDS.indexOf(provider));
      cols.s.push(Math.max(0, STATES.indexOf(state)));
      cols.c.push(Math.min(4096, Math.max(0, Math.round(u.vcpu ?? 0))));
      cols.m.push(Math.min(65536, Math.max(0, Math.round((u.memGb ?? 0) * 10) / 10)));
      cols.z.push(zi);
      cols.k.push(Math.max(0, KINDS.indexOf(kindOf(u.project ? u.projectSource : undefined))));
      cols.a.push(toMinute(u.createdAt));
      cols.e.push(stopped ? toMinute(u.stoppedAt) || Math.floor(now / 60000) : 0);
      cols.n++;
      (stopped ? recent : live).set(provider, ((stopped ? recent : live).get(provider) ?? 0) + 1);
    });
    const providers: FeedProvider[] = PROVIDER_IDS.map((id) => {
      const mine = this.trackers.filter((t) => t.set.provider === id);
      let status: Status = "disabled";
      if (mine.length) {
        const bad = mine.filter((t) => t.status === "auth" || t.status === "error");
        status = !bad.length ? "ok" : bad.every((t) => t.status === "auth") ? "auth" : "error";
      }
      const lastOk = Math.max(0, ...mine.map((t) => t.lastOk));
      return { id, status, live: live.get(id) ?? 0, recent: recent.get(id) ?? 0, at: lastOk ? Math.floor(lastOk / 60000) : 0 };
    });
    return {
      format: FORMAT, generatedAt: new Date(Math.floor(now / 1000) * 1000).toISOString().replace(/\.\d+Z$/, "Z"),
      intervalSeconds: this.intervalSeconds, recentMinutes: this.recentMinutes, providers, zones, units: cols,
    };
  }

  private async publish() {
    const doc = this.build();
    validateDocument(doc);
    const text = JSON.stringify(doc);
    for (const f of this.forms) if (text.includes(f)) throw new Error("KeyLeakRefused");
    const json = Buffer.from(text);
    const [br, gzipped] = await Promise.all([
      brotli(json, { params: { [zc.BROTLI_PARAM_QUALITY]: 6, [zc.BROTLI_PARAM_SIZE_HINT]: json.length } }),
      gz(json, { level: 6 }),
    ]);
    this.lastUnits = doc.units.n;
    this.snapshot = { json, gzip: gzipped, br, tag: createHash("sha256").update(json).digest("base64url").slice(0, 22), builtAt: this.now(), generatedAt: doc.generatedAt };
  }
}

/** Library entry: keys by provider id (one or several per provider), e.g. `{ munito: ["k1", "k2"], lizard: { key: "k", projectId: "p" } }`. */
export function createFeedProducer(keys: FeedKeys | KeySet[], options?: FeedOptions): FeedProducer {
  const sets = Array.isArray(keys) ? keys : keySetsFromKeys(keys);
  return new FeedProducer(sets, options);
}

/** Same, with the keys read from an environment (`MUNITO_API_KEY`, `MUNITO_API_KEY__PROD`, `FEED_KEYS`). */
export function createFeedProducerFromEnv(env: Record<string, string | undefined>, options: FeedOptions = {}): FeedProducer {
  const num = (v: string | undefined) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
  return new FeedProducer(keySetsFromEnv(env), {
    intervalSeconds: num(env.FEED_INTERVAL_SECONDS), recentMinutes: num(env.FEED_RECENT_MINUTES), maxUnits: num(env.FEED_MAX_UNITS),
    zoneMap: env.FEED_ZONE_MAP, zoneInclude: env.FEED_ZONE_INCLUDE, zoneExclude: env.FEED_ZONE_EXCLUDE, zoneFromName: env.FEED_ZONE_FROM_NAME, ...options,
  });
}
