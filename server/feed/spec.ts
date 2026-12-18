import type { ProviderId, UnitState } from "../../src/types";

export const FORMAT = "sandbox-activity-feed/v1";
export const PROVIDER_IDS: readonly ProviderId[] = ["boat", "munito", "briq", "instabox", "luxor", "agents37", "runcloud", "lizard", "celesto", "superserve", "orble", "depot", "styne", "avrea", "archil", "groundbox"];
export const STATES: readonly UnitState[] = ["running", "deploying", "sleeping", "stopping", "stopped", "error"];
export const KINDS = ["none", "project", "repo", "env", "run", "stack", "template", "fleet", "workspace", "org", "prefix", "other"] as const;
export const STATUSES = ["ok", "auth", "error", "disabled"] as const;
export type Kind = (typeof KINDS)[number];
export type Status = (typeof STATUSES)[number];

export interface FeedProvider { id: ProviderId; status: Status; live: number; recent: number; at: number }
export interface FeedUnits { n: number; id: string[]; p: number[]; s: number[]; c: number[]; m: number[]; z: number[]; k: number[]; a: number[]; e: number[] }
export interface FeedDocument {
  format: typeof FORMAT; generatedAt: string; intervalSeconds: number; recentMinutes: number;
  providers: FeedProvider[]; zones: string[]; units: FeedUnits;
}

export const ID_RE = /^[A-Za-z0-9_-]{12}$/;
export const ZONE_RE = /^[A-Za-z0-9 ._:-]{1,32}$/;
export const MAX_UNITS = 50_000;

const exactKeys = (o: unknown, keys: string[], where: string) => {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error(`${where}: not an object`);
  const have = Object.keys(o).sort().join(","), want = [...keys].sort().join(",");
  if (have !== want) throw new Error(`${where}: unexpected fields`);
};
const int = (v: unknown, min: number, max: number, where: string) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Error(`${where}: out of range`);
};

/** Strict allowlist schema: throws on any field, enum or range outside the format. Used before every publish and by the tests. */
export function validateDocument(doc: unknown): asserts doc is FeedDocument {
  exactKeys(doc, ["format", "generatedAt", "intervalSeconds", "recentMinutes", "providers", "zones", "units"], "document");
  const d = doc as FeedDocument;
  if (d.format !== FORMAT) throw new Error("format");
  if (typeof d.generatedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(d.generatedAt)) throw new Error("generatedAt");
  int(d.intervalSeconds, 1, 86400, "intervalSeconds"); int(d.recentMinutes, 0, 10080, "recentMinutes");
  if (!Array.isArray(d.providers) || d.providers.length !== PROVIDER_IDS.length) throw new Error("providers");
  d.providers.forEach((p, i) => {
    exactKeys(p, ["id", "status", "live", "recent", "at"], "provider");
    if (p.id !== PROVIDER_IDS[i]) throw new Error("provider order");
    if (!(STATUSES as readonly string[]).includes(p.status)) throw new Error("provider status");
    int(p.live, 0, MAX_UNITS, "live"); int(p.recent, 0, MAX_UNITS, "recent"); int(p.at, 0, 2 ** 31, "at");
  });
  if (!Array.isArray(d.zones) || d.zones.length > MAX_UNITS || d.zones.some((z) => typeof z !== "string" || !ZONE_RE.test(z))) throw new Error("zones");
  const u = d.units;
  exactKeys(u, ["n", "id", "p", "s", "c", "m", "z", "k", "a", "e"], "units");
  int(u.n, 0, MAX_UNITS, "n");
  for (const key of ["id", "p", "s", "c", "m", "z", "k", "a", "e"] as const) if (!Array.isArray(u[key]) || u[key].length !== u.n) throw new Error(`units.${key}: length`);
  for (let i = 0; i < u.n; i++) {
    if (typeof u.id[i] !== "string" || !ID_RE.test(u.id[i])) throw new Error("units.id");
    int(u.p[i], 0, PROVIDER_IDS.length - 1, "units.p"); int(u.s[i], 0, STATES.length - 1, "units.s");
    int(u.c[i], 0, 4096, "units.c"); int(u.m[i], 0, 65536, "units.m"); int(u.z[i], 0, d.zones.length - 1, "units.z");
    int(u.k[i], 0, KINDS.length - 1, "units.k"); int(u.a[i], 0, 2 ** 31, "units.a"); int(u.e[i], 0, 2 ** 31, "units.e");
    if (!Number.isInteger(u.c[i]) || !Number.isInteger(u.z[i]) || !Number.isInteger(u.a[i]) || !Number.isInteger(u.e[i])) throw new Error("units: integer");
  }
}
