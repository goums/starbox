import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";

type Briq = Record<string, unknown> & { id: string; state?: string };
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
      const rawProject = b.stack ?? b.project ?? b.repo;
      const rawMeta = (b.labels ?? b.metadata ?? {}) as Record<string, unknown>;
      return {
        id: `briq:${b.id}`, provider: "briq", providerId: b.id,
        name: String(b.name ?? b.id),
        state: state === "running" ? "running" : state === "sleeping" || state === "paused" ? "sleeping" :
          state === "starting" || state === "creating" ? "deploying" : state === "stopping" ? "stopping" :
          state === "stopped" || state === "ended" ? "stopped" : state === "failed" || state === "error" ? "error" : "stopped",
        rawState: state,
        vcpu: typeof b.vcpus === "number" ? b.vcpus : undefined,
        memGb: typeof b.memoryMb === "number" ? b.memoryMb / 1024 : typeof b.memory_mb === "number" ? b.memory_mb / 1024 : undefined,
        diskGb: typeof b.diskGb === "number" ? b.diskGb : undefined,
        region: typeof b.region === "string" ? b.region : undefined,
        createdAt: typeof b.createdAt === "string" ? b.createdAt : typeof b.created_at === "string" ? b.created_at : undefined,
        project: rawProject == null ? undefined : String(rawProject),
        projectSource: rawProject == null ? undefined : b.stack != null ? "stack" : b.project != null ? "project" : "repo",
        metadata: Object.fromEntries(Object.entries(rawMeta).map(([k, v]) => [k, String(v)])),
      };
    });
  },
};
