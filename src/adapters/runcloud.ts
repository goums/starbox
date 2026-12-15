import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

const normalizeState = (raw: string): UnitState => {
  if (raw === "running") return "running";
  if (raw === "stopped") return "stopped";
  if (raw === "destroying") return "stopping";
  if (["failed", "interrupted"].includes(raw)) return "error";
  if (raw === "destroyed") return "stopped";
  return "deploying";
};

export const runcloudAdapter: ProviderAdapter = {
  id: "runcloud",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const units: Unit[] = [];
    let cursor: string | undefined;
    try {
      do {
        const url = new URL("https://api.run.cloud/run-cloud/sandboxes");
        url.searchParams.set("limit", "200");
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
        if (!response.ok) throw new ProviderError(`run.cloud HTTP ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
        const page = await response.json() as { items?: Array<Record<string, unknown>>; nextCursor?: string | null };
        for (const row of page.items ?? []) {
          if (typeof row.id !== "string") continue;
          const providerId = row.id;
          const raw = String(row.state ?? "unknown");
          const project = typeof row.projectId === "string" ? row.projectId : typeof row.workspaceId === "string" ? row.workspaceId : undefined;
          units.push({
            id: `runcloud:${providerId}`, provider: "runcloud", providerId,
            name: String(row.name ?? providerId), state: normalizeState(raw), rawState: raw,
            ...(typeof row.milliCpu === "number" && { vcpu: row.milliCpu / 1000 }),
            ...(typeof row.memMb === "number" && { memGb: row.memMb / 1024 }),
            ...(typeof row.diskGb === "number" && { diskGb: row.diskGb }),
            ...(typeof row.region === "string" && { region: row.region }),
            ...(typeof row.createdAt === "string" && { createdAt: row.createdAt }),
            ...(project && { project, projectSource: "projectId/workspaceId" }),
            metadata: Object.fromEntries(Object.entries(row).filter(([k, v]) => ["labels", "tags", "repo", "last_error"].includes(k) && v != null).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])),
          });
        }
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return units;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("run.cloud request blocked by CORS or network", "cors");
      throw new ProviderError("Unable to parse run.cloud inventory", "parse");
    }
  },
};
