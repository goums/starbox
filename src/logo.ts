import type { ProviderId } from "./types";
import { brands } from "./scene/brand";

/** Small original glyphs that evoke each ship's motif. Drawn here; no provider artwork is copied or fetched. */
const shapes: Record<ProviderId, (c: string, t: string) => string> = {
  boat: (c, t) => `<path fill="${c}" d="M2 16h20l-4 5H5zM7 2l13 12H7z"/><path stroke="${t}" stroke-width="2" d="M7 2v13"/>`,
  munito: (c, t) => `<path fill="${c}" d="m12 2 9 5v10l-9 5-9-5V7z"/><path fill="${t}" d="M9 9h6v6H9z"/>`,
  briq: c => `<path fill="${c}" fill-rule="evenodd" d="M4 5h3V3h3v2h4V3h3v2h3v9H4zM7 8v3h3V8zm7 0v3h3V8zM2 16h20v5H2z"/>`,
  instabox: c => `<path fill="${c}" fill-rule="evenodd" d="M6 3h12l3 3v12l-3 3H6l-3-3V6zM11 5l-5 9h5l-2 6 9-10h-5l3-5z"/>`,
  luxor: c => `<path fill="${c}" d="m2 2 10 14L22 2 12 22zM12 4l2 5-2 4-2-4z"/>`,
  agents37: (c, t) => `<path fill="${c}" d="M7 22C-2 15 1 3 12 3s14 12 5 19c3-8-1-12-5-12S4 14 7 22z"/><path stroke="${t}" stroke-width="2" d="M9 13h6"/>`,
  runcloud: (c, t) => `<path fill="${c}" d="M6 16a4 4 0 0 1 0-8 6 6 0 0 1 12 0 4 4 0 0 1 0 8z"/><path stroke="${t}" stroke-width="2" d="M7 19h10"/>`,
  lizard: c => `<path fill="${c}" d="M12 2c4 0 3 4 2 5l6-2v3l-6 2v2l6 2v3l-6-2c-1 6-7 3-8 7-1-5 5-4 4-7l-6 2v-3l6-2v-2L4 8V5l6 2c-1-1-2-5 2-5z"/>`,
  celesto: (c, t) => `<path fill="${c}" d="M2 14 7 5h10l5 9-4 5H6z"/><path fill="none" stroke="${t}" stroke-width="2" d="m7 9 3 3-3 3m5 0h5"/>`,
  superserve: c => `<path fill="${c}" d="M2 4h6v16H2zm14 0h6v16h-6zM9 10l6-2v4l-6 3z"/>`,
  orble: c => `<path fill="${c}" fill-rule="evenodd" d="M5 3h14v5h3v4h-3v3H5v-3H2V8h3zM8 7v4h3V7zm5 0v4h3V7zM3 17h8v4H3zm10 0h8v4h-8z"/>`,
  depot: (c, t) => `<path fill="${c}" d="M2 3h5l3 9v9l-8-9zm20 0h-5l-3 9v9l8-9z"/><path fill="${t}" d="M10 5h4l-2 15z"/>`,
  styne: (c, t) => `<path fill="${c}" d="M6 3h9v5H9zm15 3v9h-5V9zm-3 15H9v-5h6zM3 18V9h5v6z"/><path fill="${t}" d="M10 10h4v4h-4z"/>`,
  avrea: (c, t) => `<path fill="${c}" d="M2 20v-5L8 6V3h3v4h2V3h3v3l6 9v5l-6-4-4 6-4-6z"/><path stroke="${t}" stroke-width="2" fill="none" d="m8 11 4 3 4-3"/>`,
  archil: (c, t) => `<path stroke="${c}" stroke-width="3" fill="none" d="M4 13V9a8 7 0 0 1 16 0v4M3 17q9 6 18 0"/><ellipse fill="${c}" cx="12" cy="13" rx="10" ry="3.5"/><ellipse fill="${t}" cx="12" cy="13" rx="3" ry="1.5"/>`,
};

export function logoSvg(id: ProviderId, size = 20): string {
  const b = brands[id];
  return `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${shapes[id](b.chip, b.glow)}</svg>`;
}
