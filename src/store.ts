import type { Credentials, ProviderId } from "./types";

const KEY = "sandbox-rts:v1";

export interface Settings {
  creds: Partial<Record<ProviderId, Credentials & { via?: "key" | "oauth" }>>;
  demo: boolean;
  /** Optional user-supplied CORS proxy base URL. Off by default. Requests go: proxyUrl + encodeURIComponent(url). */
  proxyUrl?: string;
  /** Polling interval in seconds */
  pollSeconds: number;
  /** OAuth dynamic-registration client ids, keyed by provider */
  oauthClients?: Partial<Record<ProviderId, string>>;
}

const defaults = (): Settings => ({ creds: {}, demo: false, pollSeconds: 20 });

export function load(): Settings {
  try { return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return defaults(); }
}
export function save(s: Settings) { localStorage.setItem(KEY, JSON.stringify(s)); }
export function hasOnboarded(): boolean { return localStorage.getItem(KEY) !== null; }

/** Wipes every key, token, proxy URL and OAuth state this app ever stored. */
export function forgetAll() {
  for (const k of Object.keys(localStorage)) if (k.startsWith("sandbox-rts:")) localStorage.removeItem(k);
  for (const k of Object.keys(sessionStorage)) if (k.startsWith("sandbox-rts:")) sessionStorage.removeItem(k);
}
