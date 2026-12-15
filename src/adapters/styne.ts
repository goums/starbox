import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";

type Vm = Record<string, unknown> & { id: string; state?: string; metadata?: Record<string, unknown> };
export const styneAdapter: ProviderAdapter = {
  id: "styne",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const all: Vm[] = [];
    let cursor: string | undefined;
    try {
      do {
        const url = new URL("https://api.styne.ai/v1/vms");
        url.searchParams.set("limit", "100");
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
        if (response.status === 401 || response.status === 403) throw new ProviderError("Styne authentication failed", "auth", response.status);
        if (!response.ok) throw new ProviderError(`Styne HTTP ${response.status}`, "http", response.status);
        const page = await response.json() as { data?: Vm[]; next_cursor?: string; has_more?: boolean };
        const rows = page.data ?? [];
        all.push(...rows);
        cursor = page.has_more ? page.next_cursor : undefined;
      } while (cursor);
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("Styne fetch failed (CORS/network)", "cors");
      throw new ProviderError("Could not parse Styne response", "parse");
    }
    return all.map((vm) => {
      const raw = String(vm.state ?? "unknown");
      const metadata = vm.metadata ?? {};
      const project = metadata.project ?? metadata.repo;
      return {
        id: `styne:${vm.id}`, provider: "styne", providerId: vm.id,
        name: String(vm.name ?? vm.id),
        state: raw === "running" ? "running" : raw === "paused" ? "sleeping" : raw === "starting" ? "deploying" : raw === "ended" ? "stopped" : "error",
        rawState: raw,
        vcpu: typeof vm.vcpus === "number" ? vm.vcpus : undefined,
        memGb: typeof vm.memory_mib === "number" ? vm.memory_mib / 1024 : undefined,
        region: typeof vm.region === "string" ? vm.region : undefined,
        createdAt: typeof vm.created_at === "string" ? vm.created_at : undefined,
        project: project == null ? undefined : String(project),
        projectSource: project == null ? undefined : (metadata.project != null ? "metadata:project" : "metadata:repo"),
        metadata: Object.fromEntries(Object.entries(metadata).map(([k, v]) => [k, String(v)])),
      };
    });
  },
};
