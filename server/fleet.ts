import { ADAPTERS } from "../src/adapters";
import { PROVIDER_ORDER, credsFromEnv } from "../src/envVars";
import { inferProjects } from "../src/projects";
import type { ProviderId, Unit } from "../src/types";
import { ProviderError } from "../src/types";

export type ServerProviderState = "not-configured" | "loading" | "ok" | "auth" | "network" | "http" | "parse" | "error";
export interface ServerProviderStatus { id: ProviderId; configured: boolean; state: ServerProviderState; message?: string; count: number; at?: number }
export interface FleetSnapshot { simbox: 1; version: string; at: number; pollSeconds: number; providers: ServerProviderStatus[]; units: Unit[] }

const TIMEOUT_MS = 25_000;

export class ServerFleet {
  private statuses = new Map<ProviderId, ServerProviderStatus>();
  private units = new Map<ProviderId, Unit[]>();
  private inflight?: Promise<void>;
  private timer?: NodeJS.Timeout;

  constructor(private env: Record<string, string | undefined>, private pollSeconds = 15, private version = "0") {
    for (const id of PROVIDER_ORDER) {
      const configured = !!credsFromEnv(id, env);
      this.statuses.set(id, { id, configured, state: configured ? "loading" : "not-configured", count: 0 });
    }
  }

  configuredIds(): ProviderId[] { return PROVIDER_ORDER.filter((id) => !!credsFromEnv(id, this.env)); }

  start() { void this.refresh(); this.timer = setInterval(() => void this.refresh(), this.pollSeconds * 1000); this.timer.unref?.(); }
  stop() { if (this.timer) clearInterval(this.timer); }

  refresh(): Promise<void> {
    this.inflight ??= this.run().finally(() => { this.inflight = undefined; });
    return this.inflight;
  }

  private redact(message: string): string {
    let m = message;
    for (const id of PROVIDER_ORDER) { const c = credsFromEnv(id, this.env); if (c && c.token.length >= 6) m = m.split(c.token).join("***"); }
    return m.slice(0, 300);
  }

  private async run() {
    await Promise.all(this.configuredIds().map(async (id) => {
      const creds = credsFromEnv(id, this.env)!;
      const prev = this.statuses.get(id)!;
      try {
        const list = await ADAPTERS[id].list(creds, AbortSignal.timeout(TIMEOUT_MS));
        this.units.set(id, list);
        this.statuses.set(id, { id, configured: true, state: "ok", count: list.length, at: Date.now() });
      } catch (e) {
        const pe = e as ProviderError;
        const kind = pe instanceof ProviderError ? pe.kind : "error";
        const state: ServerProviderState = kind === "auth" ? "auth" : kind === "cors" || kind === "network" ? "network" : kind === "http" ? "http" : kind === "parse" ? "parse" : "error";
        const msg = state === "network" ? `Could not reach the provider API from this machine (${pe.message})` : pe.message;
        this.statuses.set(id, { id, configured: true, state, message: this.redact(msg), count: this.units.get(id)?.length ?? 0, at: Date.now() });
        void prev;
      }
    }));
  }

  snapshot(): FleetSnapshot {
    const units = inferProjects(PROVIDER_ORDER.flatMap((id) => this.units.get(id) ?? []));
    return { simbox: 1, version: this.version, at: Date.now(), pollSeconds: this.pollSeconds, providers: PROVIDER_ORDER.map((id) => ({ ...this.statuses.get(id)! })), units };
  }
}
