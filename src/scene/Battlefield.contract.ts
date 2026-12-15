import type { Unit, ProviderId } from "../types";

/** The 3D scene contract. Implemented in src/scene/Battlefield.ts. */
export interface BattlefieldOptions {
  container: HTMLElement;
  /** Called when the user clicks a unit (or null on empty ground click). */
  onSelect: (unit: Unit | null) => void;
  /** Called on every click on a unit (including re-clicks of the selected one) so the app can play a voice line. */
  onUnitClick: (unit: Unit) => void;
  onHover?: (unit: Unit | null) => void;
}

export interface Battlefield {
  /** Replace the full set of units. The scene diffs by Unit.id: new -> spawn animation, missing -> despawn animation, changed -> update state/bubble/size. Re-clustering into bases must animate smoothly. */
  setUnits(units: Unit[]): void;
  select(id: string | null): void;
  /** Providers currently hidden (filter). Optional. */
  setProviderFilter?(visible: Set<ProviderId> | null): void;
  /** Fly the camera to a base/unit. */
  focus(id: string): void;
  dispose(): void;
}
