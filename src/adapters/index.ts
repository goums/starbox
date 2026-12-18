import type { ProviderAdapter, ProviderId } from "../types";

/** Guarantees projectSource is present exactly when a (non-empty) project was found, and that missing sizes are undefined rather than 0. */
function normalised(a: ProviderAdapter): ProviderAdapter {
  return {
    ...a,
    async list(creds, signal, opts) {
      return (await a.list(creds, signal, opts)).map((u) => {
        const project = u.project === undefined || u.project === null || String(u.project) === "" ? undefined : String(u.project);
        return { ...u, project, projectSource: project === undefined ? undefined : u.projectSource, vcpu: u.vcpu || undefined, memGb: u.memGb || undefined, diskGb: u.diskGb || undefined };
      });
    },
  };
}
import { boatAdapter } from "./boat"; import { munitoAdapter } from "./munito"; import { briqAdapter } from "./briq";
import { instaboxAdapter } from "./instabox"; import { luxorAdapter } from "./luxor"; import { agents37Adapter } from "./agents37";
import { runcloudAdapter } from "./runcloud"; import { lizardAdapter } from "./lizard"; import { celestoAdapter } from "./celesto";
import { superserveAdapter } from "./superserve"; import { orbleAdapter } from "./orble"; import { depotAdapter } from "./depot"; import { styneAdapter } from "./styne"; import { avreaAdapter } from "./avrea"; import { archilAdapter } from "./archil"; import { groundboxAdapter } from "./groundbox";

const RAW: Record<ProviderId, ProviderAdapter> = {
  boat: boatAdapter, munito: munitoAdapter, briq: briqAdapter, instabox: instaboxAdapter, luxor: luxorAdapter,
  agents37: agents37Adapter, runcloud: runcloudAdapter, lizard: lizardAdapter, celesto: celestoAdapter,
  superserve: superserveAdapter, orble: orbleAdapter, depot: depotAdapter, styne: styneAdapter, avrea: avreaAdapter, archil: archilAdapter, groundbox: groundboxAdapter,
};

export const ADAPTERS = Object.fromEntries(Object.entries(RAW).map(([id, a]) => [id, normalised(a)])) as Record<ProviderId, ProviderAdapter>;
