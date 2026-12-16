import { ENV_SPECS, PROVIDER_ORDER } from "../../src/envVars";
import type { Credentials, ProviderId } from "../../src/types";

/** One key (and its extras) as the library takes it: a bare token, or an object with the token and the provider's extra settings. */
export type KeyInput = string | { key?: string; token?: string; apiKey?: string; [extra: string]: string | undefined };
/** Library form: one or several keys per provider, by provider id. */
export type FeedKeys = Partial<Record<ProviderId, KeyInput | KeyInput[]>>;

export interface KeySet { provider: ProviderId; index: number; creds: Credentials }

const LABEL = /^[A-Za-z0-9]{1,16}$/;

function fromInput(provider: ProviderId, input: KeyInput): Credentials | undefined {
  const spec = ENV_SPECS[provider];
  if (typeof input === "string") { const token = input.trim(); return token ? { token, extra: {} } : undefined; }
  if (!input || typeof input !== "object") return undefined;
  const token = (input.key ?? input.token ?? input.apiKey ?? "").trim();
  if (!token) return undefined;
  const extra: Record<string, string> = {};
  for (const field of Object.keys(spec.extra ?? {})) { const v = input[field]; if (typeof v === "string" && v.trim()) extra[field] = v.trim(); }
  return { token, extra };
}

/** Key sets from the environment: `<KEY>` (comma separated for several), `<KEY>__LABEL` with `<EXTRA>__LABEL`, and/or a JSON `FEED_KEYS`. Labels are never published. */
export function keySetsFromEnv(env: Record<string, string | undefined>): KeySet[] {
  const out: KeySet[] = [];
  for (const provider of PROVIDER_ORDER) {
    const spec = ENV_SPECS[provider];
    const keyNames = [spec.key, ...(spec.aliases ?? [])];
    const labels = new Set<string>([""]);
    for (const name of Object.keys(env)) for (const k of keyNames) {
      if (name.startsWith(`${k}__`)) { const label = name.slice(k.length + 2); if (LABEL.test(label)) labels.add(label); }
    }
    const sets: Credentials[] = [];
    for (const label of labels) {
      const get = (n: string) => env[label ? `${n}__${label}` : n]?.trim() || undefined;
      const raw = keyNames.map(get).find(Boolean);
      if (!raw) continue;
      const extra: Record<string, string> = {};
      for (const [field, variable] of Object.entries(spec.extra ?? {})) { const v = get(variable); if (v) extra[field] = v; }
      for (const token of (label ? [raw] : raw.split(",")).map((t) => t.trim()).filter(Boolean)) sets.push({ token, extra: { ...extra } });
    }
    sets.forEach((creds) => out.push({ provider, index: out.filter((k) => k.provider === provider).length, creds }));
  }
  const json = env.FEED_KEYS?.trim();
  if (json) {
    let parsed: unknown;
    try { parsed = JSON.parse(json); } catch { throw new Error("FEED_KEYS is not valid JSON"); }
    out.push(...keySetsFromKeys(parsed as FeedKeys));
  }
  return dedupe(out);
}

/** Key sets from the library object. */
export function keySetsFromKeys(keys: FeedKeys): KeySet[] {
  const out: KeySet[] = [];
  if (!keys || typeof keys !== "object") return out;
  for (const provider of PROVIDER_ORDER) {
    const v = (keys as Record<string, KeyInput | KeyInput[] | undefined>)[provider];
    if (v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) {
      const creds = fromInput(provider, item);
      if (creds) out.push({ provider, index: out.filter((k) => k.provider === provider).length, creds });
    }
  }
  return out;
}

export function mergeKeySets(...lists: KeySet[][]): KeySet[] { return dedupe(lists.flat()); }

function dedupe(sets: KeySet[]): KeySet[] {
  const seen = new Set<string>();
  const out: KeySet[] = [];
  for (const s of sets) {
    const id = `${s.provider}|${s.creds.token}|${JSON.stringify(s.creds.extra ?? {})}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ ...s, index: out.filter((k) => k.provider === s.provider).length });
  }
  return out;
}

/** token -> owning providers, for the request guard. */
export function tokenOwners(sets: KeySet[]): Map<string, ProviderId[]> {
  const m = new Map<string, ProviderId[]>();
  for (const s of sets) {
    const l = m.get(s.creds.token) ?? [];
    if (l.length && !l.includes(s.provider)) throw new Error("the same credential is configured for more than one provider");
    if (!l.includes(s.provider)) l.push(s.provider);
    m.set(s.creds.token, l);
  }
  return m;
}
