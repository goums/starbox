export type ProviderId =
  | "boat" | "munito" | "briq" | "instabox" | "luxor" | "agents37" | "runcloud"
  | "lizard" | "celesto" | "superserve" | "orble" | "depot" | "styne" | "avrea" | "archil" | "groundbox";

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
  /** ISO timestamp of when the unit stopped, ended, or was destroyed. */
  stoppedAt?: string;
  /** Feed units only: coarse age (0 under 5 min, 1 to 30 min, 2 to 2 h, 3 over 2 h) instead of a start time. */
  ageBucket?: number;
  /** Feed units only: coarse time since the unit stopped (1 under 5 min, 2 to 15 min, 3 to 30 min). */
  stoppedBucket?: number;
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

export interface ListOptions {
  /** Ask the provider API to skip stopped/terminated sandboxes when it supports a server-side state filter. Adapters without one return everything. */
  activeOnly?: boolean;
}

export interface ProviderAdapter {
  id: ProviderId;
  /** True when `list(..., {activeOnly: true})` really filters server-side (cheaper than listing everything). */
  activeFilter?: boolean;
  /** Lists the account's sandboxes. Throws ProviderError on failure. */
  list(creds: Credentials, signal?: AbortSignal, opts?: ListOptions): Promise<Unit[]>;
}

export class ProviderError extends Error {
  constructor(message: string, public kind: "auth" | "cors" | "network" | "http" | "parse", public status?: number) {
    super(message);
  }
}
