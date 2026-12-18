import type { ProviderId, Unit } from "../types";
import { borders, FACTION_GRID, FACTIONS, townTier } from "../factions";
import { brands } from "./brand";

export { colors } from "./brand";
export const tau = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
export function hash(key: string) {
  let h = 17;
  for (let i = 0; i < key.length; ++i) h = (Math.imul(h, 31) + key.charCodeAt(i)) >>> 0;
  return h;
}
export function random(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}
export function tier(u: Unit) {
  const score = Math.max(u.vcpu || 0, (u.memGb || 0) / 2) || 4;
  return score <= 1 ? 1 : score <= 2 ? 1.14 : score <= 4 ? 1.31 : score <= 8 ? 1.5 : score <= 16 ? 1.75 : 2;
}

export interface Point { x: number; z: number }
export interface Slot extends Point { turn: number; distance: number; spin: number }
export interface Base extends Point {
  /** The faction's provider id. */
  key: ProviderId;
  provider: ProviderId;
  /** Running VMs of this faction. */
  running: number;
  /** Town tier from the running count: 0 outpost .. 5 capital (see townTier). */
  tier: number;
  color: string;
  radius: number;
  halfWidth: number;
  members: Unit[];
  scale: number;
  slots: Map<string, Slot>;
}

export const deckAspect = 1.55;
export const corner = .48;

export function outline(w: number, h: number, cut: number): [number, number][] {
  return [[-w + cut, -h], [w - cut, -h], [w, -h + cut], [w, h - cut],
    [w - cut, h], [-w + cut, h], [-w, h - cut], [-w, -h + cut]];
}
const route = outline(deckAspect, 1, corner);
const edges = route.map(([x, z], i) => {
  const [a, b] = route[(i + 1) % route.length];
  return { x, z, dx: a - x, dz: b - z, length: Math.hypot(a - x, b - z) };
});
const perimeter = edges.reduce((n, edge) => n + edge.length, 0);
export function berth(turn: number, distance: number, result = { x: 0, z: 0, angle: 0 }) {
  let step = (turn % 1) * perimeter;
  for (const e of edges) {
    if (step <= e.length) {
      result.x = (e.x + e.dx * step / e.length) * distance;
      result.z = (e.z + e.dz * step / e.length) * distance;
      result.angle = Math.atan2(e.dx, e.dz);
      return result;
    }
    step -= e.length;
  }
  result.x = result.z = result.angle = 0;
  return result;
}
function station(provider: ProviderId, members: Unit[]): Base {
  const slots = new Map<string, Slot>();
  const running = members.filter(u => u.state === "running").length;
  const level = townTier(running);
  const scale = [.62, .8, .92, 1.04, 1.16, 1.3][level];
  const parked: Unit[] = [], patrol: Unit[] = [];
  for (const u of members) {
    (u.state === "running" && !u.command ? patrol : parked).push(u);
  }
  const priority = (u: Unit) => u.state === "stopped" ? 2 : u.state === "sleeping" ? 1 : 0;
  let radius = 3.32 * scale, patrolEdge = 0;
  for (const list of [parked, patrol]) {
    list.sort((a, b) => priority(a) - priority(b) || a.id.localeCompare(b.id));
    const moving = list === patrol;
    if (moving && list.length) radius += .27;
    const size = (u: Unit) => tier(u) + .19;
    for (let i = 0; i < list.length;) {
      const first = i;
      let length = 0, extent = 0;
      while (i < list.length) {
        const r = size(list[i]);
        if (length + 2 * r > perimeter * (radius + Math.max(extent, r))) break;
        length += 2 * r; extent = Math.max(r, extent); i++;
      }
      if (i < list.length && !moving) {
        const n = Math.max(1, Math.min(Math.floor((list.length - first) * .48), Math.floor((i - first) * .86)));
        while (i > first + n) length -= 2 * size(list[--i]);
      }
      const outerPatrol = moving && i === list.length;
      const distance = outerPatrol ? Math.max(radius + 1, length / perimeter, 5.7 * scale) : radius + extent;
      const gap = (1 - length / (perimeter * distance)) / (i - first);
      const spin = moving ? 1.55 / (perimeter * distance) : 0;
      let turn = gap / 2;
      for (let j = first; j < i; j++) {
        const ship = list[j], arc = size(ship) / (distance * perimeter);
        turn += arc;
        const { x, z } = berth(turn, distance);
        slots.set(ship.id, { x, z, distance, turn, spin });
        turn += arc + gap;
      }
      if (outerPatrol) patrolEdge = distance;
      else radius = distance + extent;
    }
  }
  radius = Math.max([5.2, 7, 7.6, 8.6, 10, 11.5][level], Math.ceil(Math.max(radius + .82, patrolEdge)));
  return { key: provider, provider, x: 0, z: 0, radius, halfWidth: radius * deckAspect, scale, running, tier: level,
    color: brands[provider].chip, slots, members };
}

function cluster(units: Unit[], portrait: boolean) {
  const groups = new Map<ProviderId, Unit[]>(FACTIONS.map(id => [id, []]));
  for (const u of units) groups.get(u.provider)?.push(u);
  const bases = new Map(FACTIONS.map(id => [id, station(id, groups.get(id)!)]));
  const grid = portrait ? FACTION_GRID[0].map((_, c) => FACTION_GRID.flatMap(row => row.slice(c, c + 1))) : FACTION_GRID;
  const spans = grid.map(row => row.map(id => bases.get(id)!));
  const gap = 6.5;
  let z = 0;
  spans.forEach((span, row) => {
    const h = Math.max(...span.map(b => b.radius));
    let x = -span.reduce((sum, b) => sum + b.halfWidth + gap / 2, 0);
    for (const b of span) {
      b.x = x + b.halfWidth + gap / 2 + (row % 2 ? 1 : -1) * h * .32;
      b.z = z + h + Math.sin(hash(b.key) * 7) * .87;
      x += b.halfWidth * 2 + gap;
    }
    z += h * 2 + 6;
  });
  const all = [...bases.values()];
  for (const b of all) b.z -= (z - 6) / 2;
  const roads = borders.map(([a, b]) => [bases.get(a)!, bases.get(b)!] as [Base, Base]);
  const width = Math.max(9, ...all.map(b => Math.abs(b.x) + b.halfWidth));
  const depth = Math.max(8, ...all.map(b => Math.abs(b.z) + b.radius));
  return { bases: FACTIONS.map(id => bases.get(id)!), width, depth, roads };
}

export function layout(units: Unit[], portrait = false) {
  return cluster(units, portrait);
}
export type Layout = ReturnType<typeof layout>;
