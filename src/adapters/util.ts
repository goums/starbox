/** Provider timestamps arrive as ISO strings, epoch seconds or epoch milliseconds. */
export function toIso(v: unknown): string | undefined {
  if (typeof v === "string") return Number.isNaN(Date.parse(v)) ? undefined : v;
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  return undefined;
}

export const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

export function strings(o: unknown): Record<string, string> {
  if (!o || typeof o !== "object") return {};
  return Object.fromEntries(Object.entries(o as Record<string, unknown>).filter(([, v]) => v != null).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
}
