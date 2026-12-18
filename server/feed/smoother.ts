import type { Unit, UnitState } from "../../src/types";

export interface Slot { unit: Unit; published?: UnitState; target: UnitState | "gone"; due: number; firstSeen: number; changes: number }

/**
 * Delays what the feed shows. A unit appears, changes state and disappears up to the configured maximum (60 s by default) after the provider said so (a different pseudo-random delay for each unit and each change),
 * so a state change in the feed never lines up with the real event time. The first poll after a start publishes everything at once (there is no history to protect).
 */
export class Smoother {
  private readonly slots = new Map<string, Slot>();
  private seeded = false;

  update(now: number, observed: Map<string, { unit: Unit; state: UnitState }>, delay: (key: string, change: number) => number): Map<string, Slot> {
    for (const [key, { unit, state }] of observed) {
      let slot = this.slots.get(key);
      if (!slot) { slot = { unit, published: this.seeded ? undefined : state, target: state, due: now + (this.seeded ? delay(key, 0) : 0), firstSeen: now, changes: 0 }; this.slots.set(key, slot); }
      slot.unit = unit;
      if (state !== slot.target) { slot.target = state; slot.due = now + delay(key, ++slot.changes); }
    }
    for (const [key, slot] of this.slots) {
      if (!observed.has(key) && slot.target !== "gone") { slot.target = "gone"; slot.due = now + delay(key, ++slot.changes); }
      if (slot.target === slot.published) continue;
      if (slot.due > now) continue;
      if (slot.target === "gone") this.slots.delete(key);
      else slot.published = slot.target;
    }
    this.seeded = true;
    const out = new Map<string, Slot>();
    for (const [key, slot] of this.slots) if (slot.published) out.set(key, slot);
    return out;
  }
}
