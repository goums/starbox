import { ADAPTERS } from "../src/adapters";
import { PROVIDER_ORDER, credsFromEnv } from "../src/envVars";
import { setTap } from "../src/net";
import { ProviderError, type Unit } from "../src/types";

/** Redacted structure of a JSON value: keys and primitive types only, never values. */
export function shapeOf(v: unknown, depth = 0): unknown {
  if (v === null) return "null";
  if (Array.isArray(v)) return v.length ? [depth > 5 ? "…" : shapeOf(v[0], depth + 1)] : "[] (empty)";
  if (typeof v === "object") return depth > 5 ? "{…}" : Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shapeOf(x, depth + 1)]));
  return typeof v;
}

/** Finds the first list item in a list response body (bare array, or the first array of objects inside an envelope). */
export function firstItem(body: unknown): { path: string; item: unknown; envelope: unknown } | undefined {
  if (Array.isArray(body)) return body.length ? { path: "[0]", item: body[0], envelope: "bare array, no envelope" } : undefined;
  if (body && typeof body === "object") {
    const inner = (body as { data?: unknown }).data;
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      const hit = firstItem(inner);
      if (hit) return { ...hit, path: `data.${hit.path}` };
    }
    for (const [k, v] of Object.entries(body)) {
      if (Array.isArray(v) && v.length && typeof v[0] === "object") {
        return { path: `${k}[0]`, item: v[0], envelope: shapeOf(Object.fromEntries(Object.entries(body).filter(([key]) => key !== k))) };
      }
    }
  }
  return undefined;
}

function coverage(units: Unit[]) {
  const fields = ["vcpu", "memGb", "diskGb", "region", "createdAt", "project", "command"] as const;
  const out: Record<string, string> = {};
  for (const f of fields) { const n = units.filter((u) => u[f] !== undefined && u[f] !== 0 && u[f] !== "").length; out[f] = `${n}/${units.length}`; }
  return out;
}

/** Zone value with id-like segments masked, so the naming convention is visible without leaking ids ("ci-router-stg-7f3a9c21" -> "ci-router-stg-<id>"). */
export function zonePattern(v: string): string {
  return v.replace(/[A-Za-z0-9]{6,}/g, (t) => (/\d/.test(t) && /[A-Za-z]/.test(t) || /^\d{6,}$/.test(t) || /^[0-9a-f]{8,}$/i.test(t) ? "<id>" : t));
}

export function zoneBreakdown(units: Unit[]) {
  const m = new Map<string, { zone: string; source: string; units: number; example?: string }>();
  for (const u of units) {
    const zone = u.project ? zonePattern(u.project) : "(none)", source = u.projectSource ?? "(none)";
    const k = `${source}|${zone}`;
    const e = m.get(k) ?? { zone, source, units: 0 }; e.units++; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.units - a.units).slice(0, 40);
}

const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});

export async function inspectAll(env: Record<string, string | undefined>, log: (s: string) => void = console.log, opts: { zones?: boolean } = {}) {
  const configured = PROVIDER_ORDER.filter((id) => credsFromEnv(id, env));
  if (!configured.length) { log("No provider keys found (.env). Nothing to inspect."); return; }
  log("Starbox --inspect: redacted shapes only (key names and value types, no values; with --inspect-zones also the zone names with id-like segments masked; rawStates is the provider's state vocabulary).\n");
  for (const id of configured) {
    let first: ReturnType<typeof firstItem>;
    setTap((url, body) => { if (!/\/(service-tokens\/self|users\/me\/organizations)(\?|$)/.test(url)) first ??= firstItem(body); });
    const started = Date.now();
    try {
      const units = await ADAPTERS[id].list(credsFromEnv(id, env)!, AbortSignal.timeout(120_000));
      log(JSON.stringify({
        provider: id, ok: true, ms: Date.now() - started, units: units.length,
        listItemPath: first?.path ?? "(no items returned)", envelope: first?.envelope, firstRawItemShape: first ? shapeOf(first.item) : undefined,
        rawStates: count(units.map((u) => u.rawState ?? "?")), normalizedStates: count(units.map((u) => u.state)),
        normalizedCoverage: units.length ? coverage(units) : undefined,
        projectSources: count(units.map((u) => u.projectSource ?? "(none)")),
        ...(opts.zones ? { zones: zoneBreakdown(units) } : {}),
      }, null, 2));
    } catch (e) {
      const pe = e as ProviderError;
      log(JSON.stringify({ provider: id, ok: false, kind: pe instanceof ProviderError ? pe.kind : "error", status: pe.status, message: String(pe.message).slice(0, 200) }, null, 2));
    } finally { setTap(undefined); }
  }
}
