import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

const stateMap: Record<string, UnitState> = { running: "running", creating: "deploying", starting: "deploying", restoring: "deploying", stopping: "stopping", stopped: "stopped", restorable: "sleeping", deleting: "stopping", deleted: "stopped", error: "error" };
export const celestoAdapter: ProviderAdapter = {
  id: "celesto",
  async list(creds, signal): Promise<Unit[]> {
    let response: Response;
    try { response = await pfetch("https://api.celesto.ai/v1/computers", { headers: { Authorization: `Bearer ${creds.token}` }, signal }); }
    catch (e) { throw new ProviderError(e instanceof Error ? e.message : "Network/CORS failure", e instanceof TypeError ? "cors" : "network"); }
    if (response.status === 401 || response.status === 403) throw new ProviderError("Celesto authentication failed", "auth", response.status);
    if (!response.ok) throw new ProviderError(`Celesto HTTP ${response.status}`, "http", response.status);
    let data: any;
    try { data = await response.json(); } catch { throw new ProviderError("Invalid Celesto response JSON", "parse", response.status); }
    const rows = Array.isArray(data) ? data : data.computers ?? data.items ?? [];
    return rows.map((x: any) => { const id = String(x.id); const rawState = String(x.status ?? "unknown").toLowerCase(); return { id: `celesto:${id}`, provider: "celesto", providerId: id, name: String(x.name ?? id), state: stateMap[rawState] ?? "error", rawState, vcpu: number(x.vcpus), memGb: scaled(x.ram_mb ?? x.ramMb, 1024), diskGb: scaled(x.disk_size_mb ?? x.diskSizeMb, 1024), region: x.region, createdAt: x.created_at ?? x.createdAt, project: x.project ?? x.template_id ?? x.templateId, projectSource: x.project ? "project" : "template", metadata: strings(x.metadata ?? x.labels) }; });
  }
};
function number(v: unknown): number | undefined { return typeof v === "number" ? v : undefined; }
function scaled(v: unknown, d: number): number | undefined { const n = number(v); return n === undefined ? undefined : n / d; }
function strings(o: any): Record<string, string> | undefined { if (!o || typeof o !== "object") return undefined; return Object.fromEntries(Object.entries(o).map(([k,v]) => [k, String(v)])); }
