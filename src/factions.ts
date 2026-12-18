import type { Battlefield } from "./scene/Battlefield.contract";
import type { ProviderId } from "./types";

/** Home territory of every provider. Rows are laid out left to right; odd rows sit half a cell to the right (hex offset). Neighbours share a border and skirmish with each other. */
export const FACTION_GRID: ProviderId[][] = [
  ["munito", "briq", "styne", "archil", "groundbox", "depot"],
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


/** Each faction's own ladder of settlement names, tier 0 (empty) to 5 (largest). */
export const SETTLEMENTS: Record<ProviderId, readonly [string, string, string, string, string, string]> = {
  boat: ["Mooring", "Jetty", "Docks", "Harbour", "Port", "Armada"],
  munito: ["Pixel", "Cell", "Cube", "Vault", "Enclave", "Sovereign"],
  briq: ["Brick", "Stack", "Wall", "Fort", "Citadel", "Monolith"],
  instabox: ["Spark", "Cell", "Pack", "Battery", "Grid", "Reactor"],
  luxor: ["Oasis", "Obelisk", "Shrine", "Temple", "Pyramid", "Dynasty"],
  agents37: ["Safehouse", "Cell", "Squad", "Bureau", "Agency", "Directorate"],
  runcloud: ["Vapor", "Mist", "Cloud", "Front", "Storm", "Cyclone"],
  lizard: ["Burrow", "Den", "Lair", "Nest", "Colony", "Brood"],
  celesto: ["Star", "Pair", "Cluster", "Constellation", "Galaxy", "Cosmos"],
  superserve: ["Cairn", "Pillar", "Keep", "Bastion", "Bulwark", "Bedrock"],
  orble: ["Mote", "Orb", "Bubble", "Sphere", "Nebula", "Dyson Sphere"],
  depot: ["Crate", "Pallet", "Bay", "Warehouse", "Freight Yard", "Mega-Depot"],
  styne: ["Probe", "Sample", "Lab", "Range", "Institute", "Observatory"],
  avrea: ["Waypoint", "Relay", "Station", "Terminal", "Hub", "Spaceport"],
  archil: ["Shelf", "Stack", "Vault", "Archive", "Library", "Ark"],
  groundbox: ["Plot", "Footing", "Foundation", "Build Yard", "Runway", "Groundworks"],
};
export const settlementName = (provider: ProviderId, tier: number) => SETTLEMENTS[provider][Math.max(0, Math.min(5, tier))];
/** Name and tier together, so growth stays readable: "Docks · T3". */
export const settlementLabel = (provider: ProviderId, tier: number) => `${settlementName(provider, tier)} · T${tier}`;

export const FACTION_EVENT = "starbox:faction";

/** One piece of combat for the scene to play. Neither kind changes any unit state on its own. */
export type Combat =
  | { id: number; kind: "skirmish"; attacker: ProviderId; defender: ProviderId; ships: number; seed: number }
  | { id: number; kind: "kill"; attacker: ProviderId; unitId: string; seed: number };

/** Where a sound happens, for stereo placement and loudness. */
export interface SoundPoint {
  /** Horizontal screen position of the source, -1 (left edge) to 1 (right edge); beyond +-1 when off screen. */
  pan: number;
  /** 0 to 1: how loud it should be from where the camera is (1 close up and centred, small when zoomed out or off screen). */
  near: number;
}

export interface CombatHooks {
  /** A laser volley was fired (for sound). May be called many times; the scene throttles it to at most ~6 per second. `at` is where the shooter is on screen. */
  onShot?: (at?: SoundPoint) => void;
  /** Kill only: the target is hit. Always called exactly once before `done`, even when the scene skipped the fight. `at` is where the explosion is on screen (absent when skipped). */
  onImpact?: (at?: SoundPoint) => void;
  /** Always called exactly once, when the scene has finished (or skipped) the event. */
  done: () => void;
}

/** What createBattlefield returns: the base contract plus combat playback. */
export interface FactionField extends Battlefield {
  playCombat(event: Combat, hooks: CombatHooks): void;
}
