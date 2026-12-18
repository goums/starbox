import type { ProviderId } from "./types";

export interface EnvSpec {
  /** Primary variable holding the API key/token */
  key: string;
  /** Alternative names also accepted */
  aliases?: string[];
  /** Optional extra variables mapped into Credentials.extra */
  extra?: Record<string, string>;
  /** Where the key is created */
  keyUrl: string;
}

/** Local server (.env) configuration for every provider. Keep .env.example in sync (tests enforce it). */
export const ENV_SPECS: Record<ProviderId, EnvSpec> = {
  boat: { key: "BOAT_API_KEY", extra: { org: "BOAT_ORG" }, keyUrl: "https://boat.dev (account settings -> API keys; docs: https://docs.boat.dev)" },
  munito: { key: "MUNITO_API_KEY", keyUrl: "https://console.munito.ai/keys" },
  briq: { key: "BRIQ_API_KEY", keyUrl: "https://briq.cloud (dashboard -> API keys; docs: https://briq.cloud/docs/api/overview)" },
  instabox: { key: "INSTABOX_API_KEY", keyUrl: "https://dashboard.instabox.sh/api-keys" },
  luxor: { key: "LUXOR_API_KEY", extra: { workspaceId: "LUXOR_WORKSPACE_ID" }, keyUrl: "https://luxor.ai/settings/api-keys" },
  agents37: { key: "AGENTS37_API_KEY", keyUrl: "https://www.agent37.com (dashboard; docs: https://www.agent37.com/docs/agents-api/overview)" },
  runcloud: { key: "RUNCLOUD_API_KEY", keyUrl: "https://run.cloud (dashboard -> API keys)" },
  lizard: { key: "LIZARD_API_KEY", extra: { projectId: "LIZARD_PROJECT_ID" }, keyUrl: "https://lizard.build/settings/api-keys" },
  celesto: { key: "CELESTO_API_KEY", keyUrl: "https://celesto.ai (console -> API key; docs: https://celesto.ai/docs/cloud/authentication)" },
  superserve: { key: "SUPERSERVE_API_KEY", keyUrl: "https://www.superserve.ai (dashboard; docs: https://docs.superserve.ai)" },
  orble: { key: "ORBLE_API_KEY", extra: { project: "ORBLE_PROJECT" }, keyUrl: "https://orble.tech (Settings -> API keys)" },
  depot: { key: "DEPOT_API_KEY", aliases: ["DEPOT_TOKEN"], extra: { orgId: "DEPOT_ORG_ID" }, keyUrl: "https://depot.dev/orgs/_/settings (organization settings -> API tokens)" },
  avrea: { key: "AVREA_API_KEY", extra: { orgId: "AVREA_ORG_ID" }, keyUrl: "https://console.avrea.com (Settings -> Access tokens; docs: https://docs.avrea.com/access-tokens/)" },
  archil: { key: "ARCHIL_API_KEY", extra: { region: "ARCHIL_REGION" }, keyUrl: "https://console.archil.com (API keys; docs: https://docs.archil.com/api-reference/introduction)" },
  groundbox: { key: "GROUNDBOX_API_KEY", keyUrl: "https://groundbox.dev (dashboard -> API keys, scope sandboxes:read; docs: https://groundbox.dev/docs/api)" },
  styne: { key: "STYNE_API_KEY", keyUrl: "https://styne.ai (dashboard -> API keys; docs: https://docs.styne.ai/api-v1)" },
};

export const PROVIDER_ORDER = Object.keys(ENV_SPECS) as ProviderId[];

/** Reads one provider's credentials from an env-like object. Returns undefined when no key is set. */
export function credsFromEnv(id: ProviderId, env: Record<string, string | undefined>) {
  const spec = ENV_SPECS[id];
  const token = [spec.key, ...(spec.aliases ?? [])].map((k) => env[k]?.trim()).find(Boolean);
  if (!token) return undefined;
  const extra: Record<string, string> = {};
  for (const [field, variable] of Object.entries(spec.extra ?? {})) { const v = env[variable]?.trim(); if (v) extra[field] = v; }
  return { token, extra };
}
