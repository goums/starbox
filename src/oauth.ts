// Minimal OAuth2 authorization-code + PKCE client for pure SPAs (no backend).
import type { ProviderId } from "./types";

export interface OAuthConfig {
  authorizeUrl: string;
  tokenUrl: string;
  /** Pre-registered public client id, if the provider has one for us */
  clientId?: string;
  /** RFC 7591 dynamic client registration endpoint, used when no clientId is set */
  registrationUrl?: string;
  scopes: string[];
  /** extra authorize params e.g. resource */
  extraParams?: Record<string, string>;
}

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export const redirectUri = () => location.origin + location.pathname;

export async function startOAuth(provider: ProviderId, cfg: OAuthConfig, knownClientId?: string): Promise<{ clientId: string }> {
  let clientId = cfg.clientId ?? knownClientId;
  if (!clientId && cfg.registrationUrl) {
    const r = await fetch(cfg.registrationUrl, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Sandbox RTS", redirect_uris: [redirectUri()], grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none", scope: cfg.scopes.join(" ") }),
    });
    if (!r.ok) throw new Error(`client registration failed (${r.status})`);
    clientId = (await r.json()).client_id as string;
  }
  if (!clientId) throw new Error("no OAuth client id available for this provider");
  const verifier = rand(48);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = rand(16);
  sessionStorage.setItem("sandbox-rts:oauth", JSON.stringify({ provider, verifier, state, clientId, tokenUrl: cfg.tokenUrl }));
  const u = new URL(cfg.authorizeUrl);
  u.search = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri(), scope: cfg.scopes.join(" "), state, code_challenge: challenge, code_challenge_method: "S256", ...(cfg.extraParams ?? {}) }).toString();
  location.assign(u.toString());
  return { clientId };
}

/** Call on page load. If we're returning from an authorize redirect, exchanges the code and returns the token. */
export async function finishOAuth(): Promise<{ provider: ProviderId; token: string; clientId: string; refreshToken?: string } | null> {
  const p = new URLSearchParams(location.search);
  const code = p.get("code"), state = p.get("state");
  const raw = sessionStorage.getItem("sandbox-rts:oauth");
  if (!code || !state || !raw) return null;
  const s = JSON.parse(raw) as { provider: ProviderId; verifier: string; state: string; clientId: string; tokenUrl: string };
  history.replaceState(null, "", redirectUri());
  sessionStorage.removeItem("sandbox-rts:oauth");
  if (s.state !== state) throw new Error("OAuth state mismatch");
  const r = await fetch(s.tokenUrl, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri(), client_id: s.clientId, code_verifier: s.verifier }),
  });
  if (!r.ok) throw new Error(`token exchange failed (${r.status})`);
  const j = await r.json();
  return { provider: s.provider, token: j.access_token, clientId: s.clientId, refreshToken: j.refresh_token };
}
