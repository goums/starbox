import type { Unit } from "../types";
import { baseKey, type SectorUnit } from "../zones";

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
  key: string;
  zone: string;
  color: string;
  radius: number;
  halfWidth: number;
  members: Unit[];
  scale: number;
  slots: Map<string, Slot>;
}

export const deckAspect = 1.55;
export const corner = .48;
const palette = ["#44dcff", "#ac93ff", "#55ecac", "#ff8b57", "#ff6db1", "#68a4ff", "#f6c951", "#42e4d4"];
const flags = ["#78e7ff", "#83b9ff", "#ffa782", "#71ebc3", "#ff9bcf", "#c7a4ff", "#ffda83"];
export const sectorColor = (name: string) => flags[hash(name) % flags.length];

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
export function berth(turn: number, distance: number) {
  let step = (turn % 1) * perimeter;
  for (const e of edges) {
    if (step <= e.length) {
      return { x: (e.x + e.dx * step / e.length) * distance, z: (e.z + e.dz * step / e.length) * distance,
        angle: Math.atan2(e.dx, e.dz) };
    }
    step -= e.length;
  }
  return { x: 0, z: 0, angle: 0 };
}
function station(key: string, members: Unit[]): Base {
  const slots = new Map<string, Slot>();
  const scale = 1 + .08 * Math.min(3, Math.floor(Math.sqrt(members.length) / 1.8));
  const parked: Unit[] = [], patrol: Unit[] = [];
  for (const u of members) {
    (u.state === "running" && !u.command ? patrol : parked).push(u);
  }
  const priority = (u: Unit) => u.state === "stopped" ? 2 : u.state === "sleeping" ? 1 : 0;
  let radius = 3.32 * scale, patrolEdge = 0;
  for (const list of [parked, patrol]) {
    list.sort((a, b) => priority(a) - priority(b) || a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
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
  radius = Math.max(7, Math.ceil(Math.max(radius + .82, patrolEdge)));
  const zone = members[0].project?.trim() || "";
  return { key, zone, x: 0, z: 0, radius, halfWidth: radius * deckAspect, scale,
    color: zone ? palette[hash(key) % palette.length] : "#ff9b44", slots, members };
}

function cluster(units: SectorUnit[]) {
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    const key = baseKey(u);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(u);
  }
  const bases = [...groups].map(([key, members]) => station(key, members))
    .sort((a, b) => !a.zone ? 1 : !b.zone ? -1 : a.zone.localeCompare(b.zone));
  const taken = new Set<string>();
  for (const base of bases) {
    if (taken.size === palette.length) taken.clear();
    while (taken.has(base.color)) base.color = palette[(palette.indexOf(base.color) + 1) % palette.length];
    taken.add(base.color);
  }
  const n = bases.length;
  const rows = Math.max(1, Math.round(Math.sqrt(n) * (units[0]?.sector ? 1.2 : 1)));
  const spans: Base[][] = [];
  let start = 0, z = 0;
  for (let row = 0; row < rows; row++) {
    const end = Math.round(n * (row + 1) / rows);
    const span = bases.slice(start, end);
    spans.push(span);
    start = end;
    const h = Math.max(0, ...span.map(b => b.radius));
    let x = -span.reduce((sum, b) => sum + b.halfWidth + 3.25, 0);
    for (const b of span) {
      b.x = x + b.halfWidth + 3.25 + (rows > 1 ? (row % 2 ? 1 : -1) * h * .32 : 0);
      b.z = z + h + (n === 1 ? 0 : Math.sin(hash(b.key) * 7) * .87);
      x += b.halfWidth * 2 + 6.5;
    }
    z += h * 2 + 6;
  }
  for (const b of bases) b.z -= (z - 6) / 2;
  const roads: [Base, Base][] = [];
  spans.forEach((span, r) => span.forEach((b, i) => {
    if (i) roads.push([span[i - 1], b]);
    if (r && (i % 2 === 0 || span.length < 3)) {
      const above = spans[r - 1].slice().sort((a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x));
      roads.push([above[0], b]);
    }
  }));
  const width = Math.max(9, ...bases.map(b => Math.abs(b.x) + b.halfWidth));
  const depth = Math.max(8, ...bases.map(b => Math.abs(b.z) + b.radius));
  return { bases, width, depth, roads };
}

export function layout(units: SectorUnit[], portrait = false) {
  const groups = new Map<string, SectorUnit[]>();
  for (const u of units) {
    if (!u.sector) continue;
    if (!groups.has(u.sector)) groups.set(u.sector, []);
    groups.get(u.sector)!.push(u);
  }
  const sectors = [...groups].map(([name, members]) => ({ name, x: 0, z: 0, ...cluster(members) }));
  if (!sectors.length) return { ...cluster(units), sectors };
  const columns = portrait ? Math.floor(Math.sqrt(sectors.length)) : Math.ceil(Math.sqrt(sectors.length));
  const gap = 14, header = 12, rowGap = 9;
  let width = 0, depth = 0;
  for (let i = 0; i < sectors.length; i += columns) {
    const row = sectors.slice(i, i + columns);
    const rowDepth = Math.max(...row.map(s => s.depth));
    let x = -row.reduce((sum, s) => sum + s.width, (row.length - 1) * gap / 2);
    width = Math.max(width, -x);
    for (const s of row) {
      s.x = x + s.width;
      s.z = depth + rowDepth + header;
      x += 2 * s.width + gap;
    }
    depth += rowDepth * 2 + header + rowGap;
  }
  depth = (depth - rowGap) / 2;
  for (const s of sectors) {
    s.z -= depth;
    for (const b of s.bases) { b.x += s.x; b.z += s.z; }
  }
  return { bases: sectors.flatMap(s => s.bases), roads: sectors.flatMap(s => s.roads), width, depth, sectors };
}
export type Layout = ReturnType<typeof layout>;
