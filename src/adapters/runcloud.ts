import { pfetch } from "../net";
import type { Credentials, ListOptions, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
import { num, strings, toIso } from "./util";

const ACTIVE_STATES = ["running", "paused"];

const normalizeState = (raw: string): UnitState => {
  if (raw === "running") return "running";
  if (raw === "paused") return "sleeping";
  if (raw === "stopped" || raw === "destroyed") return "stopped";
  if (raw === "destroying") return "stopping";
  if (raw === "failed" || raw === "interrupted") return "error";
  return "deploying";
};

/** The wire format is snake_case (the official SDK adds camelCase aliases); accept both. */
const pick = (row: Record<string, unknown>, snake: string, camel: string) => row[snake] ?? row[camel];

export const runcloudAdapter: ProviderAdapter = {
  id: "runcloud",
  activeFilter: true,
  async list(creds: Credentials, signal?: AbortSignal, opts?: ListOptions): Promise<Unit[]> {
    const units: Unit[] = [];
    try {
      for (const filter of opts?.activeOnly ? ACTIVE_STATES : [undefined]) {
        let cursor: string | undefined;
        do {
          const url = new URL("https://api.run.cloud/run-cloud/sandboxes");
          url.searchParams.set("limit", "200");
          if (filter) url.searchParams.set("state", filter);
          if (cursor) url.searchParams.set("cursor", cursor);
          const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
          if (!response.ok) throw new ProviderError(`run.cloud HTTP ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
          const page = await response.json() as { items?: Array<Record<string, unknown>>; nextCursor?: string | null };
          for (const row of page.items ?? []) {
            if (typeof row.id !== "string") continue;
            const providerId = row.id;
            const raw = String(row.state ?? "unknown");
            const destroyed = pick(row, "destroyed_at", "destroyedAt");
            const tags = strings(row.tags);
            const fleet = typeof row.fleet_group === "string" && row.fleet_group ? row.fleet_group : undefined;
            const projectKey = tags.project ? ["tags.project", tags.project] : tags.repo ? ["tags.repo", tags.repo] : fleet ? ["fleet_group", fleet] : undefined;
            const milli = num(pick(row, "milli_cpu", "milliCpu"));
            const memMb = num(pick(row, "mem_mb", "memMb"));
            const diskMb = num(pick(row, "disk_mb", "diskMb"));
            units.push({
              id: `runcloud:${providerId}`, provider: "runcloud", providerId,
              name: String(row.name ?? providerId), state: destroyed && normalizeState(raw) !== "stopped" ? "stopped" : normalizeState(raw), rawState: raw,
              vcpu: milli === undefined ? undefined : milli / 1000,
              memGb: memMb === undefined ? undefined : memMb / 1024,
              diskGb: diskMb === undefined ? undefined : diskMb / 1024,
              region: typeof row.region === "string" ? row.region : undefined,
              createdAt: toIso(pick(row, "created_at", "createdAt")),
              ...(normalizeState(raw) === "stopped" && { stoppedAt: toIso(destroyed ?? pick(row, "state_changed_at", "stateChangedAt")) }),
              project: projectKey?.[1], projectSource: projectKey?.[0],
              metadata: { ...tags, ...(typeof row.image === "string" ? { image: row.image } : {}), ...(typeof pick(row, "size_class", "sizeClass") === "string" ? { size_class: String(pick(row, "size_class", "sizeClass")) } : {}), ...(fleet ? { fleet_group: fleet } : {}) },
            });
          }
          cursor = page.nextCursor ?? undefined;
        } while (cursor);
      }
      return units;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("run.cloud request blocked by CORS or network", "cors");
      throw new ProviderError("Unable to parse run.cloud inventory", "parse");
    }
  },
};
