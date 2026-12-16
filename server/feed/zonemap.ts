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

/** FEED_ZONE_INCLUDE / FEED_ZONE_EXCLUDE: comma separated patterns (exact, `prefix*`, `*suffix`, `*`) or a JSON array, matched against the RAW zone value before any mapping. The literal `unassigned` selects units that have no zone value. */
export function parseZonePatterns(input: string | readonly string[] | undefined, name = "FEED_ZONE_INCLUDE"): string[] {
  if (input === undefined) return [];
  let list: unknown[];
  if (typeof input !== "string") list = [...input];
  else if (input.trim().startsWith("[")) {
    let parsed: unknown;
    try { parsed = JSON.parse(input); } catch { throw new Error(`${name} is not valid JSON`); }
    if (!Array.isArray(parsed)) throw new Error(`${name} must be an array`);
    list = parsed;
  } else list = input.split(",");
  const out = list.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean);
  if (out.some((p) => p.length > 128)) throw new Error(`${name}: pattern too long`);
  if (list.some((p) => typeof p !== "string")) throw new Error(`${name}: patterns must be strings`);
  return out;
}

export function zoneSelected(include: readonly string[], exclude: readonly string[], raw: string | undefined): boolean {
  const value = raw?.trim();
  const selected = (p: string) => (p === "unassigned" ? !value : matches(p, value ?? ""));
  if (include.length && !include.some(selected)) return false;
  return !exclude.some(selected);
}

export interface NameZoneRule { pattern: string; zone: string }

/** FEED_ZONE_FROM_NAME: `ci-router-prd-*=production,ci-router-stg-*=staging` (or a JSON object). For units whose provider gives no zone value, the first rule whose pattern (exact, `prefix*`, `*suffix`, `*`) matches the unit NAME supplies the raw zone. Names are used only inside the producer and never published. */
export function parseNameZones(input: string | Record<string, string> | undefined): NameZoneRule[] {
  if (input === undefined || input === "") return [];
  let entries: Array<[string, string]>;
  if (typeof input === "object") entries = Object.entries(input);
  else if (input.trim().startsWith("{")) {
    let obj: unknown;
    try { obj = JSON.parse(input); } catch { throw new Error("FEED_ZONE_FROM_NAME is not valid JSON"); }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("FEED_ZONE_FROM_NAME must be an object");
    entries = Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, String(v)]);
  } else entries = input.split(",").map((p) => p.trim()).filter(Boolean).map((p) => { const i = p.indexOf("="); if (i < 1) throw new Error(`FEED_ZONE_FROM_NAME entry without "=": ${p.slice(0, 24)}`); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; });
  return entries.map(([pattern, zone]) => {
    if (!pattern || pattern.length > 128 || !zone || zone.length > 128) throw new Error("FEED_ZONE_FROM_NAME: bad entry");
    return { pattern, zone };
  });
}

export function nameZone(rules: readonly NameZoneRule[], name: string | undefined): string | undefined {
  const value = name?.trim();
  if (!value) return undefined;
  return rules.find((r) => matches(r.pattern, value))?.zone;
}
