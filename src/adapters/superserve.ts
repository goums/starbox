import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

const states: Record<string, UnitState> = { active: "running", starting: "deploying", resuming: "deploying", migrating: "deploying", pausing: "stopping", paused: "sleeping", failed: "error", deleted: "stopped" };
export const superserveAdapter: ProviderAdapter = {
  id: "superserve",
  async list(creds, signal): Promise<Unit[]> {
    const all: any[] = []; let offset = 0;
    for (;;) {
      let response: Response;
      try { response = await pfetch(`https://api.superserve.ai/sandboxes?limit=200&offset=${offset}`, { headers: { "X-API-Key": creds.token }, signal }); }
      catch (e) { throw new ProviderError(e instanceof Error ? e.message : "Network/CORS failure", e instanceof TypeError ? "cors" : "network"); }
      if (response.status === 401 || response.status === 403) throw new ProviderError("Superserve authentication failed", "auth", response.status);
      if (!response.ok) throw new ProviderError(`Superserve HTTP ${response.status}`, "http", response.status);
      let page: any;
      try { page = await response.json(); } catch { throw new ProviderError("Invalid Superserve response JSON", "parse", response.status); }
      if (!Array.isArray(page)) throw new ProviderError("Unexpected Superserve response shape", "parse", response.status);
      all.push(...page); if (page.length < 200) break; offset += page.length;
    }
    return all.map((x: any) => { const id = String(x.id); const rawState = String(x.status ?? "unknown").toLowerCase(); const meta = strings(x.metadata); const memoryMib = num(x.memoryMib); return { id: `superserve:${id}`, provider: "superserve", providerId: id, name: String(x.name ?? id), state: states[rawState] ?? "error", rawState, vcpu: num(x.vcpu ?? x.cpu), memGb: memoryMib === undefined ? undefined : memoryMib / 1024, diskGb: x.diskGb ?? x.disk_gb, region: x.region ?? x.placement?.region, createdAt: x.created_at ?? x.createdAt, project: meta?.project ?? meta?.repo ?? x.project, projectSource: meta?.project ? "metadata.project" : meta?.repo ? "metadata.repo" : "project", metadata: meta }; });
  }
};
function num(v: unknown): number | undefined { return typeof v === "number" ? v : undefined; }
function strings(o: any): Record<string, string> | undefined { if (!o || typeof o !== "object") return undefined; return Object.fromEntries(Object.entries(o).map(([k,v]) => [k, String(v)])); }
