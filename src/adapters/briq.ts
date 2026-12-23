import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";

type Briq = Record<string, unknown> & { id: string; state?: string };

// The list answer names a size, not its CPU and memory: https://briq.cloud/pricing
// pico and micro are a fraction of one shared vCPU; the feed counts whole vCPUs, so they count as one.
const SIZES: Record<string, { vcpu: number; memGb: number }> = {
  pico: { vcpu: 1, memGb: 0.125 }, micro: { vcpu: 1, memGb: 0.25 }, nano: { vcpu: 1, memGb: 0.5 }, small: { vcpu: 1, memGb: 2 },
  medium: { vcpu: 2, memGb: 4 }, large: { vcpu: 4, memGb: 8 }, xlarge: { vcpu: 8, memGb: 16 },
};
const STATES: Record<string, Unit["state"]> = {
  creating: "deploying", starting: "deploying", resizing: "deploying", moving: "deploying", running: "running",
  sleeping: "sleeping", paused: "sleeping", stopping: "stopping", destroying: "stopping",
  stopped: "stopped", ended: "stopped", destroyed: "stopped", failed: "error", error: "error",
};
export const briqAdapter: ProviderAdapter = {
  id: "briq",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const all: Briq[] = [];
    let cursor: string | undefined;
    try {
      do {
        const url = new URL("https://api.briq.cloud/v1/briqs");
        url.searchParams.set("limit", "100");
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
        if (response.status === 401 || response.status === 403) throw new ProviderError("briq authentication failed", "auth", response.status);
        if (!response.ok) throw new ProviderError(`briq HTTP ${response.status}`, "http", response.status);
        const page = await response.json() as { briqs?: Briq[]; nextCursor?: string; next_cursor?: string };
        all.push(...(page.briqs ?? []));
        cursor = page.nextCursor ?? page.next_cursor;
      } while (cursor);
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("briq fetch failed (CORS/network)", "cors");
      throw new ProviderError("Could not parse briq response", "parse");
    }
    return all.map((b) => {
      const state = String(b.state ?? "unknown");
      const rawMeta = (b.labels ?? b.metadata ?? {}) as Record<string, unknown>;
      // `stackId` is an opaque id, not a name, so it is not a project.
      const [project, projectSource] = ([
        [b.stack, "stack"], [b.project, "project"], [b.repo, "repo"], [rawMeta.project, "metadata.project"],
        [rawMeta.repo, "metadata.repo"], [rawMeta["ci-router-env"], "metadata.ci_router_env"],
      ] as const).find(([v]) => v != null && v !== "") ?? [];
      const size = typeof b.size === "string" && Object.hasOwn(SIZES, b.size) ? SIZES[b.size] : undefined;
      const volume = b.volume as { gb?: unknown } | null | undefined;
      return {
        id: `briq:${b.id}`, provider: "briq", providerId: b.id,
        name: String(b.name ?? b.id),
        state: Object.hasOwn(STATES, state) ? STATES[state] : "stopped",
        rawState: state,
        vcpu: typeof b.vcpus === "number" ? b.vcpus : size?.vcpu,
        memGb: typeof b.memoryMb === "number" ? b.memoryMb / 1024 : typeof b.memory_mb === "number" ? b.memory_mb / 1024 : size?.memGb,
        diskGb: typeof b.diskGb === "number" ? b.diskGb : typeof volume?.gb === "number" ? volume.gb : undefined,
        region: typeof b.region === "string" ? b.region : undefined,
        createdAt: typeof b.createdAt === "string" ? b.createdAt : typeof b.created_at === "string" ? b.created_at : undefined,
        project: project == null ? undefined : String(project),
        projectSource,
        metadata: Object.fromEntries(Object.entries(rawMeta).map(([k, v]) => [k, String(v)])),
      };
    });
  },
};
