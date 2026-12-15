import type { ProviderId, Unit } from "../types";

import { colors } from "./brand";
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
  return score <= 1 ? .7 : score <= 2 ? .9 : score <= 4 ? 1.15 : score <= 8 ? 1.5 : score <= 16 ? 2 : 2.6;
}

export interface Point { x: number; z: number }
export interface Slot extends Point { angle: number; distance: number; spin: number }
export interface Base extends Point {
  key: string;
  color: string;
  radius: number;
  members: Unit[];
  scale: number;
  modules: number;
  slots: Map<string, Slot>;
}

export const ringSpeed = .032;
function station(key: string, members: Unit[]): Base {
  const votes = new Map<ProviderId, number>();
  const slots = new Map<string, Slot>();
  const modules = Math.min(6, 3 + Math.floor(Math.sqrt(members.length) / 1.8));
  const scale = 1.04 + .16 * (modules - 3);
  const lanes: Unit[][] = [[], [], []];
  for (const u of members) {
    votes.set(u.provider, (votes.get(u.provider) || 0) + 1);
    lanes[u.state === "running" ? 1 : u.state === "stopped" ? 2 : 0].push(u);
  }
  let radius = 3.35 * scale, layer = 0;
  for (const [kind, list] of lanes.entries()) {
    list.sort((a, b) => tier(a) - tier(b) || a.id.localeCompare(b.id));
    const size = (u: Unit) => tier(u) * 1.03 + .17;
    for (let i = 0; i < list.length; layer++) {
      const first = i;
      let length = 0, extent = 0;
      while (i < list.length) {
        const r = size(list[i]);
        if (length + 2 * r > tau * (radius + r)) break;
        length += 2 * r; extent = r; i++;
      }
      const distance = radius + extent;
      const gap = (tau - length / distance) / (i - first);
      const spin = kind === 1 ? (layer % 2 ? -1 : 1) * Math.min(.19, 1.24 / distance) : kind === 0 ? ringSpeed : 0;
      let angle = hash(key) % 37 + layer * 2.4;
      for (let j = first; j < i; j++) {
        const ship = list[j], arc = size(ship) / distance;
        angle += arc;
        slots.set(ship.id, { x: Math.sin(angle) * distance, z: Math.cos(angle) * distance, distance, angle, spin });
        angle += arc + gap;
      }
      radius = distance + extent;
    }
  }
  const dominant = [...votes].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))[0][0];
  return { key, x: 0, z: 0, radius, scale, modules, color: colors[dominant], slots, members };
}

export function layout(units: Unit[]) {
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    const key = u.project?.trim() || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(u);
  }
  const bases = [...groups].sort(([a], [b]) => !a ? 1 : !b ? -1 : a.localeCompare(b))
    .map(([key, members]) => station(key, members));
  const n = bases.length;
  const rows = Math.max(1, Math.round(Math.sqrt(n)));
  const spans: Base[][] = [];
  let start = 0, z = 0;
  for (let row = 0; row < rows; row++) {
    const end = Math.round(n * (row + 1) / rows);
    const span = bases.slice(start, end);
    spans.push(span);
    start = end;
    const h = Math.max(0, ...span.map(b => b.radius));
    let x = -span.reduce((sum, b) => sum + b.radius + 1.25, 0);
    for (const b of span) {
      b.x = x + b.radius + 1.25 + (rows > 1 ? (row % 2 ? 1 : -1) * h * .25 : 0);
      b.z = z + h + (n === 1 ? 0 : Math.sin(hash(b.key) * 7) * 2.4);
      x += b.radius * 2 + 2.5;
    }
    z += h * 2 + 3.2;
  }
  for (const b of bases) b.z -= (z - 3.2) / 2;
  const roads: [Base, Base][] = [];
  spans.forEach((span, r) => span.forEach((b, i) => {
    if (i) roads.push([span[i - 1], b]);
    if (r && (i % 2 === 0 || span.length < 3)) {
      const above = spans[r - 1].slice().sort((a, c) => Math.abs(a.x - b.x) - Math.abs(c.x - b.x));
      roads.push([above[0], b]);
    }
  }));
  const width = Math.max(9, ...bases.map(b => Math.abs(b.x) + b.radius));
  const depth = Math.max(8, ...bases.map(b => Math.abs(b.z) + b.radius));
  return { bases, width, depth, roads };
}
export type Layout = ReturnType<typeof layout>;
