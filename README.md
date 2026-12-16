# ✦ Starbox

Every sandbox/VM you have running, across 13 sandbox providers, as ships in a 3D real-time-strategy space scene inspired by classic space-platform maps: each project is a command station on a metal deck platform, platforms are joined by bridges, every sandbox is a ship parked or flying around its base, and unassigned sandboxes sit on a damaged salvage platform. A fixed-angle RTS camera and a bottom console (sector map, selection portrait and info, command card) round it out. All art is original.

![Starbox space fleet](docs/overview.jpg)

Each provider flies its own original ship, drawn to evoke the brand (palette, mascot or logo motif), not copied from it:

![The 13 provider ships](docs/ships.jpg)

**Hosted demo:** https://goums.github.io/starbox/ (demo data; briq and lizard also work live with a key typed into the page). For all 13 providers, run it locally.

## Quick start (local, 3 steps)

1. **Create a `.env`** in any folder, with the keys of the providers you use (copy [`.env.example`](.env.example): every variable has a link to where the key is created). Leave out the providers you don't use.

   ```
   BOAT_API_KEY=...
   BRIQ_API_KEY=...
   ```
2. **Run it** from that folder (needs Node 20+):

   ```
   npx github:goums/starbox
   ```
   or, from a clone: `git clone https://github.com/goums/starbox && cd starbox && pnpm i && pnpm start` (put `.env` in the repo folder, or use `--env path/to/.env`).
3. **Done.** Your browser opens http://127.0.0.1:1420. Providers without a key show as *not configured*; a wrong key shows *bad key* without breaking the others.

Starbox shows **currently existing** sandboxes: stopped/terminated ones are hidden and counted in a **"+N stopped"** button in the top bar (click to reveal up to 150 of the newest per provider; the rest are counted but not drawn, so a 3,000-sandbox account stays smooth). Where a provider API can filter by state (munito, run.cloud) only live sandboxes are fetched every poll; the full list is refreshed every 5 minutes for the counter.

![Stopped sandboxes revealed (capped)](docs/stopped-revealed.jpg)

Options: `--port N` (or `STARBOX_PORT`, default 1420, falls back to the next free port), `--env FILE`, `--no-open` (or `STARBOX_OPEN=0`), `STARBOX_POLL_SECONDS` (default 15), `STARBOX_FULL_POLL_SECONDS` (default 300).

**Debugging a provider:** `npx github:goums/starbox --inspect` calls each configured provider once and prints the redacted shape of its first raw list item (field names and value types only, no values) plus how well the fields mapped, then exits. Paste that output into an issue when a provider shows the wrong sizes or no project grouping.

![Local mode with dummy keys](docs/local-dummy-keys.jpg)

## Renamed from Simbox

Starbox was called Simbox. Everything old keeps working: the `simbox` bin is an alias of `starbox`; every `STARBOX_*` variable also reads its legacy `SIMBOX_*` name (`STARBOX_PORT`, `STARBOX_HOST`, `STARBOX_ALLOWED_HOSTS`, `STARBOX_POLL_SECONDS`, `STARBOX_FULL_POLL_SECONDS`, `STARBOX_OPEN`, and the build-time `STARBOX_BASE` / `VITE_STARBOX_*`); `window.SIMBOX_CONFIG` is still read and `indexHtml()` sets both; the fleet JSON keeps `"simbox": 1` next to `"starbox": 1`. When installing from git, the dependency *key* names the folder in `node_modules`, so `"simbox": "github:goums/starbox#<sha>"` keeps `import … from "simbox/server"` working, while `"starbox": "github:goums/starbox#<sha>"` gives `starbox/server`. Old `github:goums/simbox#<sha>` URLs keep resolving through GitHub's rename redirect.

## Zones: what the labels mean

Each platform is a **zone**: the project key Starbox derives for every sandbox. Providers have no common "project" concept, so each adapter picks the best field it has, and the zone label shows where it came from, e.g. `Munito · env`, `Orble · project`, `Lizard · template` (a zone fed by several providers shows the main source plus `+N`). Click a zone label for the full name and every provider field behind it; long ids are shortened to a prefix plus the last 6 characters, and the full value is in the tooltip.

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

Sandboxes with none of these but a shared name prefix (two or more units, e.g. `api-…`) are grouped as `name prefix`; the rest go to the Unassigned salvage platform. `npx github:goums/starbox --inspect-zones` prints, per provider, the zone names found (id-like segments masked, e.g. `ci-router-stg-<id>`) with the field that produced each.

## Security

- The local server binds **127.0.0.1 only**, rejects requests whose `Host`/`Origin` isn't itself (DNS-rebinding and cross-site protection) and sends **no CORS headers**, so other websites can't read it.
- Your keys are read from `.env` / the environment by the Node process, used only to call each provider's own API, and **never sent to the browser**: `/api/fleet` returns normalised units and per-provider status only. Provider error messages are scrubbed of key values before they reach the UI.
- No telemetry, no third-party proxy. Use least-privilege/read-only keys where the provider offers them (Starbox only lists sandboxes). Keep `.env` out of git (it is in `.gitignore`).
- The hosted GitHub Pages build is frontend-only: keys typed there live in your browser's `localStorage` and go only to the provider. Most provider APIs send no CORS headers, so only briq and lizard work from Pages; see [`PROVIDERS.md`](PROVIDERS.md).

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
- Bubbles for sleeping / deploying / running (and the current command when a provider exposes it; none of the 13 list APIs do today).
- Units grouped into **bases** by project (label, metadata, repo or shared name prefix); the rest gather in the Unassigned debris field.
- Polling refresh; units spawn and despawn with animations. Demo mode (button in the UI, or `?demo=1`) works without any key.

![Selecting a unit](docs/unit-panel.jpg)

## Providers

boat, munito, briq, instabox, luxor, agents37, run.cloud, lizard, celesto, superserve, orble, depot, styne. [`PROVIDERS.md`](PROVIDERS.md) has the API docs, auth, list endpoint, field mapping and CORS probe results for each. The adapters were written from docs and SDKs and are unit-tested against documented response shapes; they have not yet been validated against real accounts, so please report mismatches. Optional per-provider scoping variables (`LUXOR_WORKSPACE_ID`, `LIZARD_PROJECT_ID`, `ORBLE_PROJECT`, `DEPOT_ORG_ID`) are in `.env.example`.

Boat: `BOAT_API_KEY` is the supported path. "Sign in with Boat" (OAuth2 + PKCE) exists only in the hosted build and needs a client_id registered with Boat; serving on port 1420 (the default) matches the only origin Boat's API currently allows, but OAuth was not validated.

## Develop

```
npm install        # also builds (prepare)
npm run dev        # frontend only, http://localhost:5173 (demo mode / browser keys)
npm test           # adapter + server tests
npm run build      # typecheck + frontend (dist/) + server bundle (dist-server/)
npm start          # local server on 127.0.0.1:1420
```

Stack: Vite, TypeScript, three.js, a dependency-free Node HTTP server. Adapters live in `src/adapters/` and are shared by the browser build and the server.

![Hosted onboarding](docs/hosted-onboarding.jpg)
