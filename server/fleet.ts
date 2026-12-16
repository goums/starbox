import { ADAPTERS } from "../src/adapters";
import { PROVIDER_ORDER, credsFromEnv } from "../src/envVars";
import { inferProjects } from "../src/projects";
import type { ProviderId, Unit } from "../src/types";
import { ProviderError } from "../src/types";

export type ServerProviderState = "not-configured" | "loading" | "ok" | "auth" | "forbidden" | "network" | "http" | "parse" | "error";
export interface ServerProviderStatus {
  id: ProviderId; configured: boolean; state: ServerProviderState; message?: string;
  /** Currently existing (non-stopped) units */
  count: number;
  /** Stopped/terminated units known at this provider; `stoppedKnown` is false until the first full listing finished */
  stopped: number; stoppedKnown: boolean;
  /** Stopped units included in the snapshot when it was requested with stopped=1 */
  stoppedShown: number;
  recentStopped: number;
  at?: number;
}
export interface FleetSnapshot { simbox: 1; starbox: 1; version: string; at: number; pollSeconds: number; stoppedIncluded: boolean; stoppedCap: number; providers: ServerProviderStatus[]; units: Unit[] }

const TIMEOUT_MS = 40_000;
/** Max stopped units drawn per provider, and max total drawn units, when the user reveals stopped ones. */
export const STOPPED_CAP_PER_PROVIDER = 150;
export const SCENE_CAP = 800;

const isStopped = (u: Unit) => u.state === "stopped";
const stoppedTime = (u: Unit) => Date.parse(u.stoppedAt ?? "") || Date.parse(u.createdAt ?? "") || 0;
const byNewest = (a: Unit, b: Unit) => stoppedTime(b) - stoppedTime(a);
const OBSERVED_TTL_MS = 6 * 60 * 60 * 1000;
const RECENT_CAP = 200;

export class ServerFleet {
  private statuses = new Map<ProviderId, ServerProviderStatus>();
  private active = new Map<ProviderId, Unit[]>();
  private stoppedUnits = new Map<ProviderId, Unit[]>();
  private observedStops = new Map<ProviderId, Map<string, Unit>>();
  private lastFull = new Map<ProviderId, number>();
  private inflight?: Promise<void>;
  private timer?: NodeJS.Timeout;

  constructor(private env: Record<string, string | undefined>, private pollSeconds = 15, private version = "0", private fullPollSeconds = 300) {
    for (const id of PROVIDER_ORDER) {
      const configured = !!credsFromEnv(id, env);
      this.statuses.set(id, { id, configured, state: configured ? "loading" : "not-configured", count: 0, stopped: 0, stoppedKnown: false, stoppedShown: 0, recentStopped: 0 });
    }
  }

  configuredIds(): ProviderId[] { return PROVIDER_ORDER.filter((id) => !!credsFromEnv(id, this.env)); }

  start(immediate = true) { if (immediate) void this.refresh(); this.timer = setInterval(() => void this.refresh(), this.pollSeconds * 1000); this.timer.unref?.(); }
  stop() { if (this.timer) clearInterval(this.timer); }

  refresh(forceFull = false): Promise<void> {
    this.inflight ??= this.run(forceFull).finally(() => { this.inflight = undefined; });
    return this.inflight;
  }

  private redact(message: string): string {
    let m = message;
    for (const id of PROVIDER_ORDER) { const c = credsFromEnv(id, this.env); if (c && c.token.length >= 6) m = m.split(c.token).join("***"); }
    return m.slice(0, 300);
  }

  private setStopped(id: ProviderId, stopped: Unit[]) {
    this.stoppedUnits.set(id, stopped.sort(byNewest));
    const observed = this.observedStops.get(id);
    for (const unit of stopped) observed?.delete(unit.id);
    const st = this.statuses.get(id)!;
    st.stopped = stopped.length; st.stoppedKnown = true;
  }

  private async fetchProvider(id: ProviderId, forceFull: boolean) {
    const creds = credsFromEnv(id, this.env)!;
    const adapter = ADAPTERS[id];
    const signal = () => AbortSignal.timeout(TIMEOUT_MS);
    const needFull = !adapter.activeFilter || forceFull || Date.now() - (this.lastFull.get(id) ?? 0) >= this.fullPollSeconds * 1000;
    if (adapter.activeFilter) {
      const list = await adapter.list(creds, signal(), { activeOnly: true });
      const next = list.filter((u) => !isStopped(u));
      const now = Date.now();
      const previous = this.active.get(id) ?? [];
      const observed = this.observedStops.get(id) ?? new Map<string, Unit>();
      const real = this.stoppedUnits.get(id) ?? [];
      const realIds = new Set(real.map((u) => u.id));
      for (const unit of previous) if (!next.some((u) => u.id === unit.id) && !realIds.has(unit.id)) {
        observed.set(unit.id, { ...unit, state: "stopped", rawState: "stopped", stoppedAt: new Date(now).toISOString() });
      }
      for (const unit of next) observed.delete(unit.id);
      for (const unit of real) observed.delete(unit.id);
      for (const [key, unit] of observed) if (now - (Date.parse(unit.stoppedAt ?? "") || now) > OBSERVED_TTL_MS) observed.delete(key);
      this.observedStops.set(id, observed);
      this.active.set(id, next);
      this.markOk(id);
      if (needFull) {
        try { this.setStopped(id, (await adapter.list(creds, signal())).filter(isStopped)); this.lastFull.set(id, Date.now()); } catch { /* keep the previous stopped info */ }
      }
    } else {
      const list = await adapter.list(creds, signal());
      this.active.set(id, list.filter((u) => !isStopped(u)));
      this.setStopped(id, list.filter(isStopped));
      this.markOk(id);
    }
  }

  private markOk(id: ProviderId) {
    const st = this.statuses.get(id)!;
    st.state = "ok"; st.message = undefined; st.count = this.active.get(id)?.length ?? 0; st.at = Date.now();
  }

  private async run(forceFull: boolean) {
    await Promise.all(this.configuredIds().map(async (id) => {
      try { await this.fetchProvider(id, forceFull); }
      catch (e) {
        const pe = e as ProviderError;
        const kind = pe instanceof ProviderError ? pe.kind : "error";
        const state: ServerProviderState = pe.status === 403 ? "forbidden" : kind === "auth" ? "auth" : kind === "cors" || kind === "network" ? "network" : kind === "http" ? "http" : kind === "parse" ? "parse" : "error";
        const msg = state === "network" ? `Could not reach the provider API from this machine (${pe.message})`
          : state === "forbidden" && !/not allowed/i.test(pe.message) ? `${id}: key not allowed to list sandboxes (wrong scope?)` : pe.message;
        const st = this.statuses.get(id)!;
        Object.assign(st, { state, message: this.redact(msg), at: Date.now() });
      }
    }));
  }

  snapshot(includeStopped = false, opts?: { recentMinutes?: number }): FleetSnapshot {
    let units: Unit[] = PROVIDER_ORDER.flatMap((id) => this.active.get(id) ?? []);
    const providers = PROVIDER_ORDER.map((id) => ({ ...this.statuses.get(id)!, stoppedShown: 0, recentStopped: 0 }));
    const now = Date.now();
    const stoppedByProvider = new Map<ProviderId, Unit[]>();
    for (const id of PROVIDER_ORDER) {
      const combined = new Map<string, Unit>();
      for (const u of this.stoppedUnits.get(id) ?? []) combined.set(u.id, u);
      for (const u of this.observedStops.get(id)?.values() ?? []) if (!combined.has(u.id)) combined.set(u.id, u);
      stoppedByProvider.set(id, [...combined.values()].sort(byNewest));
    }
    if (opts?.recentMinutes !== undefined) {
      const cutoff = now - opts.recentMinutes * 60_000;
      const eligible = PROVIDER_ORDER.flatMap((id) => stoppedByProvider.get(id) ?? [])
        .filter((u) => stoppedTime(u) >= cutoff && stoppedTime(u) <= now)
        .sort(byNewest).slice(0, RECENT_CAP);
      for (const u of eligible) providers.find((p) => p.id === u.provider)!.recentStopped++;
      units = units.concat(eligible.filter((u) => !units.some((active) => active.id === u.id)).slice(0, Math.max(0, SCENE_CAP - units.length)));
    }
    if (includeStopped) {
      let room = Math.max(0, SCENE_CAP - units.length);
      for (const p of providers) {
        const take = (stoppedByProvider.get(p.id) ?? []).slice(0, Math.min(STOPPED_CAP_PER_PROVIDER, room));
        room -= take.length; p.stoppedShown = take.length; units = units.concat(take);
      }
    }
    return { simbox: 1, starbox: 1, version: this.version, at: Date.now(), pollSeconds: this.pollSeconds, stoppedIncluded: includeStopped, stoppedCap: STOPPED_CAP_PER_PROVIDER, providers, units: inferProjects(units) };
  }
}
