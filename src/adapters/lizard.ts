import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
import { num, strings, toIso } from "./util";

const endpoint = "https://lizard.build/api/sandboxes";

function state(value: unknown): UnitState {
  const raw = String(value ?? "").toLowerCase();
  if (raw === "running") return "running";
  if (raw === "paused") return "sleeping";
  if (["creating", "starting", "pending"].includes(raw)) return "deploying";
  if (["stopping", "pausing"].includes(raw)) return "stopping";
  if (["stopped", "terminated", "killed"].includes(raw)) return "stopped";
  return "error";
}

export const lizardAdapter: ProviderAdapter = {
  id: "lizard",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    let response: Response;
    try {
      response = await pfetch(endpoint, {
        headers: { Authorization: `Bearer ${creds.token}`, ...(creds.extra?.projectId ? { "X-Project-Id": creds.extra.projectId } : {}) },
        signal,
      });
    } catch (error) {
      if (error instanceof TypeError) throw new ProviderError(error.message, "cors");
      throw new ProviderError(String(error), "network");
    }
    if (!response.ok) throw new ProviderError(`Lizard API returned ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
    let data: any;
    try { data = await response.json(); } catch { throw new ProviderError("Invalid Lizard response", "parse"); }
    const sandboxes = Array.isArray(data) ? data : (data.sandboxes ?? []);
    return sandboxes.map((s: any): Unit => {
      const providerId = String(s.sandboxId ?? s.sandbox_id ?? s.id ?? "");
      const metadata = strings(s.metadata);
      const rawState = String(s.status ?? s.state ?? "");
      const size = String(s.size ?? "").toLowerCase();
      const defaultResources: Record<string, [number, number]> = { mini: [1, 2], small: [2, 4], medium: [4, 8], large: [8, 16] };
      const resources = defaultResources[size];
      const key: [string, string] | undefined =
        s.projectId || s.project_id ? ["projectId", String(s.projectId ?? s.project_id)]
        : metadata.project ? ["metadata.project", metadata.project]
        : s.template ? ["template", String(s.template)] : undefined;
      const memMb = num(s.memoryMb);
      return {
        id: `lizard:${providerId}`, provider: "lizard", providerId,
        name: s.name || providerId, state: state(rawState), rawState,
        vcpu: num(s.cpus) ?? num(s.vcpu) ?? resources?.[0],
        memGb: num(s.memoryGb) ?? (memMb === undefined ? resources?.[1] : memMb / 1024),
        region: typeof s.region === "string" ? s.region : undefined,
        createdAt: toIso(s.startedAt ?? s.createdAt),
        project: key?.[1], projectSource: key?.[0],
        metadata: { ...metadata, ...(typeof s.template === "string" ? { template: s.template } : {}), ...(typeof s.size === "string" ? { size: s.size } : {}) },
      };
    });
  },
};
