let proxy: string | undefined;
export const setProxy = (url?: string) => { proxy = url?.trim() || undefined; };

type Tap = (url: string, body: unknown) => void;
let tap: Tap | undefined;
/** Debug hook (starbox --inspect): receives every parsed JSON response body. */
export const setTap = (fn?: Tap) => { tap = fn; };

/** fetch that optionally goes through a USER-SUPPLIED CORS proxy (off by default). Template: use {url} or the target is appended URL-encoded. */
export async function pfetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const target = input instanceof Request ? input.url : String(input);
  let res: Response;
  if (!proxy) res = await fetch(input, init);
  else res = await fetch(proxy.includes("{url}") ? proxy.replace("{url}", encodeURIComponent(target)) : proxy + encodeURIComponent(target), init);
  if (tap) { const t = tap; try { t(target, await res.clone().json()); } catch { /* not JSON */ } }
  return res;
}
