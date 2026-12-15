import type { ProviderId } from "./types";
import type { OAuthConfig } from "./oauth";

export type CorsStatus = "ok" | "needs-cors";

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  /** What a unit of this provider is called */
  unitName: string;
  unitEmoji: string;
  color: string;
  tagline: string;
  website: string;
  docsUrl: string;
  keysUrl?: string;
  keyHeader: string;
  keyPlaceholder: string;
  cors: CorsStatus;
  corsNote: string;
  oauth?: OAuthConfig & { buttonLabel: string; note: string };
}

const NEEDS = (why: string) => ({ cors: "needs-cors" as const, corsNote: why });

export const PROVIDERS: ProviderMeta[] = [
  { id: "boat", name: "Boat", unitName: "Boat", unitEmoji: "⛵", color: "#1e90ff", tagline: "KVM VMs that sail", website: "https://boat.dev", docsUrl: "https://docs.boat.dev", keysUrl: "https://boat.dev", keyHeader: "Authorization: Bearer", keyPlaceholder: "Boat API key or OAuth token",
    ...NEEDS("Boat's API only allows the origin http://localhost:1420 (its desktop app), so a page on github.io is blocked by the browser. \"Sign in with Boat\" is wired (OAuth 2 code + PKCE) but Boat advertises no dynamic client registration, so it needs a client_id that Boat registers for this origin."),
    oauth: { authorizeUrl: "https://boat.dev/api/box/oauth2/authorize", tokenUrl: "https://boat.dev/api/box/oauth2/token", scopes: ["sandbox.read"], buttonLabel: "Sign in with Boat", note: "Needs an OAuth client_id registered with Boat for this page's URL (redirect URI)." } },
  { id: "munito", name: "Munito", unitName: "Cannon", unitEmoji: "💣", color: "#e0533d", tagline: "microVM artillery", website: "https://munito.ai", docsUrl: "https://docs.munito.ai/api/listSandboxes", keysUrl: "https://console.munito.ai/keys", keyHeader: "Authorization: Bearer", keyPlaceholder: "Munito API key",
    ...NEEDS("Preflight answers \"Disallowed CORS origin\" for github.io: Munito keeps an origin allowlist.") },
  { id: "briq", name: "briq", unitName: "Brick-bot", unitEmoji: "🧱", color: "#ff9f1a", tagline: "bricks that build themselves", website: "https://briq.cloud", docsUrl: "https://briq.cloud/docs/api/reference", keyHeader: "Authorization: Bearer", keyPlaceholder: "briq API key",
    cors: "ok", corsNote: "Sends access-control-allow-origin: * (live-probed): works straight from the browser." },
  { id: "instabox", name: "InstaBox", unitName: "Crate", unitEmoji: "📦", color: "#f6d743", tagline: "instant boxes", website: "https://instabox.sh", docsUrl: "https://instabox.sh/docs/integrations/sdk-quickstart", keysUrl: "https://dashboard.instabox.sh/api-keys", keyHeader: "Authorization: Bearer", keyPlaceholder: "InstaBox API key",
    ...NEEDS("No access-control-* headers on the API (probed): blocked in browsers. InstaBox docs also tell users never to put the key in a browser.") },
  { id: "luxor", name: "Luxor", unitName: "Obelisk", unitEmoji: "🔺", color: "#d9b44a", tagline: "agent cloud of the sands", website: "https://luxor.ai", docsUrl: "https://luxor.ai/docs/sandbox/sdk", keysUrl: "https://luxor.ai/settings/api-keys", keyHeader: "Authorization: Bearer", keyPlaceholder: "lx_… workspace key",
    ...NEEDS("Preflight lists Authorization but returns no access-control-allow-origin for github.io: blocked.") },
  { id: "agents37", name: "Agent37", unitName: "Spy", unitEmoji: "🕵️", color: "#4a5568", tagline: "persistent agent sandboxes", website: "https://www.agent37.com", docsUrl: "https://www.agent37.com/docs/agents-api/instances/list", keyHeader: "Authorization: Bearer", keyPlaceholder: "Agent37 API key",
    ...NEEDS("OPTIONS returns 204 with no CORS headers: blocked.") },
  { id: "runcloud", name: "run.cloud", unitName: "Cloud", unitEmoji: "☁️", color: "#7fd6ff", tagline: "Firecracker in the clouds", website: "https://run.cloud", docsUrl: "https://run.cloud/docs", keyHeader: "Authorization: Bearer", keyPlaceholder: "run.cloud API key",
    ...NEEDS("No access-control-allow-origin on OPTIONS or GET (probed): blocked.") },
  { id: "lizard", name: "Lizard", unitName: "Lizard", unitEmoji: "🦎", color: "#3ddc84", tagline: "Firecracker microVMs", website: "https://lizard.build", docsUrl: "https://lizard.build/docs/sandboxes/sdk-reference/", keysUrl: "https://lizard.build/settings/api-keys", keyHeader: "Authorization: Bearer", keyPlaceholder: "Lizard API key",
    cors: "ok", corsNote: "Returned access-control-allow-origin: https://goums.github.io for this origin (live-probed)." },
  { id: "celesto", name: "Celesto", unitName: "Star-ship", unitEmoji: "🛸", color: "#a77bff", tagline: "cloud computers among the stars", website: "https://celesto.ai", docsUrl: "https://celesto.ai/docs/cloud/computers", keyHeader: "Authorization: Bearer", keyPlaceholder: "Celesto API key",
    ...NEEDS("Preflight answers \"Disallowed CORS origin\": origin allowlist excludes github.io.") },
  { id: "superserve", name: "Superserve", unitName: "Waiter-bot", unitEmoji: "🤖", color: "#ff4fa3", tagline: "persistent agent VMs, served hot", website: "https://www.superserve.ai", docsUrl: "https://docs.superserve.ai/api-reference/sandboxes/list-all-sandboxes", keyHeader: "X-API-Key", keyPlaceholder: "Superserve API key",
    ...NEEDS("No CORS headers (OPTIONS 404): blocked.") },
  { id: "orble", name: "Orble", unitName: "Orb", unitEmoji: "🔮", color: "#19e6d3", tagline: "Linux boxes for agents", website: "https://orble.tech", docsUrl: "https://orble.tech/docs/typescript", keyHeader: "Authorization: Bearer", keyPlaceholder: "orble_… API key",
    ...NEEDS("OPTIONS returns 405 and no CORS headers: blocked.") },
  { id: "depot", name: "Depot", unitName: "Forklift", unitEmoji: "🚜", color: "#a1887f", tagline: "containers delivered fast", website: "https://depot.dev", docsUrl: "https://depot.dev/docs/api/sandbox-sdk-reference", keysUrl: "https://depot.dev/orgs/_/settings", keyHeader: "Authorization: Bearer", keyPlaceholder: "Depot token",
    ...NEEDS("Connect-RPC POST: preflight 405 and no CORS headers: blocked.") },
  { id: "styne", name: "Styne", unitName: "Pig", unitEmoji: "🐷", color: "#ff9eb5", tagline: "runner microVMs in the sty", website: "https://styne.ai", docsUrl: "https://docs.styne.ai/api-v1", keyHeader: "Authorization: Bearer", keyPlaceholder: "Styne API key",
    ...NEEDS("OPTIONS 405 and no CORS headers (probed): blocked.") },
];

export const BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.id, p])) as Record<ProviderId, ProviderMeta>;
