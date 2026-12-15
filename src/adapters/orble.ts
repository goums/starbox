import { pfetch } from "../net";
import type { Credentials, ProviderAdapter, Unit } from "../types";
import { ProviderError } from "../types";
import { num, toIso } from "./util";

export const orbleAdapter: ProviderAdapter = {
  id: "orble",
  async list(creds: Credentials, signal?: AbortSignal): Promise<Unit[]> {
    const headers: Record<string, string> = { Authorization: `Bearer ${creds.token}` };
    if (creds.extra?.project) headers["Orble-Project"] = creds.extra.project;
    let response: Response;
    try {
      response = await pfetch("https://orble.tech/v1/boxes", { headers, signal });
    } catch (error) {
      if (error instanceof TypeError) throw new ProviderError(error.message, "cors");
      throw new ProviderError(String(error), "network");
    }
    if (!response.ok) throw new ProviderError(`Orble returned ${response.status}`, response.status === 401 || response.status === 403 ? "auth" : "http", response.status);
    let boxes: Record<string, unknown>[];
    try { boxes = await response.json() as typeof boxes; }
    catch { throw new ProviderError("Invalid Orble response", "parse"); }
    if (!Array.isArray(boxes)) throw new ProviderError("Invalid Orble boxes response", "parse");
    return boxes.map((box) => {
      const providerId = String(box.name ?? "");
      const rawState = String(box.state ?? box.status ?? "unknown");
      const state: Unit["state"] =
        /run|active/i.test(rawState) ? "running" :
        /suspend|sleep/i.test(rawState) ? "sleeping" :
        /creat|provision|start/i.test(rawState) ? "deploying" :
        /stop/i.test(rawState) ? "stopped" :
        /delet/i.test(rawState) ? "stopping" : "error";
      const size = String(box.size ?? "");
      const specs: Record<string, [number, number]> = { micro: [1, 2], s: [2, 4], m: [4, 8], l: [8, 16] };
      const shape = specs[size];
      const memMib = num(box.mem_mib);
      return {
        id: `orble:${providerId}`, provider: "orble", providerId,
        name: String(box.alias ?? box.name ?? providerId), state, rawState,
        vcpu: num(box.vcpus) ?? num(box.vcpu) ?? shape?.[0],
        memGb: memMib === undefined ? (num(box.memory_gb) ?? shape?.[1]) : memMib / 1024,
        diskGb: num(box.disk_gib) ?? num(box.disk_gb),
        region: typeof box.region === "string" ? box.region : undefined,
        createdAt: toIso(box.created_at),
        project: typeof box.project === "string" && box.project ? box.project : undefined,
        projectSource: typeof box.project === "string" && box.project ? "project" : undefined,
        metadata: { ...(typeof box.hostname === "string" ? { hostname: box.hostname } : {}), ...(box.desktop === true ? { desktop: "true" } : {}) },
      };
    });
  },
};
