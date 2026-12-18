import type { ProviderId, Unit, UnitState } from "./types";
import { PROVIDERS } from "./providers";

const PROJECTS = ["api-gateway","web-frontend","ml-training","data-pipeline","mobile-app","docs-site","nightly-ci","billing-core"];
/** The provider field each adapter derives the zone from (demo mirrors the real adapters). */
const SOURCES: Partial<Record<ProviderId, string>> = {
  boat: "project", munito: "env", briq: "stack", instabox: "repo", luxor: "workspace", agents37: "template",
  runcloud: "fleet", lizard: "template", superserve: "project", orble: "project", depot: "org", styne: "project",
  avrea: "repo", groundbox: "repo",
};
const CI_ZONES = ["production", "staging", "scratch", "default", "ci-router-stg-7f3a9c21d84e", "run_01JHXQ8ZK4M2W9T6B3N5", "snap-0a1b2c3d4e5f6a7b"];
const CI_PROVIDERS = new Set<ProviderId>(["munito", "orble", "lizard", "runcloud"]);
const COMMANDS = ["npm test","pnpm build","pytest -x","cargo build --release","docker compose up","python train.py --epochs 40","bun run dev","go test ./...","terraform plan","vite build","playwright test","make -j8","npm run lint","uv run migrate","node worker.js"];
const REGIONS = ["us-east","us-west","eu-west","eu-central","ap-south","ap-northeast"];
const SIZES: Array<[number, number]> = [[1,2],[1,2],[2,4],[2,4],[2,8],[4,8],[4,16],[8,16],[8,32],[16,64],[32,128]];

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class DemoFleet {
  private units = new Map<string, Unit>();
  private r: () => number;
  private counter = 0;
  constructor(seed = 37, perProvider = 11) {
    this.r = rng(seed);
    for (const { id: p } of PROVIDERS) {
      const n = Math.max(3, Math.round(perProvider * (0.55 + this.r() * 0.9)));
      for (let i = 0; i < n; i++) this.spawn(p, true);
    }
  }
  private pick<T>(a: T[]) { return a[Math.floor(this.r() * a.length)]; }
  private spawn(provider: ProviderId, initial = false): Unit {
    const r = this.r;
    const [vcpu, memGb] = this.pick(SIZES);
    const projectRoll = r();
    const project = provider === "archil" || projectRoll < 0.18 ? undefined : CI_PROVIDERS.has(provider) ? this.pick(CI_ZONES) : this.pick(PROJECTS);
    const state: UnitState = initial ? (r() < 0.2 ? "stopped" : r() < 0.62 ? "running" : r() < 0.55 ? "sleeping" : r() < 0.8 ? "deploying" : "error") : "deploying";
    const idn = (++this.counter).toString(36).padStart(3, "0");
    const providerId = `${provider.slice(0, 3)}_${Math.floor(r() * 1e6).toString(36)}${idn}`;
    const u: Unit = {
      id: `${provider}:${providerId}`, provider, providerId,
      name: project ? `${project}-${this.pick(["worker","build","dev","preview","agent","runner"])}-${idn}` : `sbx-${idn}`,
      state, rawState: state, vcpu, memGb, diskGb: memGb * 8,
      region: this.pick(REGIONS),
      createdAt: new Date(Date.now() - Math.floor(r() * 36 * 3600e3)).toISOString(),
      command: state === "running" && r() < 0.7 ? this.pick(COMMANDS) : undefined,
      project, projectSource: project ? SOURCES[provider] ?? "project" : "none",
      metadata: project ? { project, owner: this.pick(["ana","kofi","li","sam","noor"]), ref: this.pick(["main","feat/rts","fix/leak","release"]) } : { note: "no labels" },
    };
    this.units.set(u.id, u);
    return u;
  }
  /** Stops one running unit (the demo kill trigger); false when nothing is running. */
  stopOne(): boolean {
    const running = [...this.units.values()].filter(u => u.state === "running");
    if (!running.length) return false;
    const u = this.pick(running);
    Object.assign(u, { state: "stopped", rawState: "stopped", command: undefined, stoppedAt: new Date().toISOString() });
    return true;
  }
  snapshot(): Unit[] { return [...this.units.values()].map((u) => ({ ...u, metadata: { ...u.metadata } })); }
  /** Random churn: one event per call. */
  tick(): Unit[] {
    const all = [...this.units.values()];
    const roll = this.r();
    if (roll < 0.22 || all.length < 40) this.spawn(this.pick(PROVIDERS).id);
    else if (roll < 0.36) { const u = this.pick(all); this.units.delete(u.id); }
    else {
      const u = this.pick(all);
      if (u.state === "deploying") { u.state = "running"; u.rawState = "running"; u.command = this.pick(COMMANDS); }
      else if (u.state === "running") { const roll = this.r(); if (roll < 0.08) { u.state = "stopped"; u.rawState = "stopped"; u.command = undefined; u.stoppedAt = new Date().toISOString(); } else if (roll < 0.4) { u.state = "sleeping"; u.rawState = "sleeping"; u.command = undefined; } else u.command = this.pick(COMMANDS); }
      else if (u.state === "sleeping") { u.state = "running"; u.rawState = "running"; u.command = this.pick(COMMANDS); }
      else if (u.state === "error") { u.state = "stopped"; u.rawState = "stopped"; u.command = undefined; u.stoppedAt = new Date().toISOString(); }
      else if (u.state === "stopped" && this.r() < 0.3) { this.units.delete(u.id); }
    }
    return this.snapshot();
  }
}
