import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

const endpoint = "https://api.luxor.ai/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes";

function state(value: unknown): UnitState {
  const raw = String(value ?? "").toUpperCase();
  if (raw === "RUNNING") return "running";
  if (raw === "PAUSED") return "sleeping";
  if (["CREATING", "RESUMING", "UNSPECIFIED"].includes(raw)) return "deploying";
  if (["PAUSING", "TERMINATING"].includes(raw)) return "stopping";
  if (["USER_SHUTDOWN", "TERMINATED"].includes(raw)) return "stopped";
  return "error";
}

export const luxorAdapter: ProviderAdapter = {
  id: "luxor",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const units: Unit[] = [];
    let pageToken = "";
    do {
      let response: Response;
      try {
        response = await pfetch(endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${creds.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ pageSize: 100, pageToken, ...(creds.extra?.workspaceId ? { workspaceId: creds.extra.workspaceId } : {}) }),
          signal,
        });
      } catch (error) {
        if (error instanceof TypeError) throw new ProviderError(error.message, "cors");
        throw new ProviderError(String(error), "network");
      }
      if (!response.ok) throw new ProviderError(`Luxor API returned ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
      let data: any;
      try { data = await response.json(); } catch { throw new ProviderError("Invalid Luxor response", "parse"); }
      for (const s of data.sessions ?? []) {
        const providerId = String(s.sessionId ?? s.session_id ?? s.id ?? "");
        const rawState = String(s.state ?? s.status ?? "");
        const metadata = Object.fromEntries(Object.entries(s.metadata ?? {}).map(([k, v]) => [k, String(v)]));
        units.push({
          id: `luxor:${providerId}`, provider: "luxor", providerId,
          name: s.name || providerId, state: state(rawState), rawState,
          vcpu: s.cpuCores ?? s.cpu_cores, memGb: (s.memoryMb ?? s.memory_mb) == null ? undefined : (s.memoryMb ?? s.memory_mb) / 1024,
          diskGb: (s.diskSizeGb ?? s.disk_size_gb), createdAt: s.createdAt ?? s.created_at,
          project: s.workspaceId ?? s.workspace_id, projectSource: "workspace",
          metadata: { ...metadata, ...(s.tags?.length ? { tags: s.tags.join(",") } : {}) },
        });
      }
      pageToken = data.nextPageToken ?? data.next_page_token ?? "";
    } while (pageToken);
    return units;
  },
};
