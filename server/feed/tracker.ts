import { ADAPTERS } from "../../src/adapters";
import type { ProviderId, Unit } from "../../src/types";
import { ProviderError } from "../../src/types";
import type { KeySet } from "./keys";

export type SetStatus = "pending" | "ok" | "auth" | "error";

/** Everything the producer remembers about one key set. Bounded: stopped units age out of the recent window. */
export class SetTracker {
  status: SetStatus = "pending";
  lastOk = 0;
  active = new Map<string, Unit>();
  /** Stopped units reported by the provider's full listing (with a stop time). */
  real = new Map<string, Unit>();
  /** Units that were live last poll and vanished (stop time = when we noticed). */
  observed = new Map<string, Unit>();
  private lastFull = 0;

  constructor(readonly set: KeySet) {}

  stopped(): Map<string, Unit> {
    const m = new Map(this.observed);
    for (const [k, u] of this.real) m.set(k, u);
    for (const k of this.active.keys()) m.delete(k);
    return m;
  }

  clear() { this.active.clear(); this.real.clear(); this.observed.clear(); }

  async poll(now: number, opts: { recentMs: number; fullEveryMs: number; timeoutMs: number; staleMs: number; maxUnits: number; run: <T>(fn: () => Promise<T>) => Promise<T> }): Promise<{ kind?: string; httpStatus?: number }> {
    const adapter = ADAPTERS[this.set.provider];
    const isStopped = (u: Unit) => u.state === "stopped";
    const cap = <T,>(l: T[]) => (l.length > opts.maxUnits ? l.slice(0, opts.maxUnits) : l);
    const signal = () => AbortSignal.timeout(opts.timeoutMs);
    try {
      if (adapter.activeFilter) {
        const next = (await opts.run(() => adapter.list(this.set.creds, signal(), { activeOnly: true }))).filter((u) => !isStopped(u)).slice(0, opts.maxUnits);
        const nextIds = new Set(next.map((u) => u.providerId));
        for (const [id, prev] of this.active) if (!nextIds.has(id) && !this.real.has(id)) this.observed.set(id, { ...prev, state: "stopped", stoppedAt: new Date(now).toISOString() });
        for (const id of nextIds) { this.observed.delete(id); this.real.delete(id); }
        this.active = new Map(next.map((u) => [u.providerId, u]));
        if (!this.lastFull || now - this.lastFull >= opts.fullEveryMs) {
          try {
            const stopped = cap((await opts.run(() => adapter.list(this.set.creds, signal()))).filter(isStopped));
            this.real = new Map(stopped.map((u) => [u.providerId, u]));
            for (const id of this.real.keys()) this.observed.delete(id);
            this.lastFull = now;
          } catch { /* keep the previous stopped info */ }
        }
      } else {
        const all = cap(await opts.run(() => adapter.list(this.set.creds, signal())));
        const next = all.filter((u) => !isStopped(u));
        const nextIds = new Set(next.map((u) => u.providerId));
        const allIds = new Set(all.map((u) => u.providerId));
        for (const [id, prev] of this.active) if (!nextIds.has(id) && !allIds.has(id)) this.observed.set(id, { ...prev, state: "stopped", stoppedAt: new Date(now).toISOString() });
        for (const id of nextIds) this.observed.delete(id);
        this.active = new Map(next.map((u) => [u.providerId, u]));
        this.real = new Map(all.filter(isStopped).map((u) => [u.providerId, u]));
        for (const id of this.real.keys()) this.observed.delete(id);
        this.lastFull = now;
      }
      this.status = "ok"; this.lastOk = now;
      this.prune(now, opts.recentMs);
      return {};
    } catch (e) {
      const pe = e as ProviderError;
      const isProviderError = pe instanceof ProviderError;
      this.status = isProviderError && pe.kind === "auth" ? "auth" : "error";
      if (this.lastOk && now - this.lastOk > opts.staleMs) this.clear();
      return { kind: isProviderError ? pe.kind : (e instanceof Error ? e.name : "error"), httpStatus: isProviderError ? pe.status : undefined };
    }
  }

  prune(now: number, recentMs: number) {
    const cutoff = now - recentMs;
    const stoppedTime = (u: Unit) => Date.parse(u.stoppedAt ?? "") || 0;
    for (const m of [this.real, this.observed]) for (const [k, u] of m) if (stoppedTime(u) < cutoff) m.delete(k);
  }
}

export const providerOf = (s: KeySet): ProviderId => s.provider;
