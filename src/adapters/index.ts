import type { ProviderAdapter, ProviderId } from "../types";
import { boatAdapter } from "./boat"; import { munitoAdapter } from "./munito"; import { briqAdapter } from "./briq";
import { instaboxAdapter } from "./instabox"; import { luxorAdapter } from "./luxor"; import { agents37Adapter } from "./agents37";
import { runcloudAdapter } from "./runcloud"; import { lizardAdapter } from "./lizard"; import { celestoAdapter } from "./celesto";
import { superserveAdapter } from "./superserve"; import { orbleAdapter } from "./orble"; import { depotAdapter } from "./depot"; import { styneAdapter } from "./styne";

export const ADAPTERS: Record<ProviderId, ProviderAdapter> = {
  boat: boatAdapter, munito: munitoAdapter, briq: briqAdapter, instabox: instaboxAdapter, luxor: luxorAdapter,
  agents37: agents37Adapter, runcloud: runcloudAdapter, lizard: lizardAdapter, celesto: celestoAdapter,
  superserve: superserveAdapter, orble: orbleAdapter, depot: depotAdapter, styne: styneAdapter,
};
