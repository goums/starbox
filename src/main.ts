import { logoSvg } from "./logo";
import "./style.css";
import * as store from "./store";
import { finishOAuth } from "./oauth";
import { PROVIDERS, BY_ID } from "./providers";
import { DemoFleet } from "./demo";
import { LiveFleet } from "./fleet";
import { renderPanel, renderSummary, renderZone } from "./panel";
import { ZONE_EVENT } from "./zones";
import { commandCard } from "./ui/commands";
import { showOnboarding, showLocalProviders } from "./onboarding";
import { embedded } from "./config";
import { speakFor, muted, setMuted } from "./voice";
import { detectLocal, fetchLocal, type LocalSnapshot } from "./local";
import { ENV_SPECS } from "./envVars";
import { createBattlefield } from "./scene/Battlefield";
import type { ProviderId, Unit } from "./types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const settings = store.load();
const params = new URLSearchParams(location.search);

let units: Unit[] = [];
let rawUnits: Unit[] = [];
let extraStopped = 0;
let showStopped = false;
let stoppedTotal = 0;
let notDrawn = 0;
const STOPPED_CAP = 150;
const SCENE_CAP = 800;
let selectedId: string | null = null;
let hidden = new Set<ProviderId>();
let demo: DemoFleet | undefined;
let demoTimer: number | undefined;
let embeddedError = "";

function toast(msg: string, color = "#e6c36a") {
  const t = document.createElement("div"); t.className = "toast"; t.style.setProperty("--c", color); t.textContent = msg;
  $("toasts").appendChild(t); setTimeout(() => t.remove(), 6000);
}

const bf = createBattlefield({
  container: $("stage"),
  onSelect: (u) => select(u?.id ?? null),
  onUnitClick: (u) => {
    const p = BY_ID[u.provider];
    speakFor(u, ({ text }) => showSubtitle(`${p.unitName}`, text, p.color));
  },
});

let subTimer: number | undefined;
function showSubtitle(who: string, text: string, color: string) {
  const el = $("subtitle"); el.hidden = false; el.style.setProperty("--c", color);
  el.innerHTML = `<small>${who}</small>“${text}”`;
  clearTimeout(subTimer); subTimer = window.setTimeout(() => (el.hidden = true), 2600);
}

let selectedZone: string | null = null;
function select(id: string | null) {
  selectedId = id;
  if (id) selectedZone = null;
  bf.select(id);
  renderSelection();
}

window.addEventListener(ZONE_EVENT, (e) => { selectedZone = (e as CustomEvent<{ key: string }>).detail.key; select(null); });

const visibleUnits = () => units.filter(u => !hidden.has(u.provider));
const idle = (u: Unit) => u.state === "sleeping" || (u.state === "running" && !u.command);
const baseKeys = () => [...new Set(visibleUnits().map(u => u.project?.trim() || "Unassigned"))].sort();
function renderSelection() {
  const visible = visibleUnits();
  const unit = visible.find(u => u.id === selectedId);
  const count = baseKeys().length;
  $("base-count").textContent = `${count} ${count === 1 ? "base" : "bases"}`;
  $<HTMLButtonElement>("btn-focus").disabled = !unit;
  $<HTMLButtonElement>("btn-base").disabled = !visible.length;
  $<HTMLButtonElement>("btn-idle").disabled = !visible.some(idle);
  if (unit) renderPanel($("panel"), unit, () => select(null), bf.focus);
  else if (selectedZone !== null) {
    const key = selectedZone;
    renderZone($("panel"), key, units.filter((u) => (u.project?.trim() || "") === key), () => select(null), (k) => bf.focus(k || "Unassigned"));
  } else renderSummary($("panel"), visible);
}

let live: LiveFleet | undefined;
let local: LocalSnapshot | undefined;
let localTimer: number | undefined;
/** `next` is everything the source returned; `extra` counts stopped units the source knows about but did not send. */
function setUnits(next: Unit[], extra = 0) { rawUnits = next; extraStopped = extra; applyView(); }

function applyView() {
  const isStopped = (u: Unit) => u.state === "stopped";
  const stopped = rawUnits.filter(isStopped);
  const active = rawUnits.filter((u) => !isStopped(u));
  let shown = active;
  stoppedTotal = stopped.length + extraStopped;
  const previousNotDrawn = notDrawn;
  notDrawn = 0;
  if (showStopped) {
    const perProvider = new Map<ProviderId, number>();
    let room = Math.max(0, SCENE_CAP - active.length);
    const newest = [...stopped].sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
    const drawn: Unit[] = [];
    for (const u of newest) {
      const n = perProvider.get(u.provider) ?? 0;
      if (n >= STOPPED_CAP || room <= 0) continue;
      perProvider.set(u.provider, n + 1); room--; drawn.push(u);
    }
    shown = active.concat(drawn);
    notDrawn = stoppedTotal - drawn.length;
    if (notDrawn && !previousNotDrawn) toast(`${drawn.length} stopped sandboxes shown · ${notDrawn} more counted but not drawn.`);
  }
  units = shown;
  bf.setUnits(shown);
  if (selectedId && !shown.some((u) => u.id === selectedId)) select(null);
  else renderSelection();
  renderChips();
}

function snapshotExtra(snap: LocalSnapshot): number {
  const total = snap.providers.reduce((n, p) => n + (p.stopped ?? 0), 0);
  return Math.max(0, total - snap.units.filter((u) => u.state === "stopped").length);
}

function renderChips() {
  const counts = new Map<ProviderId, number>();
  for (const u of units) counts.set(u.provider, (counts.get(u.provider) ?? 0) + 1);
  const isDemo = !!demo;
  const notConfigured = !isDemo && local ? PROVIDERS.filter((p) => (local!.providers.find((x) => x.id === p.id)?.state ?? "not-configured") === "not-configured") : [];
  const visible = isDemo ? PROVIDERS : local ? PROVIDERS.filter((p) => !notConfigured.includes(p)) : PROVIDERS.filter((p) => settings.creds[p.id]);
  const summary = notConfigured.length ? `<div class="chip nc summary" title="Not configured (add the key to .env): ${notConfigured.map((p) => ENV_SPECS[p.id].key).join(", ")}">${notConfigured.length} not configured</div>` : "";
  $("chips").innerHTML = visible.map((p) => {
    let badge = "";
    if (!isDemo && local) {
      const st = local.providers.find((x) => x.id === p.id);
      badge = !st || st.state === "not-configured" ? `<span class="st nc" title="Set ${ENV_SPECS[p.id].key} in .env">not configured</span>`
        : st.state === "ok" ? `<span class="st ok">live</span>` : st.state === "loading" ? `<span class="st load">…</span>`
        : st.state === "auth" ? `<span class="st err" title="${(st.message ?? "").replace(/"/g, "'")}">bad key</span>`
        : st.state === "forbidden" ? `<span class="st err" title="${(st.message ?? "").replace(/"/g, "'")}">no access</span>`
        : `<span class="st err" title="${(st.message ?? "").replace(/"/g, "'")}">error</span>`;
    } else if (!isDemo) {
      const st = live?.status.get(p.id);
      badge = !st ? "" : st.state === "ok" ? `<span class="st ok">live</span>` : st.state === "loading" ? `<span class="st load">…</span>`
        : st.state === "cors" ? `<span class="st cors" title="${p.corsNote.replace(/"/g, "'")}">needs CORS</span>` : st.state === "auth" ? `<span class="st err">bad key</span>` : st.state === "forbidden" ? `<span class="st err" title="${(st.message ?? "").replace(/"/g, "'")}">no access</span>`
        : `<span class="st err" title="${(st.message ?? "").replace(/"/g, "'")}">error</span>`;
    }
    const nc = !isDemo && local && local.providers.find((x) => x.id === p.id)?.state === "not-configured";
    return `<button class="chip ${hidden.has(p.id) ? "off" : ""} ${nc ? "nc" : ""}" data-p="${p.id}" style="--c:${p.color}"
      aria-pressed="${!hidden.has(p.id)}" aria-label="${p.name}: ${counts.get(p.id) ?? 0}" title="${p.name}: click to show/hide">
      ${logoSvg(p.id, 18)}<span class="chip-name">${p.name}</span><span class="n">${counts.get(p.id) ?? 0}</span>${badge}</button>`;
  }).join("") + summary;
  $("chips").querySelectorAll<HTMLElement>(".chip:not(.summary)").forEach((c) => c.addEventListener("click", () => {
    const id = c.dataset.p as ProviderId; hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    bf.setProviderFilter?.(hidden.size ? new Set(PROVIDERS.map((p) => p.id).filter((i) => !hidden.has(i))) : null);
    if (selectedId && !visibleUnits().some(u => u.id === selectedId)) select(null);
    else renderSelection();
    renderChips();
  }));
  renderEmpty(isDemo);
  const shown = visibleUnits();
  const run = shown.filter((u) => u.state === "running").length;
  $("totals").innerHTML = `<b>${shown.filter(u => u.state !== "stopped").length}</b> live <b>${run}</b> running`;
  const sb = $("btn-stopped") as HTMLButtonElement;
  const unknown = !!local && !isDemo && local.providers.some((p) => p.configured && !p.stoppedKnown && p.state === "ok");
  sb.disabled = !showStopped && stoppedTotal === 0 && !unknown;
  sb.setAttribute("aria-pressed", String(showStopped));
  const stoppedLabel = `${showStopped ? "Hide" : "Show"} stopped (${stoppedTotal}${unknown ? "+" : ""}${notDrawn ? `, ${notDrawn} not drawn` : ""})`;
  sb.setAttribute("aria-label", stoppedLabel);
  sb.querySelector("small")!.textContent = stoppedTotal || unknown ? `${showStopped ? "" : "+"}${stoppedTotal}${unknown ? "+" : ""}` : "";
  sb.title = `${stoppedLabel} (T) · Up to ${STOPPED_CAP} newest stopped units per provider, ${SCENE_CAP} total slots`;
  const m = $("mode"); m.textContent = isDemo ? "DEMO" : local && !embedded ? "LOCAL" : "LIVE"; m.className = "mode " + (isDemo ? "demo" : local ? "local" : "");
}

function startDemo() {
  live?.stop(); clearInterval(demoTimer); clearInterval(localTimer);
  settings.demo = true;
  const seed = Number(params.get("seed") ?? 37);
  demo = new DemoFleet(seed);
  setUnits(demo.snapshot());
  if (params.get("still") !== "1") demoTimer = window.setInterval(() => setUnits(demo!.tick()), 3500);
}
function startLive() {
  clearInterval(demoTimer); clearInterval(localTimer); demo = undefined; settings.demo = false;
  setUnits([]);
  live = live ?? new LiveFleet(() => settings, () => { setUnits(live!.all()); });
  live.start();
  const failing = [...live.status.values()].length;
  void failing;
}

async function startLocal(first?: LocalSnapshot) {
  clearInterval(demoTimer); clearInterval(localTimer); demo = undefined; live?.stop();
  const apply = (snap: LocalSnapshot) => { local = snap; setUnits(snap.units, snapshotExtra(snap)); };
  const fail = (e: Error) => { embeddedError = e.message; renderEmpty(false); };
  try { apply(first && !showStopped ? first : await fetchLocal(false, showStopped)); embeddedError = ""; }
  catch (e) { if (embedded) fail(e as Error); else toast(`Local server: ${(e as Error).message}`, "#ff6a5c"); }
  localTimer = window.setInterval(() => void fetchLocal(false, showStopped).then((s) => { embeddedError = ""; apply(s); }).catch((e) => { if (embedded) fail(e); }), 5000);
}

function openProviders(canClose = true) {
  if (embedded) return;
  if (local) return showLocalProviders($("modal-root"), local, { onDemo: () => startDemo(), onLive: () => void startLocal() });
  showOnboarding($("modal-root"), settings, {
    onDemo: () => startDemo(),
    onStart: () => startLive(),
    onClose: () => { if (!settings.demo && !live) startDemo(); },
    toast,
  }, canClose);
}

commandCard(() => select(null));
let lastBase = "";
$("btn-focus").onclick = () => { if (selectedId) bf.focus(selectedId); };
$("btn-home").onclick = () => bf.focus("");
$("btn-base").onclick = () => {
  const bases = baseKeys();
  if (!bases.length) return;
  lastBase = bases[(bases.indexOf(lastBase) + 1) % bases.length];
  select(null); bf.focus(lastBase);
};
$("btn-idle").onclick = () => {
  const list = visibleUnits().filter(idle);
  if (!list.length) return;
  const next = list[(list.findIndex(u => u.id === selectedId) + 1) % list.length];
  select(next.id); bf.focus(next.id);
};
$("btn-keys").addEventListener("click", () => openProviders(true));
$("btn-refresh").addEventListener("click", () => {
  if (demo) setUnits(demo.tick());
  else if (local) void fetchLocal(true, showStopped).then((snap) => { local = snap; setUnits(snap.units, snapshotExtra(snap)); }).catch((e) => toast(String(e.message), "#ff6a5c"));
  else void live?.refresh();
});
$("btn-stopped").addEventListener("click", () => {
  showStopped = !showStopped;
  if (local && !demo) void fetchLocal(false, showStopped).then((snap) => { local = snap; setUnits(snap.units, snapshotExtra(snap)); }).catch(() => applyView());
  else applyView();
});
function renderMute() {
  const button = $("btn-mute");
  button.setAttribute("aria-pressed", String(muted));
  button.title = `${muted ? "Unmute" : "Mute"} voices (M)`;
}
$("btn-mute").addEventListener("click", () => { setMuted(!muted); renderMute(); });
renderMute();

(async () => {
  try {
    const got = await finishOAuth();
    if (got) {
      settings.creds[got.provider] = { token: got.token, via: "oauth" };
      settings.oauthClients = { ...settings.oauthClients, [got.provider]: got.clientId };
      store.save(settings);
      toast(`Signed in to ${BY_ID[got.provider].name}.`, BY_ID[got.provider].color);
    }
  } catch (e) { toast(`Sign-in failed: ${(e as Error).message}`, "#ff6a5c"); }

  if (embedded) document.body.classList.add("embedded");
  const localSnap = params.get("demo") === "1" ? null : await detectLocal();
  if (embedded && params.get("demo") !== "1") { await startLocal(localSnap ?? undefined); }
  else if (localSnap) { await startLocal(localSnap); if (!localSnap.providers.some((p) => p.configured)) openProviders(true); }
  else if (params.get("demo") === "1") startDemo();
  else if (!store.hasOnboarded()) { openProviders(false); startDemoBackdrop(); }
  else if (settings.demo) startDemo();
  else if (Object.keys(settings.creds).length) startLive();
  else { openProviders(false); startDemoBackdrop(); }
  (window as any).__rts = { bf, get units() { return units; }, select, settings, get local() { return local; } };
})();

/** A live-looking demo behind the onboarding modal; doesn't flip the saved mode until the user chooses. */
function startDemoBackdrop() {
  demo = new DemoFleet(Number(params.get("seed") ?? 37));
  setUnits(demo.snapshot());
  settings.demo = false;
  $("mode").textContent = "DEMO"; $("mode").className = "mode demo";
}

function renderEmpty(isDemo: boolean) {
  let el = document.getElementById("empty");
  if (embedded && !isDemo && !local && !units.length) {
    if (!el) { el = document.createElement("div"); el.id = "empty"; document.body.appendChild(el); }
    el.innerHTML = `<h2>${embeddedError ? "Fleet unavailable" : "Loading fleet…"}</h2><p>${embeddedError ? "The fleet API did not answer: " + embeddedError.replace(/[<>&]/g, "") : "Waiting for the host app's fleet API."}</p>`;
    return;
  }
  if (isDemo || units.length || (!live && !local)) { el?.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "empty"; document.body.appendChild(el); }
  if (local) {
    const configured = local.providers.filter((p) => p.configured);
    const rows = configured.map((p) => `<li><i style="background:${BY_ID[p.id].color}"></i><b>${BY_ID[p.id].name}</b> ${p.state === "ok" ? "connected, no sandboxes running" : p.state === "loading" ? "checking…" : p.state === "auth" ? "key rejected: check " + ENV_SPECS[p.id].key : (p.message ?? "error")}</li>`).join("");
    if (!el) { el = document.createElement("div"); el.id = "empty"; document.body.appendChild(el); }
    el.innerHTML = `<h2>${configured.length ? "The sector is quiet…" : "No keys found"}</h2><p>${configured.length ? "No running sandboxes at the configured providers." : "Add keys to <code>.env</code> next to where you started Starbox (see <code>.env.example</code>), then restart."}</p><ul>${rows}</ul><div class="actions"><button id="e-keys" class="primary">🔑 Providers</button><button id="e-demo">▶ Demo mode</button></div>`;
    el.querySelector("#e-keys")!.addEventListener("click", () => openProviders(true));
    el.querySelector("#e-demo")!.addEventListener("click", startDemo);
    return;
  }
  if (!live) return;
  const rows = [...live.status.entries()].map(([id, st]) => {
    const p = BY_ID[id];
    const txt = st.state === "ok" ? "connected, no sandboxes running" : st.state === "loading" ? "checking…" : st.state === "auth" ? "key rejected (401/403): check the key"
      : st.state === "cors" ? "blocked by the browser (needs CORS): " + p.corsNote : (st.message ?? "error");
    return `<li><i style="background:${p.color}"></i><b>${p.name}</b> ${txt}</li>`;
  }).join("");
  el.innerHTML = `<h2>The sector is quiet…</h2><p>No units to show yet.</p><ul>${rows}</ul><div class="actions"><button id="e-keys" class="primary">🔑 Providers</button><button id="e-demo">▶ Demo mode</button></div>`;
  el.querySelector("#e-keys")!.addEventListener("click", () => openProviders(true));
  el.querySelector("#e-demo")!.addEventListener("click", startDemo);
  bf.focus("");
}
