import { pfetch } from "../net";
import type { Credentials, ListOptions, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";
import { num, strings, toIso } from "./util";

const endpoint = "https://api.munito.ai/sandboxes/v1/sandboxes";
const ACTIVE_STATUSES = ["running", "paused", "pending", "failed"];
type Sandbox = Record<string, unknown> & { id: string; status?: string; metadata?: Record<string, unknown> };

function state(raw?: string): Unit["state"] {
  if (raw === "running") return "running";
  if (raw === "paused") return "sleeping";
  if (raw === "pending") return "deploying";
  if (raw === "stopped") return "stopped";
  if (raw === "failed") return "error";
  return "stopping";
}

export function munitoProject(meta: Record<string, unknown>): [string, string] | undefined {
  for (const key of ["project", "repo", "ci_router_env", "ci_router_run"]) if (meta[key] != null && meta[key] !== "") return [String(meta[key]), `metadata.${key}`];
  return undefined;
}

export const munitoAdapter: ProviderAdapter = {
  id: "munito",
  activeFilter: true,
  async list(creds: Credentials, signal?: AbortSignal, opts?: ListOptions): Promise<Unit[]> {
    const result: Sandbox[] = [];
    try {
      for (const status of opts?.activeOnly ? ACTIVE_STATUSES : [undefined]) {
        let after: string | undefined;
        do {
          const url = new URL(endpoint);
          url.searchParams.set("limit", "100");
          if (status) url.searchParams.set("status", status);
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
      }
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("Munito fetch failed (CORS/network)", "cors");
      throw new ProviderError("Could not parse Munito response", "parse");
    }
    return result.map((s) => {
      const meta = s.metadata ?? {};
      const project = munitoProject(meta);
      return {
        id: `munito:${s.id}`, provider: "munito", providerId: s.id,
        name: String(s.name ?? meta.ci_router_run ?? s.id), state: state(s.status), rawState: s.status,
        vcpu: num(s.vcpus),
        memGb: num(s.memory_mib) === undefined ? undefined : (s.memory_mib as number) / 1024,
        diskGb: num(s.disk_gib),
        region: typeof s.region === "string" ? s.region : undefined,
        createdAt: toIso(s.created_at),
        ...(state(s.status) === "stopped" && { stoppedAt: toIso(s.ended_at ?? s.stopped_at) }),
        project: project?.[0], projectSource: project?.[1],
        metadata: { ...strings(meta), ...(typeof s.template === "string" ? { template: s.template } : {}), ...(typeof s.size === "string" ? { size: s.size } : {}) },
      };
    });
  },
};
