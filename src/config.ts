/** Runtime configuration for embedding Starbox in another app. Set `window.STARBOX_CONFIG` (legacy: `window.SIMBOX_CONFIG`) before the bundle loads, or use the VITE_STARBOX_* (legacy VITE_SIMBOX_*) build-time variables. */
export interface StarboxConfig {
  /** "embedded": no onboarding or keys screen; the fleet always comes from `apiUrl` (the host app holds the keys). Default "auto". */
  mode?: "auto" | "embedded";
  /** Base URL of the fleet API (it serves GET <apiUrl>/fleet and POST <apiUrl>/refresh). Default "./api" (relative to the page). */
  apiUrl?: string;
  /** Extra request headers for the fleet API (e.g. an Authorization bearer for a cross-origin host). */
  headers?: Record<string, string>;
  /** Send cookies on cross-origin fleet requests. Same-origin requests always send them. */
  credentials?: boolean;
}

/** Legacy name, kept so existing integrations keep compiling. */
export type SimboxConfig = StarboxConfig;

declare global { interface Window { STARBOX_CONFIG?: StarboxConfig; SIMBOX_CONFIG?: StarboxConfig } }

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const runtime: StarboxConfig = (typeof window !== "undefined" && (window.STARBOX_CONFIG ?? window.SIMBOX_CONFIG)) || {};
const mode = runtime.mode ?? ((env.VITE_STARBOX_MODE ?? env.VITE_SIMBOX_MODE) === "embedded" ? "embedded" : "auto");

export const config = {
  mode,
  apiUrl: (runtime.apiUrl ?? env.VITE_STARBOX_API_URL ?? env.VITE_SIMBOX_API_URL ?? "./api").replace(/\/+$/, ""),
  headers: runtime.headers ?? {},
  credentials: runtime.credentials ?? false,
};
export const embedded = config.mode === "embedded";
