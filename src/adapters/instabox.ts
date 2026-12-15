import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
const states: Record<string, UnitState> = { running: "running", active: "running", provisioning: "deploying", creating: "deploying", starting: "deploying", paused: "sleeping", suspended: "sleeping", stopping: "stopping", stopped: "stopped", terminated: "stopped", deleted: "stopped", failed: "error", error: "error" };
export const instaboxAdapter: ProviderAdapter = {
  id: "instabox",
  async list(creds, signal): Promise<Unit[]> {
    let response: Response;
    try { response = await pfetch("https://api.instabox.sh/v1/machines", { headers: { Authorization: `Bearer ${creds.token}` }, signal }); }
    catch (e) { throw new ProviderError(e instanceof Error ? e.message : "Network/CORS failure", e instanceof TypeError ? "cors" : "network"); }
    if (response.status === 401 || response.status === 403) throw new ProviderError("InstaBox authentication failed", "auth", response.status);
    if (!response.ok) throw new ProviderError(`InstaBox HTTP ${response.status}`, "http", response.status);
    let data: any; try { data = await response.json(); } catch { throw new ProviderError("Invalid InstaBox response JSON", "parse", response.status); }
    const rows = Array.isArray(data) ? data : data.machines ?? data.items ?? [];
    return rows.map((x: any) => { const id = String(x.id ?? x.machineId); const rawState = String(x.state ?? x.status ?? "unknown").toLowerCase(); const meta = strings(x.metadata); return { id: `instabox:${id}`, provider: "instabox", providerId: id, name: String(x.name ?? id), state: states[rawState] ?? "error", rawState, vcpu: num(x.vcpu ?? x.vcpus ?? x.cpu), memGb: scaled(x.memoryMb ?? x.memory_mb, 1024) ?? num(x.memoryGb), diskGb: x.diskGb ?? x.disk_gb, region: x.region, createdAt: x.createdAt ?? x.created_at, project: meta?.project ?? meta?.repo, projectSource: meta?.project ? "metadata.project" : meta?.repo ? "metadata.repo" : undefined, metadata: meta }; });
  }
};
function num(v: unknown): number | undefined { return typeof v === "number" ? v : undefined; }
function scaled(v: unknown, divisor: number): number | undefined { const n = num(v); return n === undefined ? undefined : n / divisor; }
function strings(o: any): Record<string, string> | undefined { if (!o || typeof o !== "object") return undefined; return Object.fromEntries(Object.entries(o).map(([k,v]) => [k, String(v)])); }
