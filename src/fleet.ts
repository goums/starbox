import { ADAPTERS } from "./adapters";
import { setProxy } from "./net";
import type { ProviderId, Unit } from "./types";
import { ProviderError } from "./types";
import type { Settings } from "./store";

export type ProviderStatus = { state: "idle" | "loading" | "ok" | "auth" | "cors" | "error"; message?: string; count: number; at?: number };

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

export class LiveFleet {
  status = new Map<ProviderId, ProviderStatus>();
  private units = new Map<ProviderId, Unit[]>();
  private timer?: number;
  private ctl?: AbortController;
  constructor(private getSettings: () => Settings, private onUpdate: () => void) {}

  configured(): ProviderId[] { return Object.keys(this.getSettings().creds) as ProviderId[]; }
  all(): Unit[] { return inferProjects([...this.units.values()].flat()); }

  async refresh() {
    const s = this.getSettings();
    setProxy(s.proxyUrl);
    this.ctl?.abort();
    const ctl = (this.ctl = new AbortController());
    const ids = this.configured();
    for (const id of [...this.units.keys()]) if (!ids.includes(id)) { this.units.delete(id); this.status.delete(id); }
    await Promise.all(ids.map(async (id) => {
      const c = s.creds[id]!;
      this.status.set(id, { state: "loading", count: this.units.get(id)?.length ?? 0 });
      this.onUpdate();
      try {
        const list = await ADAPTERS[id].list(c, ctl.signal);
        this.units.set(id, list);
        this.status.set(id, { state: "ok", count: list.length, at: Date.now() });
      } catch (e) {
        if (ctl.signal.aborted) return;
        const pe = e as ProviderError;
        this.status.set(id, { state: pe.kind === "auth" ? "auth" : pe.kind === "cors" ? "cors" : "error", message: pe.message, count: this.units.get(id)?.length ?? 0, at: Date.now() });
      }
      this.onUpdate();
    }));
  }

  start() { this.stop(); void this.refresh(); this.timer = window.setInterval(() => void this.refresh(), Math.max(5, this.getSettings().pollSeconds) * 1000); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = undefined; this.ctl?.abort(); }
}
