import "./style.css";
import { logoSvg } from "./logo";
import { PROVIDERS, BY_ID } from "./providers";
import { renderFaction, renderPanel, renderSummary } from "./panel";
import { FACTION_EVENT, FACTIONS, type Combat, type FactionField } from "./factions";
import { Director } from "./combat";
import { loadSettings, settingsDialog } from "./settings";
import { createSfx } from "./sfx";
import { commandCard } from "./ui/commands";
import { feedsDialog, providerDescription } from "./onboarding";
import { config, embedded } from "./config";
import { purgeLegacySettings } from "./store";
import { configuredFeeds, feedSource, Feeds, hasWarning, isUpcoming, limitFleet } from "./feeds";
import { providerTotals } from "./feed";
import { speakFor, muted, setMuted } from "./voice";
import { createBattlefield } from "./scene/Battlefield";
import type { ProviderId, Unit, UnitState } from "./types";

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
let units: Unit[] = [];
let drawn: Unit[] = [];
let showStopped = false;
let selectedId: string | null = null;
let selectedFaction: ProviderId | null = null;
let health = providerTotals([]);
let subTimer: number | undefined;
const WRECK_HOLD = 90_000;
const settings = loadSettings();
const director = new Director({ enabled: settings.skirmishes });
const sfx = createSfx({ muted: () => muted });
const seen = new Map<string, Unit>();
const shown = new Map<string, Unit>();
const wrecks = new Map<string, number>();

function toast(msg: string) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  $("toasts").appendChild(t); setTimeout(() => t.remove(), 6000);
}

const bf: FactionField = createBattlefield({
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

function select(id: string | null, faction: ProviderId | null = null) {
  selectedId = id;
  selectedFaction = faction;
  bf.select(id);
  renderSelection();
}
window.addEventListener(FACTION_EVENT, e => select(null, (e as CustomEvent<{ key: ProviderId }>).detail.key));

const idle = (u: Unit) => u.state === "sleeping" || (u.state === "running" && !u.command);
const populated = () => FACTIONS.filter(id => drawn.some(u => u.provider === id));
function renderSelection() {
  const unit = drawn.find(u => u.id === selectedId);
  const count = populated().length;
  $("base-count").textContent = `${count} ${count === 1 ? "town" : "towns"}`;
  $<HTMLButtonElement>("btn-focus").disabled = !unit && selectedFaction === null;
  $<HTMLButtonElement>("btn-base").disabled = !drawn.length;
  $<HTMLButtonElement>("btn-idle").disabled = !drawn.some(idle);
  if (unit) renderPanel($("panel"), unit, () => select(null), bf.focus);
  else if (selectedFaction !== null) {
    const faction = selectedFaction;
    renderFaction($("panel"), faction, units.filter(u => u.provider === faction), () => select(null), () => bf.focus(faction));
  } else renderSummary($("panel"), units.filter(u => !hidden.has(u.provider)), health, drawn.length);
}

function applyView() {
  const now = Date.now();
  const current = feeds.units();
  noticeStops(current);
  const all = current.map(u => shown.get(u.id) ?? u);
  for (const [id, until] of wrecks) if (until <= now) wrecks.delete(id);
  const active = all.filter(u => u.state !== "stopped");
  const stopped = all.length - active.length;
  units = showStopped ? all : active;
  health = providerTotals(feeds.snapshots);
  drawn = limitFleet(active.filter(u => !hidden.has(u.provider)), SCENE_CAP);
  const extra = all.filter(u => u.state === "stopped" && !hidden.has(u.provider) && (showStopped || wrecks.has(u.id)));
  if (extra.length) {
    const perProvider = new Map<ProviderId, number>();
    const recency = (u: Unit) => (u.stoppedBucket !== undefined ? `${9 - u.stoppedBucket}` : "") + (u.stoppedAt ?? u.createdAt ?? "");
    const newest = extra.sort((a, b) => recency(b).localeCompare(recency(a)));
    for (const u of newest) {
      if (drawn.length >= SCENE_CAP) break;
      const n = perProvider.get(u.provider) ?? 0;
      if (n >= STOPPED_CAP) continue;
      perProvider.set(u.provider, n + 1);
      drawn.push(u);
    }
  }
  bf.setUnits(drawn);
  director.update(drawn);
  if ((selectedId && !drawn.some(u => u.id === selectedId)) ||
      (selectedFaction !== null && !drawn.some(u => u.provider === selectedFaction))) select(null);
  else renderSelection();
  const button = $<HTMLButtonElement>("btn-stopped");
  button.disabled = !showStopped && stopped === 0;
  button.setAttribute("aria-pressed", String(showStopped));
  const label = `${showStopped ? "Hide" : "Show"} stopped (${stopped})`;
  button.setAttribute("aria-label", label);
  button.querySelector("small")!.textContent = stopped ? `${showStopped ? "" : "+"}${stopped}` : "";
  button.title = `${label} (T) · Up to ${STOPPED_CAP} newest stopped units per provider, ${SCENE_CAP} total slots`;
  renderChips();
  renderMode();
  renderEmpty();
}

/** A unit that was alive in the previous view and is stopped now draws an attack. It stays shown as it was until the shot lands. */
function noticeStops(current: Unit[]) {
  for (const u of current) {
    const before = seen.get(u.id);
    seen.set(u.id, u);
    if (!before || before.state === "stopped" || u.state !== "stopped" || shown.has(u.id) || hidden.has(u.provider)) continue;
    if (document.hidden || !drawn.some(d => d.id === u.id) || !director.queueKill(before)) continue;
    shown.set(u.id, before);
  }
  const ids = new Set(current.map(u => u.id));
  for (const id of seen.keys()) if (!ids.has(id)) { seen.delete(id); shown.delete(id); }
}

function release(id: string) {
  if (!shown.delete(id)) return;
  wrecks.set(id, Date.now() + WRECK_HOLD);
  queueMicrotask(applyView);
}

function play(event: Combat) {
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    director.finish(event.id);
    if (event.kind === "kill") release(event.unitId);
  };
  bf.playCombat(event, {
    onShot: at => sfx.play("laser", at),
    onImpact: at => { if (event.kind === "kill") { sfx.play("boom", at); release(event.unitId); } },
    done,
  });
}

function directorTick() {
  if (document.hidden) return;
  const { start, dropped, expired } = director.tick();
  for (const id of dropped) release(id);
  for (const event of expired) if (event.kind === "kill") release(event.unitId);
  for (const event of start) play(event);
}

function renderChips() {
  const counts = new Map<ProviderId, number>();
  let live = 0, running = 0;
  for (const u of units) {
    counts.set(u.provider, (counts.get(u.provider) ?? 0) + 1);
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
    chip.title = `${info}\nClick to show/hide`;
    chip.setAttribute("aria-label", info);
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
  const active = feeds.active;
  const errors = active.filter(s => s.error && !isUpcoming(s)).map(s => `${s.name}: ${s.error}`);
  const waiting = active.some(s => !s.data && !isUpcoming(s) && !s.error);
  if (units.length || (active.length && !errors.length && !waiting)) return;
  const el = document.createElement("div");
  el.id = "empty";
  const title = document.createElement("h2");
  const copy = document.createElement("p");
  title.textContent = "The sector is quiet…";
  copy.textContent = errors.length ? errors.join(" · ") : !active.length ? "No feeds enabled." : "Waiting for a feed update…";
  const open = document.createElement("button");
  open.textContent = "Feeds"; open.onclick = dialog.open;
  el.append(title, copy, open);
  document.body.append(el);
}

commandCard(() => select(null));
let lastBase: ProviderId | "" = "";
$("btn-focus").onclick = () => { const target = selectedId ?? selectedFaction; if (target) bf.focus(target); };
$("btn-home").onclick = () => { select(null); bf.focus(""); };
$("btn-base").onclick = () => {
  const towns = populated();
  if (!towns.length) return;
  const next = towns[(towns.indexOf(lastBase as ProviderId) + 1) % towns.length];
  lastBase = next;
  select(null, next); bf.focus(next);
};
$("btn-idle").onclick = () => {
  const list = drawn.filter(idle);
  if (!list.length) return;
  const next = list[(list.findIndex(u => u.id === selectedId) + 1) % list.length];
  select(next.id); bf.focus(next.id);
};
for (const id of ["btn-feeds", "mode", "add-prompt"]) $(id).onclick = dialog.open;
const preferences = settingsDialog({
  settings,
  onChange: () => { for (const id of director.setEnabled(settings.skirmishes)) release(id); },
  onSkirmish: () => {
    const event = director.trigger();
    if (!event) return director.running ? "Two fights are already on." : "Needs two neighbouring factions with a running sandbox each.";
    play(event);
    return `${BY_ID[event.attacker as ProviderId].name} against ${BY_ID[(event as { defender: ProviderId }).defender].name}.`;
  },
  onStop: () => feeds.stopDemoUnit() ? "A demo sandbox was stopped." : "Turn the demo on in Feeds first.",
});
$("btn-settings").onclick = preferences.open;
const help = document.getElementById("hotkeys")!;
for (const text of ["Settings", "S"]) { const el = document.createElement(text === "S" ? "dd" : "dt"); el.textContent = text; help.append(el); }
window.addEventListener("keydown", e => {
  if (e.key.toUpperCase() === "S" && !e.altKey && !e.metaKey && !e.ctrlKey && !e.repeat && !document.querySelector("dialog[open]") &&
    !(e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))) preferences.open();
});
window.addEventListener("pointerdown", sfx.unlock);
window.addEventListener("keydown", sfx.unlock);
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
window.setInterval(() => { feeds.poll(); renderMode(); directorTick(); if ([...wrecks.values()].some(until => until <= Date.now())) applyView(); }, 1000);
if (params.get("still") !== "1") window.setInterval(() => feeds.tickDemo(), 3500);
if (import.meta.env.DEV) Object.assign(window, { __rts: { bf, director, get units() { return units; }, select, play, feeds } });
