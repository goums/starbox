import type { ProviderId, Unit } from "./types";
import { config } from "./config";

const init = (extra: RequestInit = {}): RequestInit => ({ cache: "no-store", headers: config.headers, ...(config.credentials ? { credentials: "include" as const } : {}), ...extra });

export interface LocalStatus { id: ProviderId; configured: boolean; state: string; message?: string; count: number; stopped: number; stoppedKnown: boolean; stoppedShown: number; at?: number }
export interface LocalSnapshot { simbox: 1; starbox?: 1; version: string; at: number; pollSeconds: number; providers: LocalStatus[]; units: Unit[] }

/** Returns the snapshot when this page is served by the local Starbox server, otherwise null (e.g. GitHub Pages). */
export async function detectLocal(): Promise<LocalSnapshot | null> {
  try {
    const r = await fetch(`${config.apiUrl}/fleet`, init({ signal: AbortSignal.timeout(config.apiUrl === "./api" ? 2500 : 15000) }));
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const j = await r.json();
    return j?.simbox === 1 || j?.starbox === 1 ? (j as LocalSnapshot) : null;
  } catch { return null; }
}

export async function fetchLocal(refresh = false, stopped = false): Promise<LocalSnapshot> {
  const r = await fetch(`${config.apiUrl}/${refresh ? "refresh" : "fleet"}${stopped ? "?stopped=1" : ""}`, init({ method: refresh ? "POST" : "GET" }));
  if (!r.ok) throw new Error(`local server answered ${r.status}`);
  return r.json();
}
