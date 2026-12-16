import { brands } from "./scene/brand";
import type { ProviderId } from "./types";

export const PROVIDERS = (Object.keys(brands) as ProviderId[]).map(id => {
  const { name, label, chip, tagline } = brands[id];
  return { id, name, unitName: label, color: chip, tagline };
});

export const BY_ID = Object.fromEntries(PROVIDERS.map(p => [p.id, p])) as Record<ProviderId, typeof PROVIDERS[number]>;
