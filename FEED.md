# Sandbox activity feed, `sandbox-activity-feed/v1`

A **producer** holds the provider API keys, polls the providers' *list* endpoints and publishes ONE anonymous snapshot document. **Frontends** (Starbox, Sandbox Mafia, anything else) read feeds only: no key ever reaches a browser, and the feed contains nothing that identifies a sandbox, a machine or an account. The feed is public by design, so it is served without authentication and with `Access-Control-Allow-Origin: *`.

```
providers' list APIs  ->  producer (keys, in memory)  ->  GET /feed.json  ->  frontends (Pages, browsers)
```

## 1. Document

`GET /feed.json` returns `application/json`, columnar to stay small (it is also served brotli/gzip-compressed):

```jsonc
{
  "format": "sandbox-activity-feed/v1",
  "generatedAt": "2026-12-16T10:00:12Z",     // UTC, whole seconds
  "intervalSeconds": 30,                      // poll interval; clients should not poll faster
  "recentMinutes": 30,                        // stopped units older than this are not included
  "providers": [                              // every known provider, in this fixed order
    { "id": "munito", "status": "ok", "live": 3012, "recent": 41, "at": 29174400 }
  ],
  "zones": ["production", "ci run", "zone-3fa2c1", "unassigned"],   // dictionary, see section 3
  "units": {                                  // parallel arrays, all of length n
    "n": 3053,
    "id": ["Qk3x0e-aB9Lm"],                   // opaque id, 12 chars base64url
    "p":  [0],                                // index into providers[]
    "s":  [0],                                // state, index into STATES
    "c":  [4],                                // vCPU (integer, 0 = unknown)
    "m":  [8],                                // memory in GB (0.1 steps, 0 = unknown)
    "z":  [0],                                // index into zones[]
    "k":  [2],                                // zone source kind, index into KINDS
    "a":  [29174350],                         // started, minutes since the Unix epoch (0 = unknown)
    "e":  [0]                                 // stopped, minutes since the Unix epoch (0 = not stopped)
  }
}
```

Fixed enums (part of the format, never sent in the document):

| Name | Values (index = position) |
|---|---|
| `STATES` | `running`, `deploying`, `sleeping`, `stopping`, `stopped`, `error` |
| `KINDS` | `none`, `project`, `repo`, `env`, `run`, `stack`, `template`, `fleet`, `workspace`, `org`, `prefix`, `other` |
| provider `status` | `ok`, `auth`, `error`, `disabled` |
| provider ids | `boat munito briq instabox luxor agents37 runcloud lizard celesto superserve orble depot styne avrea archil groundbox` (new providers are only ever appended, so existing indexes never change; a consumer must accept a `providers[]` with fewer or more entries than it knows and match by `id`) |

* `providers[].live` counts units not stopped, `recent` counts stopped units inside the window, `at` is the last successful poll in minutes since the epoch (0 = never). `disabled` means the producer has no key for that provider; `auth` the provider rejected every key; `error` anything else (network, HTTP, parse). With several keys for one provider the worst status wins; units of keys that still work are kept.
* `k` says which kind of provider field produced the zone (the label of a zone is a different thing, see section 3). It lets a frontend explain zones ("Munito · env") without knowing field names or values.
* Timestamps are rounded to the minute and `generatedAt` to the second. Units that stopped more than `recentMinutes` ago are not included; nothing historical is ever kept, so memory and document size stay bounded.

## 2. What is never in the feed

Names, hostnames, IPs, regions, commands, metadata/label/tag values, raw provider error messages, account/organisation/project/workspace ids, real provider ids, key material of any kind, or anything derived from a key. A producer must only emit the fields above; the reference implementation validates every snapshot against a strict schema before publishing and keeps serving the previous one if validation fails.

**Opaque unit ids.** `id = base64url(HMAC-SHA256(salt, provider + "|" + realId))[0:12]`, where `salt` is 32 random bytes generated at process start and never written anywhere. Ids are stable while the process runs and change on restart, so they cannot be correlated with provider ids or across restarts.

## 3. Zones

A zone is the grouping label of a unit (a "base" in Starbox). Producers expose zone labels **only** through an explicit mapping; the raw project/env/run/template value never leaves the producer:

* `FEED_ZONE_MAP` maps raw values to published labels. Compact form `production=production,staging=staging,run_*=ci run,prod=production`; or JSON `{"run_*":"ci run"}`. Patterns are an exact value, `prefix*`, `*suffix` or `*`; first match wins; labels are 1 to 32 characters of `A-Z a-z 0-9 space . _ : -`.
* A raw value with no match is published as `zone-<hash6>` (6 hex chars of HMAC-SHA256(salt, value)): stable within a process, not reversible, not guessable.
* Units with no zone value at all are published as `unassigned`.
* **Splitting one set of provider accounts over several feeds** (for example staging and production deployments that share the same accounts): `FEED_ZONE_INCLUDE` and `FEED_ZONE_EXCLUDE` take the same patterns (comma separated or a JSON array), matched against the RAW zone value before any mapping. A unit is published when it matches `FEED_ZONE_INCLUDE` (if set) and does not match `FEED_ZONE_EXCLUDE`; the literal `unassigned` selects units with no zone value (a provider zone that happens to be called `unassigned` is a normal value). The filter runs before `FEED_MAX_UNITS` and before the `providers[].live/recent` counts, so each feed reports only its own units. Example for ci-router: production deployment `FEED_ZONE_INCLUDE='production,prod'`; staging deployment `FEED_ZONE_EXCLUDE='production,prod'` (everything else, including `unassigned`). The two documents then partition the units: no sandbox appears in both. Provider `status` is still the status of the shared key.
* **Zone from the unit name** (`FEED_ZONE_FROM_NAME`): some providers give a unit no zone value at all (Avrea and Archil expose no label or metadata). `FEED_ZONE_FROM_NAME='ci-router-prd-*=production,ci-router-stg-*=staging'` (comma separated `pattern=rawZone`, or JSON; patterns exact, `prefix*`, `*suffix`, `*`; first match wins) gives such units a RAW zone from their name, only when the provider gave none, before `FEED_ZONE_INCLUDE/EXCLUDE` and `FEED_ZONE_MAP` run. The name itself is used only inside the producer and is never published.

## 4. HTTP

Only `GET`/`HEAD` (and `OPTIONS` for CORS preflight) on two paths; everything else is `404`. No request parameter, header or body is ever passed to the poller or to a provider call (a query string is ignored).

| Path | Response |
|---|---|
| `/feed.json` | the last good snapshot. `Content-Encoding: br` or `gzip` chosen from `Accept-Encoding`, `Vary: Accept-Encoding`, strong `ETag` per representation, `If-None-Match` honoured with `304`, `Cache-Control: public, max-age=<interval>, stale-while-revalidate=<4 x interval>`, `Access-Control-Allow-Origin: *`. `503` + `Retry-After` until the first snapshot exists. |
| `/healthz` | `200 {"ok":true,"ageSeconds":N}` while the newest snapshot is younger than max(120 s, 4 x interval), otherwise `503`. Never exposes provider information. |

The producer always serves the last good snapshot while refreshing in the background; a provider error (or a listing that exceeds those bounds) changes that provider's `status` and keeps its last good units for up to 30 minutes, it never blanks the feed. Request size, header size, connection count and socket timeouts (15 s idle/response, so a client that stops reading is dropped) are limited. A key must be at least 8 characters, and the same key string may not be configured for two providers. Before publishing, the document is also refused if it contains any configured key in raw, base64, base64url, URL-encoded or hex form.

## 5. Read-only by construction

All provider calls go through one fetch wrapper holding a hard-coded allowlist of `(method, host, path)` for the *list* endpoints, bound to the provider whose key is being sent: anything else (another host, path, method, redirect, header, an oversize body or a key used against the wrong provider) throws before the network. Redirects are never followed and response bodies are size-capped. The package has no write code path.

| Provider | Method | Host | Path |
|---|---|---|---|
| boat | GET | `boat.dev` | `/api/v1/sandboxes` (documented REST API; scoped keys need the `sandbox.read` action), then `/api/box/v1/sandboxes` as a fallback when the first answers 401/403/404 |
| munito | GET | `api.munito.ai` | `/sandboxes/v1/sandboxes` |
| briq | GET | `api.briq.cloud` | `/v1/briqs` |
| instabox | GET | `api.instabox.sh` | `/v1/machines` |
| luxor | POST | `api.luxor.ai` | `/tenki.sandbox.v1.SandboxService/ListWorkspaceSandboxes` |
| agents37 | GET | `api.agent37.com` | `/v1/instances` |
| runcloud | GET | `api.run.cloud` | `/run-cloud/sandboxes` |
| lizard | GET | `lizard.build` | `/api/sandboxes` |
| celesto | GET | `api.celesto.ai` | `/v1/computers` |
| superserve | GET | `api.superserve.ai` | `/sandboxes` |
| orble | GET | `orble.tech` | `/v1/boxes` |
| depot | POST | `api.depot.dev` | `/depot.sandbox.v1.SandboxService/ListSandboxes` |
| styne | GET | `api.styne.ai` | `/v1/vms` |
| avrea | GET | `api.avrea.com` | `/orgs/{org_id}/vms` (org id: `AVREA_ORG_ID`, else found through `/service-tokens/self` then `/users/me/organizations`, both GET and allowlisted) |
| groundbox | GET | `api.groundbox.dev` | `/v1/sandboxes` (key scope `sandboxes:read` is enough; query `limit`, `cursor`, `status`) |
| archil | GET | `control.green.us-east-1.aws.prod.archil.com`, `control.green.eu-west-1.aws.prod.archil.com`, `control.green.us-west-2.aws.prod.archil.com`, `control.blue.us-central1.gcp.prod.archil.com` | `/api/sandboxes` (a key only works in the region it was created in: set `ARCHIL_REGION`, or each region is tried in turn on auth failures) |

(`POST` is used by the two Connect-RPC providers for a *list* call; the body is a small JSON paging request.) Egress rules for the producer: HTTPS (443) to the hosts above only.

## 6. Running a producer

```bash
# keys from the environment (never logged, never in the feed)
BRIQ_API_KEY=... MUNITO_API_KEY=... npx github:goums/starbox feed          # http://127.0.0.1:8787/feed.json
```

| Setting | Default | |
|---|---|---|
| `FEED_PORT` / `--port` | `8787` | |
| `FEED_HOST` / `--host` | `127.0.0.1` (the Docker image sets `0.0.0.0`) | |
| `FEED_INTERVAL_SECONDS` | `30` (min 10) | poll interval |
| `FEED_RECENT_MINUTES` | `30` | how long stopped units stay in the feed |
| `FEED_ZONE_MAP` | empty | see section 3 |
| `FEED_ZONE_INCLUDE` / `FEED_ZONE_EXCLUDE` | empty | raw-zone filters, see section 3 |
| `FEED_ZONE_FROM_NAME` | empty | raw zone from the unit name when the provider gives none, see section 3 |
| `FEED_MAX_UNITS` | `20000` | hard cap (stopped units are dropped first) |

**Keys.** One variable per provider (`BOAT_API_KEY` (+ optional `BOAT_ORG`, sent as `X-Boat-Org`), `MUNITO_API_KEY`, `BRIQ_API_KEY`, `INSTABOX_API_KEY`, `LUXOR_API_KEY` + `LUXOR_WORKSPACE_ID`, `AGENTS37_API_KEY`, `RUNCLOUD_API_KEY`, `LIZARD_API_KEY` (+ `LIZARD_PROJECT_ID`), `CELESTO_API_KEY`, `SUPERSERVE_API_KEY`, `ORBLE_API_KEY` (+ `ORBLE_PROJECT`), `DEPOT_API_KEY` or `DEPOT_TOKEN` (+ `DEPOT_ORG_ID`), `STYNE_API_KEY`, `AVREA_API_KEY` (+ optional `AVREA_ORG_ID`), `ARCHIL_API_KEY` (+ optional `ARCHIL_REGION`: `aws-us-east-1`, `aws-eu-west-1`, `aws-us-west-2` or `gcp-us-central1`), `GROUNDBOX_API_KEY` (a `gbx_…` key with only the `sandboxes:read` scope; the key must belong to the team that runs the sandboxes; no region or org variable)). **Several key sets for one provider** (for example a prod and a staging account): add the same variable with a `__LABEL` suffix, `MUNITO_API_KEY` + `MUNITO_API_KEY__PROD`, with its extras suffixed the same way (`LUXOR_WORKSPACE_ID__PROD`); labels are `A-Z a-z 0-9`, up to 16 characters, and are never published. Alternatively one JSON variable `FEED_KEYS='{"munito":["k1",{"key":"k2"}],"lizard":[{"key":"k3","projectId":"p"}]}'`. Sandboxes returned by several key sets are de-duplicated by the provider's real id before anonymisation.

**Library:** `import { createFeedProducer } from "starbox/feed"; const p = createFeedProducer({ munito: ["k1", "k2"] }, { intervalSeconds: 30 }); await p.start(); http.createServer(p.nodeHandler).listen(8787)` (`p.fetchHandler` is the Fetch-API form).

**Docker:** `docker build -t starbox-feed .` then `docker run -p 8787:8787 -e MUNITO_API_KEY -e FEED_ZONE_MAP starbox-feed`. The image is distroless (no shell), runs as non-root, needs no writable filesystem and no capabilities.

### Deploying (ECS, Kubernetes, any container host)

* **Image:** `docker build -t starbox-feed .` from the repository root (pin the commit). `gcr.io/distroless/nodejs24-debian13:nonroot` base, no shell, runs as `nonroot` (uid 65532), writes nothing to disk (`readonlyRootFilesystem: true` works), needs no capabilities (`drop: ALL`) and no `/tmp`. Command: `node dist-server/cli.mjs feed`. About 200 MB image; one core and 512 MB of memory are plenty (a 3,000-unit feed is about 40 KB compressed). Memory is bounded by construction: at most 16 MiB per provider response, 96 MiB of response bytes in flight across all providers, 48 MiB and 100 requests per listing (a repeated cursor aborts the listing), and at most 50,000 raw units retained per key set (the format maximum; `FEED_MAX_UNITS` then caps each published feed AFTER any zone filter).
* **Port:** `8787` (`FEED_PORT`), bound to `0.0.0.0` in the image. Expose only `GET /feed.json` and `GET /healthz` on the load balancer (the producer answers 404 to everything else, and does not trust any client input, but the LB rule is the second lock). Health check: `GET /healthz` (200 only while the newest snapshot is younger than max(120 s, 4 x interval)).
* **Egress:** HTTPS 443 to exactly these 19 hostnames (only the Archil region you use is ever called, so list one of the four `control.*.archil.com` hosts if `ARCHIL_REGION` is set) (also printed by `starbox feed --hosts`, and exported as `ALLOWED_HOSTS`): `boat.dev`, `api.munito.ai`, `api.briq.cloud`, `api.instabox.sh`, `api.luxor.ai`, `api.agent37.com`, `api.run.cloud`, `lizard.build`, `api.celesto.ai`, `api.superserve.ai`, `orble.tech`, `api.depot.dev`, `api.styne.ai`, `api.avrea.com`, `control.green.us-east-1.aws.prod.archil.com`, `control.green.eu-west-1.aws.prod.archil.com`, `control.green.us-west-2.aws.prod.archil.com`, `control.blue.us-central1.gcp.prod.archil.com`, `api.groundbox.dev`. Trim it to the providers you configure. The producer needs no ingress except the load balancer and no other egress.
* **Secrets:** pass keys as environment variables from your secret store (ECS task `secrets`, valueFrom SSM/Secrets Manager). Two key sets for one provider, for example prod and staging Munito accounts: `MUNITO_API_KEY` (staging) and `MUNITO_API_KEY__PROD` (prod); a provider's extras follow the same suffix (`LUXOR_WORKSPACE_ID__PROD`). Only the labels `A-Z a-z 0-9` up to 16 characters are accepted, and they are never published. A comma separated list in the unsuffixed variable (`MUNITO_API_KEY=k1,k2`) also works, and so does one JSON variable `FEED_KEYS`.
* **Zones:** `FEED_ZONE_MAP='production=production,staging=staging,stg=staging,run_*=ci run,prod=production,default=default,ci-router-stg-*=ci stage'` (comma separated `raw=label` pairs, or a JSON object; first match wins; patterns are exact, `prefix*`, `*suffix`, `*`). A raw value that matches nothing is published as `zone-<hash6>`; the raw value never leaves the process.
* **Logs:** one line per poll (`feed: poll 12 ok units=3012 sets=3 failures=none ms=420`): counts, provider id plus key-set index, error class and HTTP status, nothing else. Every configured key is also scrubbed from each line before it is written.
* **Restarts:** unit ids and `zone-<hash6>` labels are re-salted at each start, so a restart looks like a fresh set of ids to frontends; the first snapshot is served as soon as the first poll finishes (`503` and `Retry-After` before that).

## 7. Consuming a feed

Fetch `/feed.json` no faster than `intervalSeconds` (honour `ETag`/`304`; the browser cache does this automatically with default `fetch`), reject a document whose `format` is not `sandbox-activity-feed/v1`, check that all arrays have length `n`, and treat every value as untrusted text (labels are rendered with `textContent`). Diff units by `id`; a unit that disappears from the feed is gone.
