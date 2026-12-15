import type { ProviderId, Unit } from "../types";

export const colors: Record<ProviderId, string> = {
  boat: "#1e90ff", munito: "#e0533d", briq: "#ff9f1a", instabox: "#f6d743",
  luxor: "#d9b44a", agents37: "#4a5568", runcloud: "#7fd6ff", lizard: "#3ddc84",
  celesto: "#a77bff", superserve: "#ff4fa3", orble: "#19e6d3", depot: "#a1887f", styne: "#ff9eb5",
};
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
export interface Base extends Point {
  key: string;
  color: string;
  radius: number;
  members: Unit[];
  slots: Map<string, Point>;
}

function camp(key: string, members: Unit[]): Base {
  const votes = new Map<ProviderId, number>();
  const slots = new Map<string, Point>();
  const bySize = members.slice().sort((a, b) => tier(b) - tier(a) || a.id.localeCompare(b.id));
  const occupied: (Point & { r: number })[] = [];
  let radius = 5;
  for (const u of bySize) {
    votes.set(u.provider, (votes.get(u.provider) || 0) + 1);
    const r = tier(u) * .87 + .28;
    const phase = hash(u.id) % 1024 / 1024 * tau;
    for (let i = 0;; i++) {
      const a = phase + i * 2.39996;
      const d = Math.sqrt(6 + i * .38);
      const x = Math.sin(a) * d, z = Math.cos(a) * d - .25;
      if (Math.hypot(x, z + 1.25) < 2.45 + r || z < -2.2 && Math.abs(x) < 4 + r) continue;
      if (occupied.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (r + o.r) ** 2)) continue;
      occupied.push({ x, z, r });
      slots.set(u.id, { x, z });
      radius = Math.max(radius, d + r);
      break;
    }
  }
  const dominant = [...votes].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))[0][0];
  return { key, x: 0, z: 0, radius: Math.ceil(radius), color: colors[dominant], slots, members };
}

export function layout(units: Unit[]) {
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    const key = u.project?.trim() || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(u);
  }
  const bases = [...groups].sort(([a], [b]) => !a ? 1 : !b ? -1 : a.localeCompare(b))
    .map(([key, members]) => camp(key, members));
  const n = bases.length;
  const rows = Math.max(1, Math.round(Math.sqrt(n / 1.31)));
  const spans: Base[][] = [];
  let start = 0, z = 0;
  for (let row = 0; row < rows; row++) {
    const end = Math.round(n * (row + 1) / rows);
    const span = bases.slice(start, end);
    spans.push(span);
    start = end;
    const h = Math.max(0, ...span.map(b => b.radius));
    let x = -span.reduce((sum, b) => sum + b.radius + 1.85, 0);
    for (const b of span) {
      b.x = x + b.radius + 1.85 + (rows > 1 ? (row % 2 ? 1 : -1) : 0);
      b.z = z + h + Math.sin(hash(b.key) * 7) * .9;
      x += b.radius * 2 + 3.7;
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
