let proxy: string | undefined;
export const setProxy = (url?: string) => { proxy = url?.trim() || undefined; };

/** fetch that optionally goes through a USER-SUPPLIED CORS proxy (off by default). Template: use {url} or the target is appended URL-encoded. */
export function pfetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!proxy) return fetch(input, init);
  const target = input instanceof Request ? input.url : String(input);
  const url = proxy.includes("{url}") ? proxy.replace("{url}", encodeURIComponent(target)) : proxy + encodeURIComponent(target);
  return fetch(url, init);
}
