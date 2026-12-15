import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

const endpoint = "https://api.depot.dev/depot.sandbox.v1.SandboxService/ListSandboxes";

function state(value: unknown): UnitState {
  const raw = String(value ?? "").toLowerCase();
  if (["running"].includes(raw)) return "running";
  if (["created", "assigned", "starting"].includes(raw)) return "deploying";
  if (["finished", "cancelled", "stopped"].includes(raw)) return "stopped";
  if (["failed"].includes(raw)) return "error";
  if (["stopping", "terminating"].includes(raw)) return "stopping";
  return "error";
}

export const depotAdapter: ProviderAdapter = {
  id: "depot",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const units: Unit[] = [];
    let pageToken = "";
    do {
      let response: Response;
      try {
        response = await pfetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.token}`,
            "Content-Type": "application/json",
            ...(creds.extra?.orgId ? { "x-depot-org": creds.extra.orgId } : {}),
          },
          body: JSON.stringify({ pageSize: 100, pageToken }),
          signal,
        });
      } catch (error) {
        if (error instanceof TypeError) throw new ProviderError(error.message, "cors");
        throw new ProviderError(String(error), "network");
      }
      if (!response.ok) {
        throw new ProviderError(`Depot API returned ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
      }
      let data: any;
      try { data = await response.json(); } catch { throw new ProviderError("Invalid Depot response", "parse"); }
      for (const s of data.sandboxes ?? []) {
        const providerId = String(s.sandboxId ?? s.sandbox_id ?? "");
        const rawState = String(s.status ?? "");
        const resources = s.resources ?? {};
        units.push({
          id: `depot:${providerId}`, provider: "depot", providerId,
          name: s.name || providerId, state: state(rawState), rawState,
          vcpu: resources.vcpus, memGb: resources.memoryMb == null ? undefined : resources.memoryMb / 1024,
          diskGb: resources.diskGb, createdAt: s.createdAt ?? s.created_at,
          project: s.organizationId ?? s.organization_id,
          projectSource: "organization",
          metadata: { architecture: String(s.architecture ?? ""), ...(s.errorMessage ? { error: String(s.errorMessage) } : {}) },
        });
      }
      pageToken = data.nextPageToken ?? data.next_page_token ?? "";
    } while (pageToken);
    return units;
  },
};
