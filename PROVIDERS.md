# Sandbox RTS: provider capability matrix

Probed 2026-12-15 from a cloud machine with `curl`, sending `Origin: https://goums.github.io` (the Pages origin), unauthenticated: an `OPTIONS` preflight (`Access-Control-Request-Method: GET`, `...-Headers: authorization,content-type`) and a plain `GET` (expect 401). A browser only lets a page read a response when `access-control-allow-origin` (ACAO) matches the page origin, so "no ACAO" = unusable from a static page. Findings were produced by per-provider research agents plus my own spot checks (Boat). "CR router" resolved to **ci-router** (ci-router.com; goums/benchmark-private, goums/benchmark). All 13 names resolved to real services.

## Summary

| Provider | Service | Auth | List endpoint | Browser CORS from github.io | Confidence |
|---|---|---|---|---|---|
| boat | boat.dev (KVM VMs) | **Browser sign-in** (OAuth2 code+PKCE, S256) or API key | `GET https://boat.dev/api/v1/sandboxes` (documented; fallback `/api/box/v1/sandboxes`) | **Blocked**: ACAO only `http://localhost:1420` | medium |
| munito | munito.ai (microVMs, CI runners) | API key | `GET https://api.munito.ai/sandboxes/v1/sandboxes` | **Blocked**: `Disallowed CORS origin` allowlist | high (docs) / route returned 404 live |
| briq | briq.cloud (microVMs) | API key | `GET https://api.briq.cloud/v1/briqs` | **OK**: `ACAO: *`, allows `authorization,content-type` | high (sizing fields medium) |
| instabox | instabox.sh (Firecracker VMs; not InstaVM) | API key | `GET https://api.instabox.sh/v1/machines` | **Blocked**: no ACAO | medium |
| luxor | luxor.ai (Agent Cloud, ex-Tenki) | API key (`lx_…`) | `POST https://api.luxor.ai/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes` (Connect RPC JSON) | **Blocked**: preflight 200 but no ACAO | high |
| agents37 | agent37.com (persistent sandboxes) | API key | `GET https://api.agent37.com/v1/instances` | **Blocked**: no CORS headers | high |
| run.cloud | run.cloud (Firecracker sandboxes) | API key | `GET https://api.run.cloud/run-cloud/sandboxes?limit=200` | **Blocked**: no ACAO | medium (no public API reference found; path from the real SDK driver in goums/hpc-sandbox-benchmarks) |
| lizard | lizard.build (microVMs, CI runners) | API key | `GET https://lizard.build/api/sandboxes` | **OK for our origin**: `ACAO: https://goums.github.io` | medium |
| celesto | celesto.ai (cloud computers) | API key | `GET https://api.celesto.ai/v1/computers` | **Blocked**: `Disallowed CORS origin` allowlist | medium |
| superserve | superserve.ai (persistent VMs) | API key (`X-API-Key`) | `GET https://api.superserve.ai/sandboxes?limit=200&offset=N` | **Blocked**: no CORS headers | medium |
| orble | orble.tech (Linux boxes) | API key | `GET https://orble.tech/v1/boxes` | **Blocked**: OPTIONS 405, no CORS headers | medium (response schema undocumented) |
| depot | depot.dev (CI + sandboxes) | API token (+ optional `x-depot-org`) | `POST https://api.depot.dev/depot.sandbox.v1.SandboxService/ListSandboxes` (Connect RPC JSON) | **Blocked**: preflight 405, no CORS headers | high |
| styne | styne.ai (runner microVMs, VMs) | API key | `GET https://api.styne.ai/v1/vms` | **Blocked**: OPTIONS 405, no CORS headers | high (OpenAPI) |
| avrea | avrea.com (VM sandboxes, CI runners) | service token / personal access token (Bearer) | `GET https://api.avrea.com/orgs/{org_id}/vms` (org from `/service-tokens/self` or `/users/me/organizations`; `limit<=100`, `cursor`) | not probed (producer-side only) | high (OpenAPI https://api.avrea.com/openapi.json) |
| groundbox | groundbox.dev (CI runners, agent sandbox VMs) | API key (`gbx_…`, Bearer; scope `sandboxes:read`, a missing scope is `403 missing_scope`) | `GET https://api.groundbox.dev/v1/sandboxes` (`limit<=200`, `cursor` from `next_cursor`, `status` list, `live`, `metadata[key]=value`; newest first, keeps stopped and failed; 300 requests/min per the `x-ratelimit-limit` header; sources: groundbox.dev/docs/sandboxes.md and the OpenAPI) | **Blocked**: preflight 204 without `Access-Control-Allow-Origin` (probed 2026-12-18) | high (OpenAPI https://api.groundbox.dev/openapi.json) |
| archil | archil.com (Firecracker sandboxes on durable disks) | API key (`key-…`, per region) | `GET https://control.<region>.archil.com/api/sandboxes` (regions: aws-us-east-1, aws-eu-west-1, aws-us-west-2, gcp-us-central1; no pagination) | not probed (producer-side only) | high (docs.archil.com OpenAPI) |

**Usable live from a browser today: briq and lizard only.** Boat's API is allowlisted to its own desktop app, so "Sign in with Boat" is implemented (OAuth2 code + PKCE, no backend) but cannot complete from github.io until Boat (a) registers a public client_id with this redirect URI (no dynamic registration advertised) and (b) adds this origin to its CORS allowlist. The other 10 need provider-side CORS or a user-run proxy (an optional, off-by-default proxy URL field exists in the app).

No other provider offers browser redirect sign-in: all use API keys. Browser sign-in checked for all 13 (OAuth metadata, docs); only Boat has it.

## Field mapping per provider

| Provider | vCPU / RAM / disk | State (raw → ours) | Region / created | Current command | Project grouping |
|---|---|---|---|---|---|
| boat | `vcpu`, `memoryGB`, `diskGB`(unverified) | ready,idle,running→running; archiving→stopping; archived,stopped→stopped; error,failed→error; else deploying | `region`/`createdAt` if present | not exposed (exec API exists but no process list) | `labels.project`; labels kept as metadata |
| munito | `vcpus`, `memory_mib`, `disk_gib` | pending→deploying, running, paused→sleeping, stopped, failed→error | `region`, `created_at` | no live process field | `metadata.project`, then `metadata.repo` |
| briq | not established in public docs (size tier only) | running, sleeping/paused→sleeping, starting/creating→deploying, stopping, stopped/ended, failed/error | partial | no | `stack`, then `project`/`repo` labels |
| instabox | not documented for list | running/active, paused/suspended→sleeping, provisioning/creating/starting→deploying, … | region/created if present | no | `metadata.project` / `metadata.repo` |
| luxor | `cpuCores`, `memoryMb`, `diskSizeGb` | CREATING→deploying, RUNNING, PAUSED→sleeping, PAUSING/RESUMING, TERMINATING→stopping, TERMINATED/USER_SHUTDOWN→stopped | no region/created in session info | no | `workspaceId`; `tags`, `metadata` kept |
| agents37 | `resources.cpu`, `.memory`, `.disk` (GB) | running, sleeping, provisioning/starting/waking/updating/restarting→deploying, stopping/deleting, stopped, failed→error | `region`, `created` (epoch s) | no | `template`; `metadata` kept |
| run.cloud | `milliCpu`/1000, `memMb`/1024 | running, stopped/destroyed→stopped, destroying→stopping, failed/interrupted→error, else deploying | `createdAt`; no region | no | `projectId`/`workspaceId` if present (unconfirmed) |
| lizard | sizes mini/small/medium/large = 1/2/4/8 vCPU, 2/4/8/16 GB; `memoryMb` | running, paused→sleeping, creating→deploying, stopped | `region`, `startedAt` | no | project id; metadata kept |
| celesto | `vcpus`, `ram_mb`, `disk_size_mb` | creating/starting/restoring→deploying, running, restorable→sleeping, stopping/deleting, stopped, error | no region | no | template id |
| superserve | not confirmed in list | active→running, starting/resuming/migrating→deploying, pausing→stopping, paused→sleeping, failed→error | `created_at` | no | `metadata.project` / `metadata.repo` |
| orble | presets micro 1/2 GiB, s 2/4, m 4/8, l 8/16 (best effort) | best-effort | undocumented | no | `project` if present; `Orble-Project` header scopes the API |
| depot | `resources.vcpus`, `.memoryMb`, `.diskGb` | created/assigned/starting→deploying, running, finished/cancelled→stopped, failed→error | `createdAt`; no region | no | `organizationId` (no label field) |
| styne | `vcpus`, `memory_mib` | running, paused→sleeping, starting→deploying, ended→stopped, other→error | `region`, `created_at` | no | `metadata.project`, then `metadata.repo` |
| avrea | `cpu_count`, `memory_mb`, `disk_gb` | RUNNING→running; PENDING,STARTING→deploying; PAUSED→sleeping; PAUSING,STOPPING,DELETING→stopping; STOPPED,DELETED→stopped; FAILED→error | `created_at`, `stopped_at`; zone = `repository_full_name` (kind repo) |
| archil | `vcpu_count`, `mem_size_mib` | running→running; pending→deploying; paused→sleeping; pausing,stopping,deleting→stopping; stopped,exited,deleted→stopped; failed→error | `created_at`, `finished_at`; no zone field (unassigned) |
| groundbox | `cpus`, `memory_gb`, `disk_gb` | running→running; queued,starting,resuming→deploying; paused→sleeping; pausing,stopping,shutting_down→stopping; stopped,shut_down→stopped; failed→error | `created_at`, `stopped_at` (else `shut_down_at`); no region; zone = metadata `project`, `repo`, `ci_router_env`, `ci_router_run` (the hyphenated spellings `ci-router-env` / `ci-router-run` that ci-router writes are read too), then `checkout.repo` (kind repo); name = metadata `name` / `ci_router_run`, else the id (the API has no name field) |

**Current command:** none of the 13 list APIs return the running command. The app shows "running: <cmd>" only when an adapter supplies `command` (demo mode does); otherwise the bubble shows plain "running". Per-sandbox exec/process endpoints exist at some providers but would need N extra authenticated calls per poll.

**Grouping fallback:** when no provider project key exists, the app infers a base from a shared name prefix (≥2 units, e.g. `api-gateway-build-1`, `api-gateway-dev-2`); everything else goes to the "Unassigned" camp.

## Docs and key pages

| Provider | API docs | Create a key |
|---|---|---|
| boat | https://docs.boat.dev ; OAuth metadata https://boat.dev/.well-known/oauth-authorization-server | account settings (exact URL unverified) |
| munito | https://docs.munito.ai/api/listSandboxes | https://console.munito.ai/keys |
| briq | https://briq.cloud/docs/api/reference | dashboard → API keys |
| instabox | https://instabox.sh/docs/integrations/sdk-quickstart | https://dashboard.instabox.sh/api-keys |
| luxor | https://luxor.ai/docs/sandbox/sdk | https://luxor.ai/settings/api-keys |
| agents37 | https://www.agent37.com/docs/agents-api/instances/list | dashboard |
| run.cloud | https://run.cloud/docs (API reference not located) | dashboard |
| lizard | https://lizard.build/docs/sandboxes/sdk-reference/ | https://lizard.build/settings/api-keys |
| celesto | https://celesto.ai/docs/cloud/computers | console |
| superserve | https://docs.superserve.ai/api-reference/sandboxes/list-all-sandboxes | dashboard |
| orble | https://orble.tech/docs/typescript | Settings → API keys |
| depot | https://depot.dev/docs/api/sandbox-sdk-reference | https://depot.dev/orgs/_/settings |
| styne | https://docs.styne.ai/api-v1 (OpenAPI https://api.styne.ai/v1/openapi.json) | dashboard |

## Caveats

- Probes are unauthenticated and from one machine on one day; CORS config can change, and some servers vary ACAO on `Origin` (briq `*`; lizard echoes our origin). Re-check before relying on it.
- Munito's documented list route returned 404 to an unauthenticated GET (docs say 401), so the route may differ at runtime.
- Orble, instabox, superserve, run.cloud and briq adapters are written from docs/SDK source with partial response schemas and have never run against a real account (no keys). Treat field mappings as best effort.
- Boat (docs.boat.dev, Dec 2026): the documented REST API is `https://boat.dev/api/v1` (OpenAPI `boat-v1.yaml`); a scoped key (`ci`, `read-only`, `full-sandbox` presets) is checked per action and per route, `GET /sandboxes` needs `sandbox.read`, and scoped keys get `403 api_key_action_forbidden` on unknown routes. The adapter tries `/api/v1/sandboxes` first and falls back to the older `/api/box/v1/sandboxes`.
