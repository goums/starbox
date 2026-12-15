import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";

const stateMap: Record<string, Unit["state"]> = {
  running: "running", sleeping: "sleeping", provisioning: "deploying",
  starting: "deploying", waking: "deploying", updating: "deploying",
  restarting: "deploying", stopping: "stopping", stopped: "stopped",
  failed: "error", deleting: "stopping",
};

export const agents37Adapter: ProviderAdapter = {
  id: "agents37",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    let response: Response;
    try {
      response = await pfetch("https://api.agent37.com/v1/instances", {
        headers: { Authorization: `Bearer ${creds.token}` },
        signal,
      });
    } catch (error) {
      if (error instanceof TypeError) throw new ProviderError(error.message, "cors");
      throw new ProviderError(String(error), "network");
    }
    if (!response.ok) throw new ProviderError(`Agent 37 returned ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
    let body: { data?: Record<string, unknown>[] };
    try { body = await response.json() as typeof body; }
    catch { throw new ProviderError("Invalid Agent 37 response", "parse"); }
    if (!Array.isArray(body.data)) throw new ProviderError("Invalid Agent 37 instances response", "parse");
    return body.data.map((instance) => {
      const providerId = String(instance.id ?? "");
      const resources = instance.resources as Record<string, unknown> | undefined;
      const metadata = instance.metadata && typeof instance.metadata === "object"
        ? Object.fromEntries(Object.entries(instance.metadata as Record<string, unknown>).map(([k, v]) => [k, String(v)]))
        : undefined;
      const status = String(instance.status ?? "unknown");
      return {
        id: `agents37:${providerId}`, provider: "agents37", providerId,
        name: String(instance.name ?? providerId), state: stateMap[status] ?? "error", rawState: status,
        vcpu: typeof resources?.cpu === "number" ? resources.cpu : undefined,
        memGb: typeof resources?.memory === "number" ? resources.memory : undefined,
        diskGb: typeof resources?.disk === "number" ? resources.disk : undefined,
        region: typeof instance.region === "string" ? instance.region : undefined,
        createdAt: typeof instance.created === "number" ? new Date(instance.created * 1000).toISOString() : undefined,
        project: typeof instance.template === "string" ? instance.template : undefined,
        projectSource: typeof instance.template === "string" ? "template" : undefined,
        metadata,
      };
    });
  },
};
