import { createHmac } from "node:crypto";
import type { ProviderId } from "../../src/types";
import type { Kind } from "./spec";

/** Opaque, per-process unit id: base64url(HMAC-SHA256(salt, provider|realId))[0:12]. */
export function opaqueId(salt: Buffer, provider: ProviderId, realId: string): string {
  return createHmac("sha256", salt).update(`id|${provider}|${realId}`).digest("base64url").slice(0, 12);
}

const KIND_BY_SOURCE: Record<string, Kind> = {
  "label:project": "project", "metadata.project": "project", "metadata:project": "project", "tags.project": "project", project: "project", projectId: "project",
  "metadata.repo": "repo", "metadata:repo": "repo", "tags.repo": "repo", repo: "repo",
  "metadata.ci_router_env": "env", environment: "env", "metadata.ci_router_run": "run",
  stack: "stack", template: "template", fleet_group: "fleet", workspace: "workspace", organization: "org", "name-prefix": "prefix",
};

/** Fixed vocabulary for "which kind of provider field produced the zone"; field names never leave the producer. */
export function kindOf(source: string | undefined): Kind {
  if (!source) return "none";
  return KIND_BY_SOURCE[source] ?? "other";
}

export const toMinute = (iso: string | undefined): number => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) && t > 0 ? Math.floor(t / 60000) : 0;
};
