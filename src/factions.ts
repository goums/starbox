import type { Battlefield } from "./scene/Battlefield.contract";
import type { ProviderId } from "./types";

/** Home territory of every provider. Rows are laid out left to right; odd rows sit half a cell to the right (hex offset). Neighbours share a border and skirmish with each other. */
export const FACTION_GRID: ProviderId[][] = [
  ["munito", "briq", "styne", "archil", "depot"],
  ["luxor", "boat", "instabox", "orble", "avrea"],
  ["agents37", "superserve", "celesto", "lizard", "runcloud"],
];
export const FACTIONS: ProviderId[] = FACTION_GRID.flat();

const cells = new Map<ProviderId, [number, number]>();
FACTION_GRID.forEach((row, r) => row.forEach((id, c) => cells.set(id, [r, c])));
const edges = new Map<ProviderId, ProviderId[]>(FACTIONS.map(id => [id, []]));
const at = (r: number, c: number) => FACTION_GRID[r]?.[c];
for (const id of FACTIONS) {
  const [r, c] = cells.get(id)!;
  const slant = r % 2 ? [0, 1] : [-1, 0];
  const list = [at(r, c - 1), at(r, c + 1), ...[r - 1, r + 1].flatMap(row => slant.map(d => at(row, c + d)))];
  edges.set(id, list.filter((p): p is ProviderId => !!p));
}

export const neighbours = (id: ProviderId): readonly ProviderId[] => edges.get(id) ?? [];
export const borders: readonly [ProviderId, ProviderId][] = FACTIONS.flatMap(a => neighbours(a).filter(b => a < b).map(b => [a, b] as [ProviderId, ProviderId]));

/** Town size from the number of running VMs: 0 outpost, 1 camp, 2 village, 3 town, 4 city, 5 capital. */
export const TOWN_STEPS = [1, 3, 8, 20, 50] as const;
export const townTier = (running: number) => TOWN_STEPS.filter(n => running >= n).length;
export const TOWN_NAMES = ["Outpost", "Camp", "Village", "Town", "City", "Capital"] as const;

export const FACTION_EVENT = "starbox:faction";

/** One piece of combat for the scene to play. Neither kind changes any unit state on its own. */
export type Combat =
  | { id: number; kind: "skirmish"; attacker: ProviderId; defender: ProviderId; ships: number; seed: number }
  | { id: number; kind: "kill"; attacker: ProviderId; unitId: string; seed: number };

export interface CombatHooks {
  /** A laser volley was fired (for sound). May be called many times; the scene throttles it to at most ~6 per second. */
  onShot?: () => void;
  /** Kill only: the target is hit. Always called exactly once before `done`, even when the scene skipped the fight. */
  onImpact?: () => void;
  /** Always called exactly once, when the scene has finished (or skipped) the event. */
  done: () => void;
}

/** What createBattlefield returns: the base contract plus combat playback. */
export interface FactionField extends Battlefield {
  playCombat(event: Combat, hooks: CombatHooks): void;
}
