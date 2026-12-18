/** Zone values exist only inside the producer, to choose which units one deployment publishes (FEED_ZONE_INCLUDE / EXCLUDE, FEED_ZONE_FROM_NAME). Format v2 never publishes them. */

const matches = (pattern: string, value: string) =>
  pattern === "*" ? true : pattern.endsWith("*") ? value.startsWith(pattern.slice(0, -1)) : pattern.startsWith("*") ? value.endsWith(pattern.slice(1)) : pattern === value;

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
