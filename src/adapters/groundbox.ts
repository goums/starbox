import { pfetch } from "../net";
import type { Credentials, ListOptions, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
import { num, strings, toIso } from "./util";

const endpoint = "https://api.groundbox.dev/v1/sandboxes";
/** `live=true` would also hide failed sandboxes, so the active listing names every status that is not over (docs: `status` takes one status or several separated by commas). */
const ACTIVE_STATUSES = "queued,starting,running,pausing,paused,resuming,shutting_down,stopping,failed";
const PAGE = 200;
const MAX_PAGES = 25;
const MAX_PAGES_FULL = 10;

function state(raw: string): UnitState {
  switch (raw) {
    case "running": return "running";
    case "queued": case "starting": case "resuming": return "deploying";
    case "paused": return "sleeping";
    case "pausing": case "stopping": case "shutting_down": return "stopping";
    case "stopped": case "shut_down": return "stopped";
    default: return "error";
  }
}

/** Zone from the sandbox metadata; ci-router writes hyphenated keys (`ci-router-env`), reported under the underscored source names the feed already knows. */
function zoneOf(meta: Record<string, unknown>, checkout: unknown): [string, string] | undefined {
  for (const key of ["project", "repo", "ci_router_env", "ci_router_run"]) {
    for (const value of [meta[key], meta[key.replaceAll("_", "-")]]) if (typeof value === "string" && value) return [value, `metadata.${key}`];
  }
  return typeof checkout === "string" && checkout ? [checkout, "repo"] : undefined;
}

export const groundboxAdapter: ProviderAdapter = {
  id: "groundbox",
  activeFilter: true,
  async list(creds: Credentials, signal?: AbortSignal, opts?: ListOptions): Promise<Unit[]> {
    const rows: Array<Record<string, unknown>> = [];
    try {
      let cursor: string | undefined;
      for (let page = 0; page < (opts?.activeOnly ? MAX_PAGES : MAX_PAGES_FULL); page++) {
        const url = new URL(endpoint);
        url.searchParams.set("limit", String(PAGE));
        if (opts?.activeOnly) url.searchParams.set("status", ACTIVE_STATUSES);
        if (cursor) url.searchParams.set("cursor", cursor);
        const response = await pfetch(url, { headers: { Authorization: `Bearer ${creds.token}` }, signal });
        if (response.status === 401) throw new ProviderError("Groundbox authentication failed", "auth", 401);
        if (response.status === 403) throw new ProviderError("Groundbox key not allowed to list sandboxes (needs the sandboxes:read scope)", "auth", 403);
        if (!response.ok) throw new ProviderError(`Groundbox HTTP ${response.status}`, "http", response.status);
        const body = await response.json() as { data?: unknown; next_cursor?: unknown };
        if (!Array.isArray(body.data)) throw new ProviderError("Could not parse Groundbox response", "parse");
        rows.push(...body.data as Array<Record<string, unknown>>);
        const next = typeof body.next_cursor === "string" && body.next_cursor ? body.next_cursor : undefined;
        if (!next) { cursor = undefined; break; }
        if (next === cursor) throw new ProviderError("Groundbox repeated a page cursor", "parse");
        cursor = next;
      }
      if (cursor && opts?.activeOnly) throw new ProviderError("Groundbox listing too long to read in full", "http");
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof TypeError) throw new ProviderError("Groundbox fetch failed (CORS/network)", "cors");
      throw new ProviderError("Could not parse Groundbox response", "parse");
    }
    return rows.filter((s) => s && typeof s === "object" && typeof s.id === "string" && s.id).map((s): Unit => {
      const id = s.id as string;
      const raw = String(s.status ?? "unknown");
      const st = state(raw);
      const meta = s.metadata && typeof s.metadata === "object" ? s.metadata as Record<string, unknown> : {};
      const checkout = s.checkout && typeof s.checkout === "object" ? (s.checkout as { repo?: unknown }).repo : undefined;
      const project = zoneOf(meta, checkout);
      const template = s.template && typeof s.template === "object" ? (s.template as { name?: unknown }).name : undefined;
      return {
        id: `groundbox:${id}`, provider: "groundbox", providerId: id,
        name: [meta.name, meta.ci_router_run, meta["ci-router-run"]].find((v): v is string => typeof v === "string" && !!v) ?? id, state: st, rawState: raw,
        vcpu: num(s.cpus), memGb: num(s.memory_gb), diskGb: num(s.disk_gb),
        createdAt: toIso(s.created_at),
        ...(st === "stopped" && { stoppedAt: toIso(s.stopped_at ?? s.shut_down_at) }),
        ...(project && { project: project[0], projectSource: project[1] }),
        metadata: {
          ...strings(meta),
          ...(typeof template === "string" && template ? { template } : {}),
          ...(typeof s.start === "string" ? { start: s.start } : {}),
          ...(typeof s.stop_reason === "string" ? { stop_reason: s.stop_reason } : {}),
        },
      };
    });
  },
};
