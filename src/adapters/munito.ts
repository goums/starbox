import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";

const endpoint = "https://api.munito.ai/sandboxes/v1/sandboxes";
type Sandbox = Record<string, unknown> & { id: string; status?: string; metadata?: Record<string, unknown> };

function state(raw?: string): Unit["state"] {
  if (raw === "running") return "running";
  if (raw === "paused") return "sleeping";
  if (raw === "pending") return "deploying";
  if (raw === "stopped") return "stopped";
  if (raw === "failed") return "error";
  return "stopping";
}

export const munitoAdapter: ProviderAdapter = {
  id: "munito",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const result: Sandbox[] = [];
    let after: string | undefined;
    try {
      do {
        const url = new URL(endpoint);
        url.searchParams.set("limit", "100");
        if (after) url.searchParams.set("after", after);
        const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
        if (response.status === 401 || response.status === 403) throw new ProviderError("Munito authentication failed", "auth", response.status);
        if (response.status === 404) throw new ProviderError("Munito answered 404: it does this for an unknown key, so check the key", "auth", 404);
        if (!response.ok) throw new ProviderError(`Munito HTTP ${response.status}`, "http", response.status);
        const page = await response.json() as { data?: Sandbox[]; has_more?: boolean };
        const rows = page.data ?? [];
        result.push(...rows);
        after = page.has_more && rows.length ? rows[rows.length - 1].id : undefined;
      } while (after);
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("Munito fetch failed (CORS/network)", "cors");
      throw new ProviderError("Could not parse Munito response", "parse");
    }
    return result.map((s) => {
      const meta = s.metadata ?? {};
      const project = meta.project ?? meta.repo;
      return {
        id: `munito:${s.id}`, provider: "munito", providerId: s.id,
        name: String(s.name ?? s.id), state: state(s.status), rawState: s.status,
        vcpu: typeof s.vcpus === "number" ? s.vcpus : undefined,
        memGb: typeof s.memory_mib === "number" ? s.memory_mib / 1024 : undefined,
        diskGb: typeof s.disk_gib === "number" ? s.disk_gib : undefined,
        region: typeof s.region === "string" ? s.region : undefined,
        createdAt: typeof s.created_at === "string" ? s.created_at : undefined,
        project: project == null ? undefined : String(project),
        projectSource: project == null ? undefined : (meta.project != null ? "metadata:project" : "metadata:repo"),
        metadata: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, String(v)])),
      };
    });
  },
};
