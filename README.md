# ✦ Starbox

Every sandbox/VM you have running, across 16 sandbox providers, as ships in a 3D real-time-strategy space scene inspired by classic space-platform maps: each provider is a faction with its own town on a metal deck platform in its brand colours, neighbouring towns are joined by bridges, every sandbox is a ship parked or flying around its faction's town, and a town grows with its count of running VMs (an empty faction is a small outpost). Neighbouring factions skirmish from time to time, and a sandbox that stops is shot down by a neighbour and left as a wreck. A fixed-angle RTS camera and a bottom console (sector map, selection portrait and info, command card) round it out. All art is original.

![Starbox space fleet](docs/overview.jpg)

Each provider flies its own original ship, drawn to evoke the brand (palette, mascot or logo motif), not copied from it:

![The 16 provider ships](docs/ships.jpg)

**Hosted:** https://goums.github.io/starbox/ (path `/simbox/` until the rename is live). It opens on the two ci-router feeds, staging (`https://feed.stg.ci-router.com/feed.json`) and production (`https://feed.ci-router.com/feed.json`, not live until its release ships); every feed is merged into one fleet, and a feed that is offline contributes nothing (its status is in the Feeds dialog). They are set in the Pages workflow via the `STARBOX_FEEDS` repository variable (`name=url,name=url`) or its built-in default; the built-in Demo and any other feed can be added from the Feeds dialog.

## Architecture: producer and feeds

Starbox is split in two, so an API key never goes anywhere near a browser:

```
providers' list APIs -> producer (keys, in memory) -> GET /feed.json -> Starbox (any browser, GitHub Pages)
```

- The **producer** (`starbox feed`, a Node process or the Docker image in this repo) holds the provider keys, polls the providers' *list* endpoints through a hard-coded read-only allowlist and publishes ONE anonymous snapshot, `sandbox-activity-feed/v2`: provider, state, size, an opaque id that is re-salted every day, and coarse age buckets, with every change shown 0 to 60 s late; no names, hosts, IPs, metadata, zones, repos, exact times, raw errors or account ids. Spec, security model, env contract and deployment notes: [`FEED.md`](FEED.md).
- **Starbox** (this frontend) only reads feeds. It has no provider code and no key fields. Feeds come from a build-time seed (`VITE_STARBOX_FEEDS`), a runtime `STARBOX_CONFIG.feeds` list, `?feed=<url>` (asks for confirmation) and the Feeds dialog (stored in `localStorage`); every enabled feed is merged into one fleet. The built-in **Demo** feed needs nothing.

## Quick start (local, 2 steps)

1. **Run a producer** with the keys of the providers you use (needs Node 20+; every variable is listed in [`.env.example`](.env.example)):

   ```
   BRIQ_API_KEY=... MUNITO_API_KEY=... npx github:goums/starbox feed
   ```
   It serves `http://127.0.0.1:8787/feed.json` (and `/healthz`, nothing else), reading keys from the environment or `--env FILE`. A second key set for the same provider (say a staging account): `MUNITO_API_KEY__PROD=...`. Group labels are published only through `FEED_ZONE_MAP` (see FEED.md). To split one set of provider accounts into several feeds (staging and production), use `FEED_ZONE_INCLUDE` / `FEED_ZONE_EXCLUDE` (and `FEED_ZONE_FROM_NAME` for providers that give a unit no zone).
2. **Open Starbox** (the hosted page, `npm run dev`, or the built `dist/`), press the feeds button (or K), and click **Connect http://127.0.0.1:8787/feed.json**. A hosted https page reading a loopback feed is a "local network" request: Chrome may ask for permission (an unattended or headless Chrome shows nothing and the request times out), and Safari blocks it. If it does not connect, open Starbox from `npm run dev` or any local `http://127.0.0.1` copy of `dist/`, which always works.

Docker: `docker build -t starbox-feed . && docker run -p 8787:8787 -e MUNITO_API_KEY starbox-feed` (distroless, non-root, read-only filesystem friendly).

Starbox shows currently existing sandboxes plus the ones that stopped in the last `FEED_RECENT_MINUTES` (default 30), counted in a **"+N stopped"** button (up to 150 per provider are drawn).

![Stopped sandboxes revealed (capped)](docs/stopped-revealed.jpg)

**Debugging a provider:** the older `npx github:goums/starbox --inspect` / `--inspect-zones` still call each configured provider once from your machine and print the redacted shape of its first raw list item (field names and value types only), then exit.

## Renamed from Simbox

Starbox was called Simbox. Everything old keeps working: the `simbox` bin is an alias of `starbox`; every `STARBOX_*` variable also reads its legacy `SIMBOX_*` name (`STARBOX_PORT`, `STARBOX_HOST`, `STARBOX_ALLOWED_HOSTS`, `STARBOX_POLL_SECONDS`, `STARBOX_FULL_POLL_SECONDS`, `STARBOX_OPEN`, and the build-time `STARBOX_BASE` / `VITE_STARBOX_*`); `window.SIMBOX_CONFIG` is still read and `indexHtml()` sets both; the fleet JSON keeps `"simbox": 1` next to `"starbox": 1`. When installing from git, the dependency *key* names the folder in `node_modules`, so `"simbox": "github:goums/starbox#<sha>"` keeps `import … from "simbox/server"` working, while `"starbox": "github:goums/starbox#<sha>"` gives `starbox/server`. Old `github:goums/simbox#<sha>` URLs keep resolving through GitHub's rename redirect.

## Zones: internal to the producer

Zones are **never published and never shown**: format v2 has no zone field and the app has no zone UI. Each adapter still derives a raw zone per sandbox (the field below), because a producer uses it for exactly one thing, deciding which units one deployment publishes when two deployments share provider accounts (`FEED_ZONE_INCLUDE` / `FEED_ZONE_EXCLUDE`, [`FEED.md`](FEED.md) section 3). Providers have no common "project" concept, so each adapter picks the best field it has:

| Provider | Zone comes from (first match wins) |
|---|---|
| Boat | label `project` |
| Munito | metadata `project`, then `repo`, then `ci_router_env`, then `ci_router_run` |
| briq | `stack`, then `project`, then `repo` |
| InstaBox | metadata `project`, then `repo` |
| Superserve | metadata `project`, then `repo`, then `project` |
| Luxor | workspace id |
| Agent37 | `template` (when present) |
| Celesto | `project`, then `template_id` |
| run.cloud | tag `project`, then tag `repo`, then `fleet_group` |
| Lizard | `projectId`, then metadata `project`, then `template` |
| Orble | `project` |
| Depot | organization |
| Styne | metadata `project`, then `repo` |
| Avrea | `repository_full_name` (kind repo); otherwise none |
| Archil | none (the list API has no label or metadata) |
| Groundbox | metadata `project`, `repo`, `ci_router_env` or `ci-router-env`, `ci_router_run` or `ci-router-run`, then the checkout repo |

Sandboxes with none of these but a shared name prefix (two or more units, e.g. `api-…`) are grouped as `name prefix`; the rest go to the Unassigned salvage platform. `npx github:goums/starbox --inspect-zones` prints, per provider, the zone names found (id-like segments masked, e.g. `ci-router-stg-<id>`) with the field that produced each.

## Security

- Keys live only in the producer's environment. The producer can only make allowlisted `GET`/list calls (two Connect-RPC providers use a `POST` list call), never follows redirects, caps response sizes and refuses to publish a document that contains a configured key (raw or encoded). Its HTTP surface is `GET /feed.json` and `GET /healthz`; nothing a client sends reaches a provider. Full model, tests and the adversarial review findings: [`FEED.md`](FEED.md).
- The feed is public by design and carries only provider, state, size, a daily-rotated opaque id and coarse timing buckets (format v2): no zones, repos, names, environments or exact times, and every change is delayed 0 to 60 s so it cannot be lined up with public CI run times. What an observer can still infer is stated in [`FEED.md`](FEED.md) section 2.
- The frontend ships no provider clients or key fields (a test enforces it) and purges credentials older versions stored in `localStorage`. No telemetry, no third-party proxy.
- Use least-privilege/read-only provider keys where available (the producer only lists sandboxes).

## Running behind a proxy

By default the server only answers `127.0.0.1`/`localhost` and refuses any other `Host` or `Origin`. To put it behind a reverse proxy or a preview URL, opt in explicitly:

```bash
npx github:goums/starbox --host 0.0.0.0 --allow-host my-preview.example.com
# or: STARBOX_ALLOWED_HOSTS=my-preview.example.com,other.example.com STARBOX_HOST=0.0.0.0 npx github:goums/starbox
```

- `--allow-host <host>` (repeatable) or `STARBOX_ALLOWED_HOSTS` (comma-separated) adds exact hostnames (with or without `:port`) to the Host/Origin allowlist; `https://<host>` origins are then accepted too. Loopback keeps working.
- `--host <addr>` (or `STARBOX_HOST`) changes the bind address. A non-loopback address is refused unless at least one allowed host is set.
- There is **no login screen**: anyone who can reach the proxied URL sees your fleet (names, states, regions; never your keys). Keep the proxy private (SSO/IP allowlist) and use read-only keys.

## Embedding

Starbox can live inside another app's admin area: your backend keeps the provider keys, the browser only ever sees the normalised fleet JSON.

```bash
npm i github:goums/starbox#<commit-sha>      # no npm publish; builds on install (needs Node 20+)
```

**Server side** (`starbox/server`, ESM, typed):

| Export | What it does |
|---|---|
| `createNodeHandler(keys, opts?)` | `(req, res, next?)` handler for Express/Connect/plain `http`; calls `next()` for other paths |
| `createFleetHandler(keys, opts?)` | Fetch-API handler `(Request) => Promise<Response>` for Hono, Bun, Deno, Next route handlers |
| `getFleet(keys, { includeStopped? })` | framework-agnostic one-shot: lists every configured provider once and returns the snapshot |
| `createFleetService(keys, opts?)` | polling service with `snapshot(stopped?, { recentMinutes? }?)`, `refresh(full?)`, `close()` |
| `indexHtml({ basePath?, apiUrl?, mode? })` / `injectConfig(html, cfg)` | the built `index.html` with `window.STARBOX_CONFIG` (and an optional `<base>`) injected |
| `frontendDir` | absolute path of the built frontend (`index.html` + `assets/`) for your static middleware |

`Unit.stoppedAt?: string` is an ISO timestamp when the provider reports when a unit stopped, ended, or was destroyed. `snapshot(stopped?, { recentMinutes? })` adds stopped units within that age window regardless of `stopped`; the recent subset is newest first and capped at 200 total. Handlers accept `GET …/fleet?recent=<minutes>` for values greater than 0 through 1440, optionally combined with `stopped=1`. Observed transitions are timestamped at poll time when no provider timestamp is available. `keys` is an object by provider id (`{ boat: "…", lizard: { key: "…", projectId: "…" }, depot: { key: "…", orgId: "…" } }`), and/or the `.env` variable names (`BOAT_API_KEY`, `LIZARD_PROJECT_ID`, …). The handlers serve `GET …/fleet[?stopped=1]` and `POST …/refresh[?full=1]`, match on the last path segment (so any mount prefix works), cache the snapshot and poll in the background (`pollSeconds`, default 15) after the first request. Call `.close()` on shutdown.

```js
// Express
import express from "express";
import { createNodeHandler, indexHtml, frontendDir } from "starbox/server";

const app = express();
app.use("/admin/starbox", requireAdmin);                       // YOUR auth, first
app.use("/admin/starbox/api", createNodeHandler({ boat: process.env.BOAT_API_KEY, briq: process.env.BRIQ_API_KEY }));
app.get(["/admin/starbox", "/admin/starbox/"], (_req, res) => res.type("html").send(indexHtml({ basePath: "/admin/starbox" })));
app.use("/admin/starbox", express.static(frontendDir, { index: false }));
```

```js
// Hono (Node adapter shown; the handler itself is runtime-agnostic)
import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { createFleetHandler, indexHtml } from "starbox/server";

const app = new Hono();
const fleet = createFleetHandler({ boat: process.env.BOAT_API_KEY });
app.use("/admin/starbox/*", requireAdmin);                     // YOUR auth, first
app.all("/admin/starbox/api/*", (c) => fleet(c.req.raw));
app.get("/admin/starbox", (c) => c.html(indexHtml({ basePath: "/admin/starbox" })));
app.use("/admin/starbox/assets/*", serveStatic({ root: "./node_modules/starbox/dist", rewriteRequestPath: (p) => p.replace("/admin/starbox", "") }));
```

**Frontend** configuration, at runtime (`window.STARBOX_CONFIG`, which `indexHtml()` injects) or at build time:

| Runtime key | Build-time env | Meaning |
|---|---|---|
| `mode: "embedded"` | `VITE_STARBOX_MODE=embedded` | no onboarding or keys screen; the fleet always comes from the API; failures show a "Fleet unavailable" state and retry every 5 s |
| `apiUrl` | `VITE_STARBOX_API_URL` | base of the fleet API (default `./api`, relative to the page or `<base>`) |
| `headers`, `credentials` | | extra request headers / send cookies for a cross-origin API (same-origin is simplest) |
| | `STARBOX_BASE` | asset base path for `vite build` (default `./`, which already works under any path when the page URL is `…/starbox/` or you inject `<base>`) |

To build your own copy of the frontend: `STARBOX_BASE=/admin/starbox/ VITE_STARBOX_MODE=embedded VITE_STARBOX_API_URL=/admin/starbox/api npm run build`.

> **The host app must put Starbox behind its own authentication.** The handlers do no auth, check no Host/Origin and send no CORS headers; the fleet JSON (sandbox names, states, regions, projects) is only as private as the route you mount them on. Keys stay in your server process and never reach the browser; use read-only keys.

## What you get

- One unit model per provider (Boat → sailboats, Lizard → lizards, Depot → forklifts, Styne → pigs…), scaled by vCPU/RAM.
- Click a unit: a voice line (Web Speech API, per-provider pitch/rate, state-aware lines) and the console shows its portrait, provider, id, size, state, uptime, region and metadata. Hotkeys: F focus, N next base, I cycle idle units, H reset camera, R refresh, T stopped toggle, K providers, M mute, ? help; WASD/drag pan, wheel zoom, Q/E rotate.
- Bubbles for sleeping / deploying / running (and the current command when a provider exposes it; none of the 16 list APIs do today).
- Units grouped into **faction towns** by provider (16 fixed territories on a hex-offset grid, neighbours skirmish); a town's tier (outpost, camp, village, town, city, capital) follows its running-VM count, and the zone/project is secondary info in the panels.
- **Faction fights**: a random skirmish every 20 to 40 seconds between neighbouring factions (nothing changes in the fleet), and a ship of a neighbouring faction shoots down a sandbox when it stops, leaving a wreck. At most 2 at a time, sounds follow the mute button, toggle in Settings (S), with buttons to start a skirmish or stop a demo sandbox.
- Polling refresh; units spawn and despawn with animations. Demo mode (button in the UI, or `?demo=1`) works without any key.

![Selecting a unit](docs/unit-panel.jpg)

## Providers

boat, munito, briq, instabox, luxor, agents37, run.cloud, lizard, celesto, superserve, orble, depot, styne, avrea, archil, groundbox. [`PROVIDERS.md`](PROVIDERS.md) has the API docs, auth, list endpoint, field mapping and CORS probe results for each. The adapters were written from docs and SDKs and are unit-tested against documented response shapes; they have not yet been validated against real accounts, so please report mismatches. Optional per-provider scoping variables (`LUXOR_WORKSPACE_ID`, `LIZARD_PROJECT_ID`, `ORBLE_PROJECT`, `DEPOT_ORG_ID`) are in `.env.example`.

## Develop

```
npm install        # also builds (prepare)
npm run dev        # frontend only, http://localhost:5173 (demo + feeds)
npm test           # adapter + server tests
npm run build      # typecheck + frontend (dist/) + server bundle (dist-server/)
npm run start -- feed   # run a producer (keys from the environment)
```

Stack: Vite, TypeScript, three.js, a dependency-free Node HTTP server. Adapters live in `src/adapters/` and are used by the server side only (producer and the legacy local server).

Not affiliated with any provider; provider names and logos are trademarks of their owners.
