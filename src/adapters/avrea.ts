import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
import { num, toIso } from "./util";

const base = "https://api.avrea.com";

function state(raw: string): UnitState {
  switch (raw.toUpperCase()) {
    case "RUNNING": return "running";
    case "PENDING": case "STARTING": return "deploying";
    case "PAUSED": return "sleeping";
    case "PAUSING": case "STOPPING": case "DELETING": return "stopping";
    case "STOPPED": case "DELETED": return "stopped";
    default: return "error";
  }
}

async function get(path: string, params: Record<string, string>, creds: Credentials, signal?: AbortSignal): Promise<Response> {
  const url = new URL(`${base}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try { return await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal }); }
  catch (error) {
    if (error instanceof TypeError) throw new ProviderError("Avrea fetch failed (CORS/network)", "cors");
    throw new ProviderError("Avrea request failed", "network");
  }
}

const authFail = (status: number) => new ProviderError("Avrea authentication failed", "auth", status);

/** The organizations a token reads: AVREA_ORG_ID, else the service token's own organization, else the user's organizations. */
async function organizations(creds: Credentials, signal?: AbortSignal): Promise<string[]> {
  if (creds.extra?.orgId) return [creds.extra.orgId];
  const self = await get("/service-tokens/self", {}, creds, signal);
  if (self.ok) {
    const body = await self.json().catch(() => ({})) as { organization_id?: unknown };
    if (typeof body.organization_id === "string" && body.organization_id) return [body.organization_id];
  } else if (![401, 403, 404].includes(self.status)) throw new ProviderError(`Avrea HTTP ${self.status}`, "http", self.status);
  const orgs = await get("/users/me/organizations", { limit: "100" }, creds, signal);
  if (orgs.status === 401 || orgs.status === 403) throw authFail(orgs.status);
  if (!orgs.ok) throw new ProviderError(`Avrea HTTP ${orgs.status}`, "http", orgs.status);
  const body = await orgs.json().catch(() => ({})) as { data?: Array<{ organization_id?: unknown }> };
  return (body.data ?? []).map((o) => o.organization_id).filter((v): v is string => typeof v === "string" && !!v);
}

export const avreaAdapter: ProviderAdapter = {
  id: "avrea",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const units: Unit[] = [];
    try {
      for (const org of await organizations(creds, signal)) {
        let cursor: string | undefined;
        do {
          const response = await get(`/orgs/${encodeURIComponent(org)}/vms`, { limit: "100", ...(cursor ? { cursor } : {}) }, creds, signal);
          if (response.status === 401 || response.status === 403) throw authFail(response.status);
          if (!response.ok) throw new ProviderError(`Avrea HTTP ${response.status}`, "http", response.status);
          const page = await response.json() as { data?: Array<Record<string, unknown>>; pagination?: { next_cursor?: string | null } };
          for (const vm of page.data ?? []) {
            if (typeof vm.customer_vm_id !== "string") continue;
            const raw = String(vm.state ?? "unknown");
            const s = state(raw);
            const repo = typeof vm.repository_full_name === "string" && vm.repository_full_name ? vm.repository_full_name : undefined;
            const mem = num(vm.memory_mb);
            units.push({
              id: `avrea:${vm.customer_vm_id}`, provider: "avrea", providerId: vm.customer_vm_id,
              name: String(vm.display_name ?? vm.customer_vm_id), state: s, rawState: raw,
              vcpu: num(vm.cpu_count), memGb: mem === undefined ? undefined : mem / 1024, diskGb: num(vm.disk_gb),
              createdAt: toIso(vm.created_at),
              ...(s === "stopped" && { stoppedAt: toIso(vm.stopped_at) }),
              ...(repo && { project: repo, projectSource: "repo" }),
              metadata: Object.fromEntries(Object.entries({ os: vm.os_type, architecture: vm.architecture, repository: repo }).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v)])),
            });
          }
          cursor = page.pagination?.next_cursor || undefined;
        } while (cursor);
      }
      return units;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError("Could not parse Avrea response", "parse");
    }
  },
};
