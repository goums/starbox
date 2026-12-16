import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";

/** Documented REST API first (docs.boat.dev: https://boat.dev/api/v1, scoped keys need the sandbox.read action); the older /api/box/v1 route is tried when the first one answers 401/403/404. */
const BASES = ["https://boat.dev/api/v1", "https://boat.dev/api/box/v1"];
const normalizeState = (raw: string): UnitState => {
  if (["ready", "idle", "running"].includes(raw)) return "running";
  if (raw === "archiving") return "stopping";
  if (raw === "archived" || raw === "stopped" || raw === "cancelled") return "stopped";
  if (raw === "error" || raw === "failed") return "error";
  return "deploying";
};

async function listFrom(base: string, creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
  const units: Unit[] = [];
  let cursor: string | undefined;
  try {
    do {
      const url = new URL(`${base}/sandboxes`);
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const headers: Record<string, string> = { Authorization: `Bearer ${creds.token}` };
      if (creds.extra?.org) headers["X-Boat-Org"] = creds.extra.org;
      const response = await pfetch(url, { headers, signal });
      if (response.status === 403) throw new ProviderError("Boat key not allowed to list sandboxes (CI-scoped key?)", "auth", 403);
      if (!response.ok) throw new ProviderError(`Boat HTTP ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
      const page = await response.json() as { sandboxes?: Array<Record<string, unknown>>; pageInfo?: { nextCursor?: string | null; hasMore?: boolean } };
      for (const row of page.sandboxes ?? []) {
        if (typeof row.id !== "string") continue;
        const providerId = row.id;
        const raw = String(row.state ?? "unknown");
        const labels = row.labels && typeof row.labels === "object" ? row.labels as Record<string, unknown> : {};
        const environment = typeof row.environment === "string" && row.environment ? row.environment : undefined;
        const project = typeof labels.project === "string" ? labels.project : environment;
        const state = normalizeState(raw);
        units.push({
          id: `boat:${providerId}`, provider: "boat", providerId,
          name: String(row.name ?? providerId), state, rawState: raw,
          ...(typeof row.vcpu === "number" && { vcpu: row.vcpu }),
          ...(typeof row.memoryGB === "number" && { memGb: row.memoryGB }),
          ...(typeof row.diskGB === "number" && { diskGb: row.diskGB }),
          ...(typeof row.region === "string" && { region: row.region }),
          ...(typeof row.createdAt === "string" && { createdAt: row.createdAt }),
          ...(state === "stopped" && typeof row.stoppedAt === "string" && { stoppedAt: row.stoppedAt }),
          ...(project && { project, projectSource: typeof labels.project === "string" ? "label:project" : "environment" }),
          metadata: Object.fromEntries(Object.entries({ ...labels, orgId: row.orgId }).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])),
        });
      }
      cursor = page.pageInfo?.hasMore === false ? undefined : page.pageInfo?.nextCursor ?? undefined;
    } while (cursor);
    return units;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof TypeError) throw new ProviderError("Boat request blocked by CORS or network", "cors");
    throw new ProviderError("Unable to parse Boat inventory", "parse");
  }
}

export const boatAdapter: ProviderAdapter = {
  id: "boat",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    let first: ProviderError | undefined;
    for (const base of BASES) {
      try { return await listFrom(base, creds, signal); }
      catch (error) {
        if (!(error instanceof ProviderError) || ![401, 403, 404].includes(error.status ?? 0)) throw error;
        first ??= error;
      }
    }
    throw first!;
  },
};

export const boatOAuth = {
  authorizeUrl: "https://boat.dev/api/box/oauth2/authorize",
  tokenUrl: "https://boat.dev/api/box/oauth2/token",
  scopes: ["sandbox.read"],
  note: "OAuth authorization code with S256 PKCE is advertised. No RFC7591 registration endpoint is advertised; a public client_id must be pre-registered. Token endpoint CORS was not probed; live resource CORS allows only http://localhost:1420, excluding GitHub Pages.",
};
