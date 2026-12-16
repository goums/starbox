export interface StarboxConfig {
  mode?: "auto" | "embedded";
  feeds?: { url: string; name?: string }[];
  apiUrl?: string;
  /** @deprecated Ignored. Only retained for hosts that still pass this option. */
  headers?: Record<string, string>;
}

export type SimboxConfig = StarboxConfig;

declare global {
  interface Window { STARBOX_CONFIG?: StarboxConfig; SIMBOX_CONFIG?: StarboxConfig }
}

const runtime = typeof window !== "undefined" ? window.STARBOX_CONFIG ?? window.SIMBOX_CONFIG : undefined;
export const embedded = (runtime?.mode ?? (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_STARBOX_MODE) === "embedded";
export const config = {
  feeds: runtime?.feeds ?? [],
  apiUrl: embedded && typeof window !== "undefined" ? window.STARBOX_CONFIG?.apiUrl : undefined,
};
