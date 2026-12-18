import { PROVIDERS } from "./providers";
import type { ProviderId, Unit } from "./types";

export const STATES = ["running", "deploying", "sleeping", "stopping", "stopped", "error"] as const;
export const AGE_LABELS = ["under ~5 min", "~5 to 30 min", "~30 min to 2 h", "over ~2 h"] as const;
export const STOPPED_LABELS = ["", "under ~5 min", "~5 to 15 min", "~15 to 30 min"] as const;
const STATUSES = ["disabled", "ok", "error", "auth"] as const;
const COLUMNS = ["id", "p", "s", "c", "m", "a", "e"] as const;
const COLUMNS_V1 = ["id", "p", "s", "c", "m", "z", "k", "a", "e"] as const;
const MAX_UNITS = 50_000;
const MAX_MINUTE = 2 ** 31;

export interface ProviderStatus {
  id: ProviderId;
  status: typeof STATUSES[number];
  live: number;
  recent: number;
  at: number;
}

export interface Feed {
  generatedAt: string;
  intervalSeconds: number;
  recentMinutes: number;
  providers: ProviderStatus[];
  units: Unit[];
}

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(`Invalid feed: ${reason}`);
}

function record(value: unknown, fields: string[], path: string): Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(k => Object.hasOwn(value, k)), `${path} fields`);
  return value as Record<string, unknown>;
}

function integer(value: unknown, max: number, field: string, min = 0): number {
  check(typeof value === "number" && Number.isInteger(value) && value >= min && value <= max, field);
  return value;
}

/** A v1 feed carried minute timestamps; they are folded into the v2 buckets and dropped, so no exact time is ever shown. */
function bucketOf(minutes: number, bounds: number[]): number {
  const i = bounds.findIndex(b => minutes < b);
  return i < 0 ? bounds.length : i;
}

export function parseFeed(json: unknown, feedKey = "feed"): Feed {
  const v1 = !!json && typeof json === "object" && (json as { format?: unknown }).format === "sandbox-activity-feed/v1";
  const doc = record(json, v1 ? ["format", "generatedAt", "intervalSeconds", "recentMinutes", "providers", "zones", "units"] : ["format", "generatedAt", "intervalSeconds", "recentMinutes", "providers", "units"], "document");
  check(v1 || doc.format === "sandbox-activity-feed/v2", "format");
  const { generatedAt, providers, zones } = doc;
  check(typeof generatedAt === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(generatedAt) &&
    Number.isFinite(Date.parse(generatedAt)) && new Date(generatedAt).toISOString() === generatedAt.replace("Z", ".000Z"), "generatedAt");
  const intervalSeconds = integer(doc.intervalSeconds, 86_400, "intervalSeconds", 1);
  const recentMinutes = integer(doc.recentMinutes, 10_080, "recentMinutes");
  check(Array.isArray(providers) && providers.length > 0 && providers.length <= MAX_UNITS, "providers length");
  const seen = new Set<string>();
  const statuses = providers.map((item, i) => {
    const p = record(item, ["id", "status", "live", "recent", "at"], `providers[${i}]`);
    check(typeof p.id === "string" && p.id.length > 0 && !seen.has(p.id), "provider id");
    seen.add(p.id);
    const id = PROVIDERS.find(provider => provider.id === p.id)?.id;
    const status = STATUSES.find(s => s === p.status);
    check(status, "provider status");
    return { id, status, live: integer(p.live, MAX_UNITS, "live"), recent: integer(p.recent, MAX_UNITS, "recent"), at: integer(p.at, MAX_MINUTE, "at") };
  });
  if (v1) {
    check(Array.isArray(zones) && zones.length <= MAX_UNITS, "zones length");
    for (const zone of zones) check(typeof zone === "string" && /^[A-Za-z0-9 ._:-]{1,32}$/.test(zone) && zone.trim(), "zone label");
    check(new Set(zones).size === zones.length, "duplicate zone");
  }
  const columns = v1 ? COLUMNS_V1 : COLUMNS;
  const u = record(doc.units, ["n", ...columns], "units");
  const n = integer(u.n, MAX_UNITS, "unit count");
  for (const key of columns) {
    check(Array.isArray(u[key]) && u[key].length === n, `units.${key} length`);
  }
  const col = u as Record<string, unknown[]>;
  const units: Unit[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < n; i++) {
    const id = col.id[i], memory = col.m[i];
    check(typeof id === "string" && /^[A-Za-z0-9_-]{12}$/.test(id) && !ids.has(id), "opaque id");
    ids.add(id);
    check(typeof memory === "number" && memory >= 0 && memory <= 65_536 && Number.isInteger(memory * 10), "memory");
    if (v1) { integer(col.z[i], (zones as unknown[]).length - 1, "zone index"); integer(col.k[i], 11, "source kind"); }
    const provider = statuses[integer(col.p[i], statuses.length - 1, "provider index")].id;
    const state = STATES[integer(col.s[i], STATES.length - 1, "state")];
    let ageBucket: number | undefined, stoppedBucket: number | undefined;
    if (v1) {
      const started = integer(col.a[i], MAX_MINUTE, "started"), ended = integer(col.e[i], MAX_MINUTE, "stopped"), nowMinute = Date.parse(generatedAt) / 60_000;
      ageBucket = started ? bucketOf(nowMinute - started, [5, 30, 120]) : undefined;
      stoppedBucket = state === "stopped" ? (ended ? 1 + bucketOf(nowMinute - ended, [5, 15, 30]) : 3) : undefined;
      if (stoppedBucket === 4) stoppedBucket = 3;
    } else {
      ageBucket = integer(col.a[i], 3, "age bucket");
      const e = integer(col.e[i], 3, "stopped bucket");
      check((state === "stopped") === (e > 0), "stopped bucket");
      stoppedBucket = e || undefined;
    }
    const fields = { state, vcpu: integer(col.c[i], 4096, "vCPU") || undefined, memGb: memory || undefined, ageBucket, stoppedBucket };
    if (provider) units.push({ id: `${feedKey}:${id}`, providerId: id, name: `sbx-${id.slice(0, 6)}`, provider, ...fields });
  }
  const known = statuses.filter((p): p is ProviderStatus => p.id !== undefined);
  return { generatedAt, intervalSeconds, recentMinutes, providers: known, units };
}

export function providerTotals(feeds: Feed[]): Map<ProviderId, ProviderStatus> {
  const result = new Map<ProviderId, ProviderStatus>();
  for (const feed of feeds) for (const p of feed.providers) {
    const total = result.get(p.id);
    if (!total) result.set(p.id, { ...p });
    else {
      total.live += p.live;
      total.recent += p.recent;
      total.at = Math.max(total.at, p.at);
      if (STATUSES.indexOf(p.status) > STATUSES.indexOf(total.status)) total.status = p.status;
    }
  }
  return result;
}
