import { STATES, type Feed, type ProviderStatus } from "./feed";
import { PROVIDERS } from "./providers";
import type { Unit } from "./types";

export async function fetchLocal(url: string, signal: AbortSignal): Promise<Feed> {
  const endpoint = new URL(url, document.baseURI);
  if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password) throw new Error("Invalid host");
  const response = await fetch(endpoint, { signal, redirect: "error", credentials: "same-origin" });
  if (!response.ok) throw new Error("Fleet unavailable");
  const doc = await response.json();
  if (!(doc?.simbox === 1 || doc?.starbox === 1) || !Array.isArray(doc.units) ||
      doc.units.length > 50_000 || !Array.isArray(doc.providers)) throw new Error("Invalid fleet");
  const units = doc.units.map((u: Unit): Unit => {
    if (!PROVIDERS.some(p => p.id === u.provider) || !STATES.includes(u.state) || typeof u.id !== "string" ||
        typeof u.name !== "string" || typeof u.providerId !== "string") throw new Error("Invalid unit");
    return {
      id: u.id, provider: u.provider, providerId: u.providerId, state: u.state, name: u.name.slice(0, 128),
      vcpu: Number.isFinite(u.vcpu) ? u.vcpu : undefined, memGb: Number.isFinite(u.memGb) ? u.memGb : undefined,
      project: typeof u.project === "string" ? u.project.slice(0, 128) : undefined,
      projectSource: typeof u.projectSource === "string" ? u.projectSource.slice(0, 64) : undefined,
      createdAt: typeof u.createdAt === "string" ? u.createdAt : undefined,
      stoppedAt: typeof u.stoppedAt === "string" ? u.stoppedAt : undefined,
    };
  });
  const providers = PROVIDERS.map(({ id }): ProviderStatus => {
    const p = doc.providers.find((item: { id: string }) => item.id === id);
    const status = !p?.configured ? "disabled" : p.state === "ok" ? "ok" : p.state === "auth" ? "auth" : "error";
    return {
      id, status, live: Number.isSafeInteger(p?.count) ? p.count : 0, recent: Number.isSafeInteger(p?.recentStopped) ? p.recentStopped : 0,
      at: status === "ok" && Number.isSafeInteger(p?.at) ? Math.floor(p.at / 60_000) : 0,
    };
  });
  return { generatedAt: new Date().toISOString(), intervalSeconds: 15, recentMinutes: 30, units, providers };
}
