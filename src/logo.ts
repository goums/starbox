import type { ProviderId } from "./types";
import { brands } from "./scene/brand";

/** Small original glyphs that evoke each ship's motif. Drawn here; no provider artwork is copied or fetched. */
const shapes: Record<ProviderId, (c: string, t: string) => string> = {
  boat: (c, t) => `<path d="M3 16h18l-3 4H6z" fill="${c}"/><path d="M12 3v11H6z" fill="${c}"/><path d="M13 6v8h5z" fill="${t}"/>`,
  munito: (c) => `<path d="M12 2l8 4v10l-8 6-8-6V6z" fill="${c}"/><path d="M8 14l4-6 4 6" fill="none" stroke="#fff" stroke-width="1.8"/>`,
  briq: (c) => `<rect x="4" y="3" width="7" height="18" rx="2" fill="${c}"/><rect x="12" y="4" width="8" height="7" rx="2" fill="${c}" opacity=".8"/><rect x="12" y="13" width="8" height="7" rx="2" fill="${c}" opacity=".8"/>`,
  instabox: (c) => `<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="${c}" stroke-width="2"/><rect x="8" y="9" width="8" height="6" fill="${c}"/>`,
  luxor: (c) => `<path d="M4 21L11 3v14zM20 21L13 6v15z" fill="${c}"/>`,
  agents37: (c) => `<path d="M12 3l9 16-9-4-9 4z" fill="${c}"/>`,
  runcloud: (c) => `<path d="M7 18a4 4 0 010-8 5 5 0 019-1 4.5 4.5 0 011 9z" fill="${c}"/>`,
  lizard: (c) => `<path d="M12 3c3 2 3 6 1 9 2 1 5 1 8 4-4 0-6-1-8-2-1 3-2 5-5 6 1-3 1-5 0-8-2 0-4-1-5-3 3 0 4-1 5-2 0-3 1-3 4-4z" fill="${c}"/>`,
  celesto: (c) => `<rect x="3" y="4" width="18" height="12" rx="2" fill="${c}"/><path d="M7 9l3 2-3 2" fill="none" stroke="#0a0a0a" stroke-width="1.6"/><rect x="5" y="18" width="14" height="3" rx="1" fill="${c}" opacity=".6"/>`,
  superserve: (c) => `<g fill="${c}"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></g>`,
  orble: (c) => `<rect x="4" y="3" width="16" height="12" rx="5" fill="${c}"/><circle cx="9" cy="9" r="1.6" fill="#0a0a0a"/><circle cx="15" cy="9" r="1.6" fill="#0a0a0a"/><rect x="5" y="16" width="14" height="5" rx="1.5" fill="${c}" opacity=".7"/>`,
  depot: (c) => `<path d="M3 5h14l4 3H3zM3 10.5h18v3H3zM3 16h14l4 3H3z" fill="${c}"/>`,
  styne: (c) => `<g fill="${c}"><path d="M12 2l4 5h-8zM22 12l-5 4V8zM12 22l-4-5h8zM2 12l5-4v8z"/></g><rect x="10" y="10" width="4" height="4" fill="#0a0a0a"/>`,
};

export function logoSvg(id: ProviderId, size = 20): string {
  const b = brands[id];
  return `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${shapes[id](b.chip, b.glow)}</svg>`;
}
