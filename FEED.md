# Sandbox activity feed, `sandbox-activity-feed/v2`

A **producer** holds the provider API keys, polls the providers' *list* endpoints and publishes ONE anonymous snapshot document. **Frontends** (Starbox, Sandbox Mafia, anything else) read feeds only: no key ever reaches a browser, and the feed contains nothing that identifies a sandbox, a machine, a customer or a job. The feed is public by design, so it is served without authentication and with `Access-Control-Allow-Origin: *`.

```
providers' list APIs  ->  producer (keys, in memory)  ->  GET /feed.json  ->  frontends (Pages, browsers)
```

**v2 (2026-12-18) is a privacy hardening of v1.** v1 published zone labels, the kind of provider field they came from, and start/stop times to the minute. A public observer could match those minutes, sizes and counts against public CI run timings and so tell which customer or repository was running. v2 publishes only what a fleet picture needs: provider, state, size, a throw-away id and coarse timing. Zones, source kinds and exact times no longer exist in the format. v1 documents are still *read* by the Starbox frontend (zones dropped, minutes folded into buckets) so a producer can be upgraded after the frontends; producers must not emit v1 any more.

## 1. Document

`GET /feed.json` returns `application/json`, columnar to stay small (it is also served brotli/gzip-compressed):

```jsonc
{
  "format": "sandbox-activity-feed/v2",
  "generatedAt": "2026-12-18T16:00:07Z",     // UTC, whole seconds, jittered 0 to 30 s into the past
  "intervalSeconds": 30,                      // poll interval; clients should not poll faster
  "recentMinutes": 30,                        // stopped units older than this are not included (at most 30)
  "providers": [                              // every known provider, in this fixed order
    { "id": "munito", "status": "ok", "live": 3012, "recent": 41, "at": 5826120 }
  ],
  "units": {                                  // parallel arrays, all of length n, listed in opaque-id order
    "n": 3053,
    "id": ["Qk3x0e-aB9Lm"],                   // opaque id, 12 chars base64url, re-salted at least every 24 h
    "p":  [0],                                // index into providers[]
    "s":  [0],                                // state, index into STATES
    "c":  [4],                                // vCPU (integer, 0 = unknown)
    "m":  [8],                                // memory class in GB (whole GB, 0.5 under 1 GB, 0 = unknown)
    "a":  [1],                                // age bucket, index into AGE_BUCKETS
    "e":  [0]                                 // stopped bucket: 0 = not stopped, else index into STOPPED_BUCKETS
  }
}
```

### What is published

| Field | Content | Precision / protection |
|---|---|---|
| `p` | provider (index into `providers[]`) | the provider only; no account, org, region or key-set number |
| `s` | state: running, deploying, sleeping, stopping, stopped, error | every appearance, change and disappearance is shown up to `FEED_MAX_DELAY_SECONDS` (default 300) late (see below) |
| `c`, `m` | vCPU (integer) and memory class in GB (whole GB, half GB under 1 GB) | the only per-unit measurements in the feed; memory is rounded so an unusual custom size is less likely to fingerprint a runner or image |
| `id` | opaque unit id | `base64url(HMAC-SHA256(salt, provider + "\|" + realId))[0:12]`; the 32-byte salt is random at process start and **replaced at least every 24 hours** (and on every restart), so an id is never followed for more than a day (a continuous fleet can still be re-linked by its shape, see section 2) |
| `a` | age since the unit started, as a bucket | about under 5 min, 5 to 30 min, 30 min to 2 h, over 2 h. Each of a unit's three edges is drawn independently at random between 50% and 150% of its nominal value (per unit, per salt period), so two crossings cannot be combined to solve for the start (a first design allowed exactly that). The buckets add little beyond the delayed appearance itself |
| `e` | time since the unit stopped, as a bucket | about under 5 min, 5 to 15 min, 15 to 30 min (edges drawn independently per unit: 2.5 to 7.5, 8 to 22 and 20 to 30 minutes); units stopped for longer are not published |
| `providers[].status/live/recent/at` | health enum and counts of the published units; `at` is the last good poll rounded down to 15 minutes | counts are of the delayed document, not of the real fleet |
| `generatedAt` | snapshot time | jittered: now minus a random 0 to 30 s, to the second |
| `units` order | ascending opaque id | random with respect to creation, listing and stop order |

Fixed enums (part of the format, never sent in the document):

| Name | Values (index = position) |
|---|---|
| `STATES` | `running`, `deploying`, `sleeping`, `stopping`, `stopped`, `error` |
| `AGE_BUCKETS` | `under 5 min`, `5 to 30 min`, `30 min to 2 h`, `over 2 h` |
| `STOPPED_BUCKETS` | `not stopped`, `under 5 min`, `5 to 15 min`, `15 to 30 min` |
| provider `status` | `ok`, `auth`, `error`, `disabled` |
| provider ids | `boat munito briq instabox luxor agents37 runcloud lizard celesto superserve orble depot styne avrea archil groundbox` (new providers are only ever appended, so existing indexes never change; a consumer must accept a `providers[]` with fewer or more entries than it knows and match by `id`) |

* `providers[].live` counts published units not stopped, `recent` counts published stopped units, `at` is the last successful poll in 15-minute steps of minutes since the epoch (0 = never). `disabled` means the producer has no key for that provider; `auth` the provider rejected every key; `error` anything else (network, HTTP, parse). With several keys for one provider the worst status wins; units of keys that still work are kept.
* A provider that does not report a start time has its age counted from the moment the producer first saw the unit.
* The document is a strict schema: `validateDocument` rejects any field, enum value or range outside it before every publish, and the producer keeps serving the previous snapshot if validation fails.

## 2. What is never in the feed, and why

Names, hostnames, IPs, regions, commands, metadata/label/tag values, **zones, projects, repositories, environments, job or run names, source-field kinds**, raw provider error messages, account/organisation/project/workspace ids, real provider ids, absolute timestamps, key material of any kind, or anything derived from a key. The only strings in a unit are enum names and the opaque id (a test fails if any other string appears in a document).

**Why.** A CI router runs its customers' jobs on the providers. Anything that is specific to a job (its repository, its workflow, an environment label, the exact second it started or ended) can be matched with what is public about that customer's CI (GitHub Actions run times, runner sizes) and so identifies the customer. The feed therefore does not tell *who* or *what* is running, only how big the fleet is, how it is split by provider, size and state, and roughly how old each machine is.

**Residual risk, stated plainly** (from an adversarial review of this design, Kimi k3.1-pro, 2026-12-18, "deanonymize a ci-router customer from this feed"):
* *Load is visible.* Counts per provider, size and state follow the real load, delayed by up to the delay window. An observer can estimate how busy a provider is and when load starts and stops.
* *Timing is only as private as the delay window.* Measured by the adversarial review (Kimi k3.1-pro, round 2, 100,000 simulated jobs per setting, observer using the first appearance, every bucket crossing, the stop and the removal of one stable id): with a 60 s window the start is recovered to a mean error of about 14 s (p95 28 s), the stop to about 14 s and the duration to about 19 s (p95 44 s), at 10 or 30 s polling. The independently randomised bucket edges stop the *two-crossing* attack (which recovered start and stop to about 3 s against the first design) but cannot add privacy beyond what the delayed appearance and disappearance give. So job start, end and duration are blurred to roughly a minute, not hidden. `FEED_MAX_DELAY_SECONDS` scales this directly (extrapolated linearly from the 60 s measurement, not separately measured): the **default of 300 s** gives a mean error of roughly 70 s on start/stop (p95 about 140 s), 600 s about 140 s. The cost is that the picture lags the real fleet by up to that long. **The default is 300 so that forgetting a setting never weakens privacy; lower it only for a private feed.**
* *Bursts are visible as bursts.* A CI matrix of 12 identical sandboxes shows up as 12 units of the same size appearing within one delay window. Independent delays spread them over the delay window but do not hide the size of the burst, and averaging the 12 appearance times estimates the common start to within about a fifth of the window (about ten seconds at 60 s, so tens of seconds at the default). If that matters, widen the window further with `FEED_MAX_DELAY_SECONDS` (up to 600): a wider window blurs both the start and the burst.
* *Ids are stable up to 24 hours*, so one unit's life, and so its duration (a job fingerprint), is visible to the precision above within one rotation period. **Ids are not unlinkable across a rotation**: a continuous fleet with distinctive sizes and ages can be re-linked by its shape, so the rotation limits tracking to a day at a time, it does not make units anonymous. Shorten `FEED_SALT_ROTATE_HOURS` to limit it further.
* *Units that existed when the producer started* are shown immediately (there is no history to protect), so a restart is visible as a step.
* *Provider health* (`auth` / `error` flips) mirrors outages of that provider; it carries no customer information.
The feed is therefore safe against reading *who* or *what* is running (no names, repos, jobs, environments, zones), and against pinning a job's start or end to the second. It is not a differential-privacy guarantee: it does not stop an observer from learning how much capacity is in use.

**Timing protections.**
1. *Delay.* The producer shows a unit 0 to `FEED_MAX_DELAY_SECONDS` (default 300) seconds after the provider reported it, shows a state change that late and removes a unit that late; the delay is pseudo-random per unit and per change, so a burst of sandboxes (a CI matrix) is spread out instead of appearing together. The first snapshot after a start is not delayed.
2. *Buckets with independently randomised edges* instead of timestamps (see the table). A first design used one skew for all of a unit's edges; the review recovered start and stop times to about 3 s by combining two crossings, which is why each edge is now drawn separately.
3. *Jittered `generatedAt`* and 15-minute `providers[].at`, so snapshot times do not line up with real events.
4. *Salt rotation* at least every 24 hours redraws ids, delays and bucket edges.
5. *Document order* is ascending opaque id, so the order of units says nothing about creation, listing or stop order.
6. *Operational endpoints* say nothing exact: `/healthz` is `{"ok":true|false}` with no age.

**What the consumer must do.** Treat ids as session-local: after a rotation every id is new and the whole fleet looks like it was replaced (Starbox simply redraws it; it does not show kill effects for ids that vanish). Never try to derive times from `generatedAt` beyond staleness checks.

## 3. Splitting one set of provider accounts over several feeds

Zones are **internal to the producer** and are never published. They exist only to decide which units one deployment publishes (staging and production deployments that share provider accounts):

* `FEED_ZONE_INCLUDE` and `FEED_ZONE_EXCLUDE` take patterns (comma separated or a JSON array; an exact value, `prefix*`, `*suffix` or `*`), matched against the RAW zone value (project/env/run/repo/template/name-prefix, whichever the adapter found). A unit is published when it matches `FEED_ZONE_INCLUDE` (if set) and does not match `FEED_ZONE_EXCLUDE`; the literal `unassigned` selects units with no zone value (a provider zone that happens to be called `unassigned` is a normal value). The filter runs before `FEED_MAX_UNITS` and before the `providers[].live/recent` counts, so each feed reports only its own units. Example for ci-router: production deployment `FEED_ZONE_INCLUDE='production,prod'`; staging deployment `FEED_ZONE_EXCLUDE='production,prod'` (everything else, including `unassigned`). The two documents then partition the units, and neither says which side it is.
* **Zone from the unit name** (`FEED_ZONE_FROM_NAME`): some providers give a unit no zone value at all (Avrea and Archil expose no label or metadata). `FEED_ZONE_FROM_NAME='ci-router-prd-*=production,ci-router-stg-*=staging'` (comma separated `pattern=rawZone`, or JSON; first match wins) gives such units a RAW zone from their name, only when the provider gave none, before `FEED_ZONE_INCLUDE/EXCLUDE` run. The name is used only inside the producer.
* `FEED_ZONE_MAP` (v1: publish zone labels) **no longer exists**. If it is still set the producer logs `FEED_ZONE_MAP is ignored` once and publishes nothing from it.

## 4. HTTP

Only `GET`/`HEAD` (and `OPTIONS` for CORS preflight) on two paths; everything else is `404`. No request parameter, header or body is ever passed to the poller or to a provider call (a query string is ignored).

| Path | Response |
|---|---|
| `/feed.json` | the last good snapshot. `Content-Encoding: br` or `gzip` chosen from `Accept-Encoding`, `Vary: Accept-Encoding`, strong `ETag` per representation, `If-None-Match` honoured with `304`, `Cache-Control: public, max-age=<interval>, stale-while-revalidate=<4 x interval>`, `Access-Control-Allow-Origin: *`. `503` + `Retry-After` until the first snapshot exists. |
| `/healthz` | `200 {"ok":true}` while the newest snapshot is younger than max(120 s, 4 x interval), otherwise `503`. Never exposes provider information. |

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
| `FEED_RECENT_MINUTES` | `30` (max 30) | how long stopped units stay in the feed (the stopped bucket ends at 30 minutes) |
| `FEED_ZONE_INCLUDE` / `FEED_ZONE_EXCLUDE` | empty | internal raw-zone filters, never published, see section 3 |
| `FEED_ZONE_FROM_NAME` | empty | raw zone from the unit name when the provider gives none (internal), see section 3 |
| `FEED_SALT_ROTATE_HOURS` | `24` (max 24) | how often the id salt is replaced; also on every restart |
| `FEED_MAX_DELAY_SECONDS` | `300` (max 600, 0 = off) | longest delay before an appearance, state change or disappearance is shown |
| `FEED_MAX_UNITS` | `20000` | hard cap (stopped units are dropped first) |

**Keys.** One variable per provider (`BOAT_API_KEY` (+ optional `BOAT_ORG`, sent as `X-Boat-Org`), `MUNITO_API_KEY`, `BRIQ_API_KEY`, `INSTABOX_API_KEY`, `LUXOR_API_KEY` + `LUXOR_WORKSPACE_ID`, `AGENTS37_API_KEY`, `RUNCLOUD_API_KEY`, `LIZARD_API_KEY` (+ `LIZARD_PROJECT_ID`), `CELESTO_API_KEY`, `SUPERSERVE_API_KEY`, `ORBLE_API_KEY` (+ `ORBLE_PROJECT`), `DEPOT_API_KEY` or `DEPOT_TOKEN` (+ `DEPOT_ORG_ID`), `STYNE_API_KEY`, `AVREA_API_KEY` (+ optional `AVREA_ORG_ID`), `ARCHIL_API_KEY` (+ optional `ARCHIL_REGION`: `aws-us-east-1`, `aws-eu-west-1`, `aws-us-west-2` or `gcp-us-central1`), `GROUNDBOX_API_KEY` (a `gbx_…` key with only the `sandboxes:read` scope; the key must belong to the team that runs the sandboxes; no region or org variable)). **Several key sets for one provider** (for example a prod and a staging account): add the same variable with a `__LABEL` suffix, `MUNITO_API_KEY` + `MUNITO_API_KEY__PROD`, with its extras suffixed the same way (`LUXOR_WORKSPACE_ID__PROD`); labels are `A-Z a-z 0-9`, up to 16 characters, and are never published. Alternatively one JSON variable `FEED_KEYS='{"munito":["k1",{"key":"k2"}],"lizard":[{"key":"k3","projectId":"p"}]}'`. Sandboxes returned by several key sets are de-duplicated by the provider's real id before anonymisation.

**Library:** `import { createFeedProducer } from "starbox/feed"; const p = createFeedProducer({ munito: ["k1", "k2"] }, { intervalSeconds: 30 }); await p.start(); http.createServer(p.nodeHandler).listen(8787)` (`p.fetchHandler` is the Fetch-API form).

**Docker:** `docker build -t starbox-feed .` then `docker run -p 8787:8787 -e MUNITO_API_KEY starbox-feed`. The image is distroless (no shell), runs as non-root, needs no writable filesystem and no capabilities.

### Deploying (ECS, Kubernetes, any container host)

* **Image:** `docker build -t starbox-feed .` from the repository root (pin the commit). `gcr.io/distroless/nodejs24-debian13:nonroot` base, no shell, runs as `nonroot` (uid 65532), writes nothing to disk (`readonlyRootFilesystem: true` works), needs no capabilities (`drop: ALL`) and no `/tmp`. Command: `node dist-server/cli.mjs feed`. About 200 MB image; one core and 512 MB of memory are plenty (a 3,000-unit feed is about 40 KB compressed). Memory is bounded by construction: at most 16 MiB per provider response, 96 MiB of response bytes in flight across all providers, 48 MiB and 100 requests per listing (a repeated cursor aborts the listing), and at most 50,000 raw units retained per key set (the format maximum; `FEED_MAX_UNITS` then caps each published feed AFTER any zone filter).
* **Port:** `8787` (`FEED_PORT`), bound to `0.0.0.0` in the image. Expose only `GET /feed.json` and `GET /healthz` on the load balancer (the producer answers 404 to everything else, and does not trust any client input, but the LB rule is the second lock). Health check: `GET /healthz` (200 only while the newest snapshot is younger than max(120 s, 4 x interval)).
* **Egress:** HTTPS 443 to exactly these 19 hostnames (only the Archil region you use is ever called, so list one of the four `control.*.archil.com` hosts if `ARCHIL_REGION` is set) (also printed by `starbox feed --hosts`, and exported as `ALLOWED_HOSTS`): `boat.dev`, `api.munito.ai`, `api.briq.cloud`, `api.instabox.sh`, `api.luxor.ai`, `api.agent37.com`, `api.run.cloud`, `lizard.build`, `api.celesto.ai`, `api.superserve.ai`, `orble.tech`, `api.depot.dev`, `api.styne.ai`, `api.avrea.com`, `control.green.us-east-1.aws.prod.archil.com`, `control.green.eu-west-1.aws.prod.archil.com`, `control.green.us-west-2.aws.prod.archil.com`, `control.blue.us-central1.gcp.prod.archil.com`, `api.groundbox.dev`. Trim it to the providers you configure. The producer needs no ingress except the load balancer and no other egress.
* **Secrets:** pass keys as environment variables from your secret store (ECS task `secrets`, valueFrom SSM/Secrets Manager). Two key sets for one provider, for example prod and staging Munito accounts: `MUNITO_API_KEY` (staging) and `MUNITO_API_KEY__PROD` (prod); a provider's extras follow the same suffix (`LUXOR_WORKSPACE_ID__PROD`). Only the labels `A-Z a-z 0-9` up to 16 characters are accepted, and they are never published. A comma separated list in the unsuffixed variable (`MUNITO_API_KEY=k1,k2`) also works, and so does one JSON variable `FEED_KEYS`.
* **Zones:** none are published. Use `FEED_ZONE_INCLUDE='production,prod'` (production) and `FEED_ZONE_EXCLUDE='production,prod'` (staging) only to split shared provider accounts between two deployments; they are internal filters (section 3). `FEED_ZONE_MAP` is ignored.
* **Logs:** one line per poll (`feed: poll 12 ok units=3012 sets=3 failures=none ms=420`): counts, provider id plus key-set index, error class and HTTP status, nothing else. Every configured key is also scrubbed from each line before it is written.
* **Restarts:** unit ids, delays and bucket skews are re-salted at each start (and at least every 24 hours while running), so a restart looks like a fresh set of ids to frontends; the first snapshot is served as soon as the first poll finishes (`503` and `Retry-After` before that).

## 7. Consuming a feed

Fetch `/feed.json` no faster than `intervalSeconds` (honour `ETag`/`304`; the browser cache does this automatically with default `fetch`), reject a document whose `format` is not `sandbox-activity-feed/v2` (Starbox also still reads v1, dropping its zones and turning its minutes into buckets), check that all arrays have length `n`, and treat every value as untrusted text (labels are rendered with `textContent`). Diff units by `id`; a unit that disappears from the feed is gone.
