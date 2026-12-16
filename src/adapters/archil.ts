import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit, UnitState } from "../types";
import { ProviderError } from "../types";
import { num, toIso } from "./util";

/** Archil API keys are specific to the region they were created in; each region has its own control plane. */
export const ARCHIL_REGIONS: Readonly<Record<string, string>> = Object.freeze({
  "aws-us-east-1": "control.green.us-east-1.aws.prod.archil.com",
  "aws-eu-west-1": "control.green.eu-west-1.aws.prod.archil.com",
  "aws-us-west-2": "control.green.us-west-2.aws.prod.archil.com",
  "gcp-us-central1": "control.blue.us-central1.gcp.prod.archil.com",
});

/** Region that worked for a credentials object; bound to its lifetime so the token string is never retained here. */
const found = new WeakMap<Credentials, string>();

function state(raw: string): UnitState {
  switch (raw) {
    case "running": return "running";
    case "pending": return "deploying";
    case "paused": return "sleeping";
    case "pausing": case "stopping": case "deleting": return "stopping";
    case "stopped": case "exited": case "deleted": return "stopped";
    default: return "error";
  }
}

async function listRegion(region: string, creds: Credentials, signal?: AbortSignal): Promise<Array<Record<string, unknown>>> {
  let response: Response;
  try { response = await pfetch(`https://${ARCHIL_REGIONS[region]}/api/sandboxes`, { headers: { Authorization: `Bearer ${creds.token}` }, signal }); }
  catch (error) {
    if (error instanceof TypeError) throw new ProviderError("Archil fetch failed (CORS/network)", "cors");
    throw new ProviderError("Archil request failed", "network");
  }
  if (response.status === 401 || response.status === 403) throw new ProviderError("Archil authentication failed", "auth", response.status);
  if (!response.ok) throw new ProviderError(`Archil HTTP ${response.status}`, "http", response.status);
  let body: { success?: boolean; data?: { sandboxes?: Array<Record<string, unknown>> } };
  try { body = await response.json() as typeof body; } catch { throw new ProviderError("Could not parse Archil response", "parse"); }
  if (body.success === false || !Array.isArray(body.data?.sandboxes)) throw new ProviderError("Could not parse Archil response", "parse");
  return body.data.sandboxes;
}

export const archilAdapter: ProviderAdapter = {
  id: "archil",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const configured = creds.extra?.region;
    if (configured && !ARCHIL_REGIONS[configured]) throw new ProviderError("Unknown Archil region", "auth");
    const order = configured ? [configured] : [found.get(creds) ?? "aws-us-east-1", ...Object.keys(ARCHIL_REGIONS)].filter((r, i, all) => all.indexOf(r) === i);
    let rows: Array<Record<string, unknown>> | undefined;
    let firstError: ProviderError | undefined;
    for (const region of order) {
      try { rows = await listRegion(region, creds, signal); if (!configured) found.set(creds, region); break; }
      catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        firstError ??= error;
        if (error.kind !== "auth") throw error;
      }
    }
    if (!rows) throw firstError!;
    return rows.filter((s) => typeof s.sandbox_id === "string").map((s): Unit => {
      const raw = String(s.status ?? "unknown");
      const st = state(raw);
      const mem = num(s.mem_size_mib);
      return {
        id: `archil:${s.sandbox_id}`, provider: "archil", providerId: s.sandbox_id as string,
        name: String(s.name ?? s.sandbox_id), state: st, rawState: raw,
        vcpu: num(s.vcpu_count), memGb: mem === undefined ? undefined : mem / 1024,
        createdAt: toIso(s.created_at),
        ...(st === "stopped" && { stoppedAt: toIso(s.finished_at) }),
        metadata: Object.fromEntries(Object.entries({ image: s.base_image, platform: s.platform, exit_reason: s.exit_reason }).filter(([, v]) => typeof v === "string" && v).map(([k, v]) => [k, String(v)])),
      };
    });
  },
};
