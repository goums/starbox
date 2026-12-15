import type { ProviderId, Unit } from "./types";

export interface LocalStatus { id: ProviderId; configured: boolean; state: string; message?: string; count: number; stopped: number; stoppedKnown: boolean; stoppedShown: number; at?: number }
export interface LocalSnapshot { simbox: 1; version: string; at: number; pollSeconds: number; providers: LocalStatus[]; units: Unit[] }

/** Returns the snapshot when this page is served by the local Simbox server, otherwise null (e.g. GitHub Pages). */
export async function detectLocal(): Promise<LocalSnapshot | null> {
  try {
    const r = await fetch("./api/fleet", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const j = await r.json();
    return j?.simbox === 1 ? (j as LocalSnapshot) : null;
  } catch { return null; }
}

export async function fetchLocal(refresh = false, stopped = false): Promise<LocalSnapshot> {
  const r = await fetch("./api/" + (refresh ? "refresh" : "fleet") + (stopped ? "?stopped=1" : ""), { method: refresh ? "POST" : "GET", cache: "no-store" });
  if (!r.ok) throw new Error(`local server answered ${r.status}`);
  return r.json();
}
