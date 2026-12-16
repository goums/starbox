import { BY_ID } from "./providers";
import type { ProviderId, Unit } from "./types";

export type SectorUnit = Unit & { sector?: string };
export const baseKey = (u: SectorUnit) => {
  const zone = u.project?.trim() || "";
  return u.sector ? `${u.sector}\0${zone}` : zone;
};
export const sectorKey = (name: string) => `\0${name}`;
export const SECTOR_EVENT = "starbox:sector";

/** Short field name shown next to a zone: "metadata.ci_router_env" -> "env", "label:project" -> "project", "name-prefix" -> "name prefix". */
export function sourceLabel(source?: string): string {
  if (!source || source === "none") return "";
  let s = source.replace(/^(metadata|label|labels|tags|meta)[.:]/, "");
  if (source === "name-prefix") return "name prefix";
  s = s.replace(/^ci_router_/, "");
  return s.replace(/[_-]/g, " ");
}

/** Keeps short zone names intact; shortens long ids to a prefix and the last 6 characters. */
export function shortZone(key: string, max = 24): string {
  if (key.length <= max) return key;
  return `${key.slice(0, max - 7).replace(/[-_.\s]+$/, "")}…${key.slice(-6)}`;
}

export interface ZoneSource { provider: ProviderId; source: string; label: string; n: number; sample?: string }

/** Which provider field produced this zone's name, per provider, most units first. */
export function zoneSources(members: Unit[]): ZoneSource[] {
  const by = new Map<string, ZoneSource>();
  for (const u of members) {
    const source = u.projectSource ?? "";
    const k = `${u.provider}|${source}`;
    const e = by.get(k) ?? { provider: u.provider, source, label: sourceLabel(source), n: 0, sample: u.project };
    e.n++; by.set(k, e);
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** "Munito · env", or the main source plus a count when several providers feed the zone ("Boat · project +4"); Unassigned explains itself. */
export function zoneSubtitle(key: string, members: Unit[]): string {
  if (!key || members.every(u => !sourceLabel(u.projectSource))) return "no project field";
  const parts = zoneSources(members).map((s) => `${BY_ID[s.provider].name} · ${s.label || "?"}`);
  const uniq = [...new Set(parts)];
  return uniq.length === 1 ? uniq[0] : `${uniq[0]} +${uniq.length - 1}`;
}

/** Full tooltip text for a zone label. */
export function zoneTitle(key: string, members: Unit[]): string {
  const src = zoneSources(members).map((s) => `${BY_ID[s.provider].name}: ${s.source || "(no source)"} (${s.n})`);
  return `${key || "Unassigned"}\n${src.join("\n")}`;
}

export const ZONE_EVENT = "starbox:zone";
