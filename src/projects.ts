import type { Unit } from "./types";

/** Groups unlabeled units by a shared name prefix (at least 2 units, prefix >= 3 chars) so bases still form without labels. */
export function inferProjects(units: Unit[]): Unit[] {
  const prefixOf = (n: string) => n.match(/^([a-z][a-z0-9]{2,}?)[-_./]/i)?.[1]?.toLowerCase();
  const counts = new Map<string, number>();
  for (const u of units) if (!u.project) { const p = prefixOf(u.name); if (p) counts.set(p, (counts.get(p) ?? 0) + 1); }
  return units.map((u) => {
    if (u.project) return u;
    const p = prefixOf(u.name);
    return p && (counts.get(p) ?? 0) >= 2 ? { ...u, project: p, projectSource: "name-prefix" } : u;
  });
}
