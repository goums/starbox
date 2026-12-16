import { createHmac } from "node:crypto";
import { ZONE_RE } from "./spec";

export interface ZoneRule { pattern: string; label: string }

/** FEED_ZONE_MAP: `production=production,run_*=ci run` or a JSON object. First match wins; patterns are exact, `prefix*`, `*suffix` or `*`. */
export function parseZoneMap(input: string | Record<string, string> | undefined): ZoneRule[] {
  if (input === undefined || input === "") return [];
  let entries: Array<[string, string]>;
  if (typeof input === "object") entries = Object.entries(input);
  else if (input.trim().startsWith("{")) {
    let obj: unknown;
    try { obj = JSON.parse(input); } catch { throw new Error("FEED_ZONE_MAP is not valid JSON"); }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("FEED_ZONE_MAP must be an object");
    entries = Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, String(v)]);
  } else entries = input.split(",").map((p) => p.trim()).filter(Boolean).map((p) => { const i = p.indexOf("="); if (i < 1) throw new Error(`FEED_ZONE_MAP entry without "=": ${p.slice(0, 24)}`); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; });
  return entries.map(([pattern, label]) => {
    if (!pattern || pattern.length > 128) throw new Error("FEED_ZONE_MAP: bad pattern");
    if (!ZONE_RE.test(label)) throw new Error(`FEED_ZONE_MAP: label "${label.slice(0, 40)}" must be 1-32 chars of A-Z a-z 0-9 space . _ : -`);
    return { pattern, label };
  });
}

const matches = (pattern: string, value: string) =>
  pattern === "*" ? true : pattern.endsWith("*") ? value.startsWith(pattern.slice(0, -1)) : pattern.startsWith("*") ? value.endsWith(pattern.slice(1)) : pattern === value;

/** Published label of a raw zone value: mapped label, else zone-<hash6> (salted), else "unassigned" when there is no value. */
export function publishedZone(rules: readonly ZoneRule[], salt: Buffer, raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) return "unassigned";
  for (const r of rules) if (matches(r.pattern, value)) return r.label;
  return `zone-${createHmac("sha256", salt).update(`zone|${value}`).digest("hex").slice(0, 6)}`;
}
