export type ProviderId =
  | "boat" | "munito" | "briq" | "instabox" | "luxor" | "agents37" | "runcloud"
  | "lizard" | "celesto" | "superserve" | "orble" | "depot" | "styne";

export type UnitState = "running" | "sleeping" | "deploying" | "stopping" | "stopped" | "error";

/** One sandbox/VM, normalised across providers. */
export interface Unit {
  /** Globally unique: `${provider}:${providerId}` */
  id: string;
  provider: ProviderId;
  providerId: string;
  name: string;
  state: UnitState;
  /** Raw provider state string, for the selection panel */
  rawState?: string;
  vcpu?: number;
  memGb?: number;
  diskGb?: number;
  region?: string;
  /** ISO timestamp */
  createdAt?: string;
  /** Current command, only when the provider exposes it */
  command?: string;
  /** Project key used to group units into bases; undefined => "Unassigned" camp */
  project?: string;
  /** Where the project key came from: "label:project", "name-prefix", "repo", ... */
  projectSource?: string;
  /** Free-form metadata/labels/tags shown in the selection panel */
  metadata?: Record<string, string>;
}

export interface Credentials {
  /** API key / bearer token / OAuth access token */
  token: string;
  /** Optional extras (org id, account id, base URL override), keyed by field id */
  extra?: Record<string, string>;
}

export interface ProviderAdapter {
  id: ProviderId;
  /** Lists every currently existing sandbox for the account. Throws ProviderError on failure. */
  list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]>;
}

export class ProviderError extends Error {
  constructor(message: string, public kind: "auth" | "cors" | "network" | "http" | "parse", public status?: number) {
    super(message);
  }
}
