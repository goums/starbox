import "./style.css";
import { logoSvg } from "./logo";
import { PROVIDERS, BY_ID } from "./providers";
import { renderPanel, renderSummary, renderZone } from "./panel";
import { baseKey, sectorKey, type SectorUnit, SECTOR_EVENT, ZONE_EVENT } from "./zones";
import { commandCard } from "./ui/commands";
import { feedsDialog, providerDescription, statusText } from "./onboarding";
import { config, embedded } from "./config";
import { purgeLegacySettings } from "./store";
import { configuredFeeds, feedSource, Feeds, hasWarning, isUpcoming, limitFleet, type Subscription } from "./feeds";
import { providerTotals } from "./feed";
import { speakFor, muted, setMuted } from "./voice";
import { createBattlefield } from "./scene/Battlefield";
import { sectorColor } from "./scene/layout";
import type { ProviderId, Unit } from "./types";

purgeLegacySettings();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const feeds = new Feeds({
  embedded, apiUrl: config.apiUrl, seeds: configuredFeeds(import.meta.env.VITE_STARBOX_FEEDS ?? "", config.feeds),
  seed: Number(params.get("seed") ?? 37), demoOnly: !embedded && params.get("demo") === "1",
  onChange: () => { applyView(); dialog.update(); },
});
const dialog = feedsDialog(feeds, embedded);
const STOPPED_CAP = 150;
const SCENE_CAP = 800;
const hidden = new Set<ProviderId>();
let units: SectorUnit[] = [];
let drawn: SectorUnit[] = [];
let sectors: { name: string; source?: Subscription }[] = [];
let selectedSector: string | null = null;
let showStopped = false;
let selectedId: string | null = null;
let selectedZone: string | null = null;
let health = providerTotals([]);
let subTimer: number | undefined;

function toast(msg: string) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  $("toasts").appendChild(t); setTimeout(() => t.remove(), 6000);
}

const bf = createBattlefield({
  container: $("stage"),
  onSelect: u => select(u?.id ?? null),
  onUnitClick: u => {
    const p = BY_ID[u.provider];
    speakFor(u, ({ text }) => {
      const el = $("subtitle"), name = document.createElement("small");
      name.textContent = p.unitName;
      el.hidden = false; el.style.setProperty("--c", p.color);
      el.replaceChildren(name, `“${text}”`);
      clearTimeout(subTimer); subTimer = window.setTimeout(() => (el.hidden = true), 2600);
    });
  },
});

function select(id: string | null, zone: string | null = null) {
  if (selectedSector && (id || zone !== null)) {
    const unit = drawn.find(u => id ? u.id === id : baseKey(u) === zone);
    if (unit?.sector && unit.sector !== selectedSector) {
      selectedSector = unit.sector;
      renderSectors();
    }
  }
  selectedId = id;
  selectedZone = zone;
  bf.select(id);
  renderSelection();
}
window.addEventListener(ZONE_EVENT, e => select(null, (e as CustomEvent<{ key: string }>).detail.key));
window.addEventListener(SECTOR_EVENT, e => focusSector((e as CustomEvent<{ name: string }>).detail.name));

const idle = (u: Unit) => u.state === "sleeping" || (u.state === "running" && !u.command);
const inSector = (u: SectorUnit) => !selectedSector || u.sector === selectedSector;
const baseKeys = () => [...new Set(drawn.filter(inSector).map(u => baseKey(u) || "Unassigned"))].sort();
function renderSelection() {
  const unit = drawn.find(u => u.id === selectedId);
  const count = baseKeys().length;
  $("base-count").textContent = `${count} ${count === 1 ? "base" : "bases"}`;
  $<HTMLButtonElement>("btn-focus").disabled = !unit && selectedZone === null;
  $<HTMLButtonElement>("btn-base").disabled = !drawn.length;
  $<HTMLButtonElement>("btn-idle").disabled = !drawn.some(u => inSector(u) && idle(u));
  if (unit) renderPanel($("panel"), unit, () => select(null), bf.focus);
  else if (selectedZone !== null) {
    const key = selectedZone;
    const members = units.filter(u => !hidden.has(u.provider) && baseKey(u) === key);
    renderZone($("panel"), members[0].project?.trim() || "", members, () => select(null), () => bf.focus(key || "Unassigned"));
  } else {
    const data = sectors.find(s => s.name === selectedSector)?.source?.data;
    const statuses = selectedSector ? providerTotals(data ? [data] : []) : health;
    renderSummary($("panel"), units.filter(u => inSector(u) && !hidden.has(u.provider)), statuses, drawn.filter(inSector).length, selectedSector);
  }
}

function focusSector(name: string | null) {
  selectedSector = name;
  select(null);
  renderSectors();
  bf.focus(name ? sectorKey(name) : "");
}

function renderSectors() {
  const nav = $("sectors");
  nav.hidden = sectors.length < 2;
  nav.replaceChildren();
  if (nav.hidden) return;
  const visible = units.filter(u => !hidden.has(u.provider));
  function chip(name: string | null, source?: Subscription) {
    const button = document.createElement("button");
    const total = name ? visible.filter(u => u.sector === name).length : visible.length;
    const offline = source && isUpcoming(source);
    const count = document.createElement("b");
    count.textContent = source && !source.data ? statusText(source) : String(total);
    button.append(name ?? "All sectors", count);
    button.className = offline ? "offline" : "";
    button.disabled = !!name && !drawn.some(u => u.sector === name);
    if (name && !button.disabled) button.style.setProperty("--flag", sectorColor(name));
    button.setAttribute("aria-pressed", String(selectedSector === name));
    button.title = name ? `${name} · ${source ? statusText(source) : "Demo"} · ${total} units` : "Show the entire fleet";
    button.onclick = () => focusSector(name);
    nav.append(button);
  }
  chip(null);
  for (const s of sectors) chip(s.name, s.source);
}

function applyView() {
  const all = feeds.units();
  const active = all.filter(u => u.state !== "stopped");
  const stopped = all.length - active.length;
  units = showStopped ? all : active;
  health = providerTotals(feeds.snapshots);
  sectors = feeds.active.map(source => ({ name: source.name, source }));
  if (feeds.demoEnabled) sectors.push({ name: "Demo" });
  drawn = limitFleet(active.filter(u => !hidden.has(u.provider)), SCENE_CAP);
  if (showStopped) {
    const perProvider = new Map<ProviderId, number>();
    const newest = all.filter(u => u.state === "stopped" && !hidden.has(u.provider))
      .sort((a, b) => (b.stoppedAt ?? b.createdAt ?? "").localeCompare(a.stoppedAt ?? a.createdAt ?? ""));
    for (const u of newest) {
      if (drawn.length >= SCENE_CAP) break;
      const n = perProvider.get(u.provider) ?? 0;
      if (n >= STOPPED_CAP) continue;
      perProvider.set(u.provider, n + 1);
      drawn.push(u);
    }
  }
  bf.setUnits(drawn);
  if (selectedSector && !drawn.some(u => u.sector === selectedSector)) {
    selectedSector = null;
    bf.focus("");
  }
  if ((selectedId && !drawn.some(u => u.id === selectedId)) ||
      (selectedZone !== null && !drawn.some(u => baseKey(u) === selectedZone))) select(null);
  else renderSelection();
  const button = $<HTMLButtonElement>("btn-stopped");
  button.disabled = !showStopped && stopped === 0;
  button.setAttribute("aria-pressed", String(showStopped));
  const label = `${showStopped ? "Hide" : "Show"} stopped (${stopped})`;
  button.setAttribute("aria-label", label);
  button.querySelector("small")!.textContent = stopped ? `${showStopped ? "" : "+"}${stopped}` : "";
  button.title = `${label} (T) · Up to ${STOPPED_CAP} newest stopped units per provider, ${SCENE_CAP} total slots`;
  renderChips();
  renderSectors();
  renderMode();
  renderEmpty();
}

function renderChips() {
  const counts = new Map<ProviderId, number>();
  const breakdown = new Map(sectors.map(s => [s.name, new Map<ProviderId, number>()]));
  let live = 0, running = 0;
  for (const u of units) {
    counts.set(u.provider, (counts.get(u.provider) ?? 0) + 1);
    const group = u.sector && breakdown.get(u.sector);
    if (group) group.set(u.provider, (group.get(u.provider) ?? 0) + 1);
    if (hidden.has(u.provider)) continue;
    if (u.state !== "stopped") live++;
    if (u.state === "running") running++;
  }
  $("chips").replaceChildren();
  for (const p of PROVIDERS) {
    const status = health.get(p.id);
    if (!status && !feeds.demoEnabled) continue;
    const chip = document.createElement("button");
    chip.className = `chip${hidden.has(p.id) ? " off" : ""}`;
    chip.dataset.p = p.id;
    chip.style.setProperty("--c", p.color);
    chip.setAttribute("aria-pressed", String(!hidden.has(p.id)));
    const count = counts.get(p.id) ?? 0;
    const info = status ? providerDescription(status) : `${p.name}: ${count}`;
    const detail = sectors.length < 2 ? "" : sectors.map(({ name, source }) => {
      const n = breakdown.get(name)?.get(p.id) ?? 0;
      const state = source?.data?.providers.find(item => item.id === p.id)?.status;
      return `\n${name}: ${n}${source ? ` · ${state ?? (source.data ? "not listed" : statusText(source))}` : ""}`;
    }).join("");
    chip.title = `${info}${detail}\nClick to show/hide`;
    chip.setAttribute("aria-label", info + detail);
    chip.innerHTML = `${logoSvg(p.id, 18)}<span class="chip-name">${p.name}</span><span class="n">${count}</span>`;
    if (status) {
      const dot = document.createElement("i");
      dot.className = `health ${status.status}`;
      chip.append(dot);
    }
    chip.onclick = () => {
      hidden.has(p.id) ? hidden.delete(p.id) : hidden.add(p.id);
      applyView();
    };
    $("chips").append(chip);
  }
  $("totals").innerHTML = `<b>${live}</b> live <b>${running}</b> running`;
}

function renderMode() {
  const active = feeds.active, n = active.length;
  const problem = active.find(hasWarning);
  const m = $("mode");
  m.textContent = feeds.demoEnabled ? n ? "FEED + DEMO" : "DEMO" : `FEED (${n})`;
  m.className = "mode" + (problem ? " warning" : feeds.demoEnabled && !n ? " demo" : "");
  m.title = problem ? `${problem.name}: ${problem.error ?? "Stale"} · Feeds (K)` : "Feeds (K)";
  $("add-prompt").hidden = embedded || !!feeds.sources.length || !feeds.demoEnabled || params.get("demo") === "1";
}

function renderEmpty() {
  document.getElementById("empty")?.remove();
  if (units.length) return;
  const el = document.createElement("div");
  el.id = "empty";
  const title = document.createElement("h2");
  const copy = document.createElement("p");
  const active = feeds.active;
  const errors = active.filter(s => s.error && !isUpcoming(s)).map(s => `${s.name}: ${s.error}`);
  title.textContent = "The sector is quiet…";
  copy.textContent = errors.length ? errors.join(" · ") : !active.length ? "No feeds enabled." :
    active.every(isUpcoming) ? "Offline · coming soon" :
    active.some(s => !s.data && !isUpcoming(s)) ? "Waiting for a feed update…" :
    [...health.values()].some(p => p.status === "auth" || p.status === "error") ? "Some providers could not be reached. Check Feeds for details." :
    "No active sandboxes in the latest snapshot.";
  const open = document.createElement("button");
  open.textContent = "Feeds"; open.onclick = dialog.open;
  el.append(title, copy, open);
  document.body.append(el);
}

commandCard(() => select(null));
let lastBase = "";
$("btn-focus").onclick = () => bf.focus(selectedId ?? (selectedZone || "Unassigned"));
$("btn-home").onclick = () => selectedSector ? focusSector(null) : bf.focus("");
window.addEventListener("keydown", e => {
  if (e.key === "Home" && selectedSector && !document.querySelector("dialog[open]")) focusSector(null);
});
$("btn-base").onclick = () => {
  const bases = baseKeys();
  if (!bases.length) return;
  lastBase = bases[(bases.indexOf(lastBase) + 1) % bases.length];
  select(null); bf.focus(lastBase);
};
$("btn-idle").onclick = () => {
  const list = drawn.filter(u => inSector(u) && idle(u));
  if (!list.length) return;
  const next = list[(list.findIndex(u => u.id === selectedId) + 1) % list.length];
  select(next.id); bf.focus(next.id);
};
for (const id of ["btn-feeds", "mode", "add-prompt"]) $(id).onclick = dialog.open;
$("btn-refresh").onclick = () => {
  feeds.tickDemo();
  feeds.poll();
  if (feeds.active.length && !feeds.active.some(s => s.pending)) {
    const delay = Math.min(...feeds.active.map(s => s.due)) - Date.now();
    toast(`Next feed update in ${Math.max(1, Math.ceil(delay / 1000))}s.`);
  }
};
$("btn-stopped").onclick = () => { showStopped = !showStopped; applyView(); };
function renderMute() {
  const button = $("btn-mute");
  button.setAttribute("aria-pressed", String(muted));
  button.title = `${muted ? "Unmute" : "Mute"} voices (M)`;
}
$("btn-mute").onclick = () => { setMuted(!muted); renderMute(); };
renderMute();

if (!embedded && params.has("feed")) {
  const source = feedSource(params.get("feed"));
  const url = new URL(location.href);
  url.searchParams.delete("feed");
  history.replaceState(null, "", url);
  if (!source) toast("Invalid feed URL. Use HTTP or HTTPS.");
  else if (confirm(`Add this feed to Starbox? Your browser will periodically contact:\n\n${source.url}`)) feeds.add(source);
}
applyView();
feeds.poll();
window.setInterval(() => { feeds.poll(); renderMode(); }, 1000);
if (params.get("still") !== "1") window.setInterval(() => feeds.tickDemo(), 3500);
if (import.meta.env.DEV) Object.assign(window, { __rts: { bf, get units() { return units; }, select } });
