import { FACTIONS, neighbours, type Combat } from "./factions";
import type { ProviderId, Unit } from "./types";

export const SKIRMISH_GAP: readonly [number, number] = [20_000, 40_000];
export const MAX_CONCURRENT = 2;
export const MAX_KILLS_WAITING = 6;
const KILL_PATIENCE = 20_000;
const EVENT_LIMIT = 25_000;

export interface Tick {
  /** Events the scene should start now. */
  start: Combat[];
  /** Units whose queued kill gave up waiting: show them stopped without a fight. */
  dropped: string[];
  /** Events that never reported done (hidden tab, scene error): treat them as finished. */
  expired: Combat[];
}

interface Running { event: Combat; deadline: number }

/** Decides when factions fight. It never touches unit state: kills only ask the scene to play an attack on a unit that has just stopped. */
export class Director {
  enabled: boolean;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly active = new Map<number, Running>();
  private waiting: { unit: Unit; since: number }[] = [];
  private fleet: Unit[] = [];
  private ready = new Map<ProviderId, number>();
  private due: number;
  private sequence = 0;

  constructor(options: { enabled?: boolean; now?: () => number; random?: () => number } = {}) {
    this.enabled = options.enabled ?? true;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.due = this.now() + this.gap();
  }

  private gap() { return SKIRMISH_GAP[0] + this.random() * (SKIRMISH_GAP[1] - SKIRMISH_GAP[0]); }
  private pick<T>(list: readonly T[]) { return list[Math.floor(this.random() * list.length)]; }
  get running() { return this.active.size; }
  get queued() { return this.waiting.length; }

  /** The fleet as drawn: ships that can fight are the running ones. */
  update(fleet: Unit[]) {
    this.fleet = fleet;
    this.ready = new Map();
    for (const u of fleet) if (u.state === "running") this.ready.set(u.provider, (this.ready.get(u.provider) ?? 0) + 1);
  }

  setEnabled(on: boolean): string[] {
    this.enabled = on;
    if (on) { this.due = Math.min(this.due, this.now() + this.gap()); return []; }
    const dropped = this.waiting.map(w => w.unit.id);
    this.waiting = [];
    return dropped;
  }

  private attackerFor(target: ProviderId): ProviderId | undefined {
    const near = neighbours(target).filter(p => this.ready.get(p));
    if (near.length) return this.pick(near);
    const far = FACTIONS.filter(p => p !== target && this.ready.get(p));
    return far.length ? this.pick(far) : undefined;
  }

  private pair(): [ProviderId, ProviderId] | undefined {
    const fighters = FACTIONS.filter(p => this.ready.get(p));
    const options = fighters.flatMap(a => neighbours(a).filter(b => a < b && this.ready.get(b)).map(b => [a, b] as [ProviderId, ProviderId]));
    if (!options.length) return;
    const [a, b] = this.pick(options);
    return this.random() < .5 ? [a, b] : [b, a];
  }

  private skirmish(): Combat | undefined {
    const pair = this.pair();
    if (!pair) return;
    const ships = Math.max(1, Math.min(2 + Math.floor(this.random() * 3), this.ready.get(pair[0])!, this.ready.get(pair[1])!));
    return { id: ++this.sequence, kind: "skirmish", attacker: pair[0], defender: pair[1], ships, seed: Math.floor(this.random() * 2 ** 31) };
  }

  /** A unit has just stopped. True when a neighbouring ship will attack it (the caller then keeps showing it alive until the impact). */
  queueKill(unit: Unit): boolean {
    if (!this.enabled || this.waiting.length >= MAX_KILLS_WAITING || !this.attackerFor(unit.provider)) return false;
    this.waiting.push({ unit, since: this.now() });
    return true;
  }

  /** Starts a skirmish now (the manual trigger); undefined when no two neighbouring factions have a running ship or two fights are on already. */
  trigger(): Combat | undefined {
    if (this.active.size >= MAX_CONCURRENT) return;
    const event = this.skirmish();
    if (event) this.register(event);
    return event;
  }

  private register(event: Combat) {
    this.active.set(event.id, { event, deadline: this.now() + EVENT_LIMIT });
  }

  finish(id: number) { this.active.delete(id); }

  tick(): Tick {
    const now = this.now();
    const result: Tick = { start: [], dropped: [], expired: [] };
    for (const [id, run] of this.active) {
      if (now >= run.deadline) { result.expired.push(run.event); this.active.delete(id); }
    }
    this.waiting = this.waiting.filter(w => {
      if (now - w.since < KILL_PATIENCE) return true;
      result.dropped.push(w.unit.id);
      return false;
    });
    while (this.active.size < MAX_CONCURRENT && this.waiting.length) {
      const { unit } = this.waiting.shift()!;
      const attacker = this.attackerFor(unit.provider);
      if (!attacker) { result.dropped.push(unit.id); continue; }
      const event: Combat = { id: ++this.sequence, kind: "kill", attacker, unitId: unit.id, seed: Math.floor(this.random() * 2 ** 31) };
      this.register(event);
      result.start.push(event);
    }
    if (this.enabled && now >= this.due && this.active.size < MAX_CONCURRENT) {
      const event = this.skirmish();
      if (event) { this.register(event); result.start.push(event); this.due = now + this.gap(); }
      else this.due = now + 5000;
    }
    return result;
  }
}
