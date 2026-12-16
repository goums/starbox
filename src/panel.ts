import { logoSvg } from "./logo";
import { BY_ID, PROVIDERS } from "./providers";
import type { ProviderId, Unit, UnitState } from "./types";
import type { ProviderStatus } from "./feed";
import { providerDescription } from "./onboarding";
import { portrait } from "./ui/portrait";
import { sourceLabel, zoneSources, type SectorUnit } from "./zones";

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function uptime(iso?: string, until?: string): string {
  if (!iso) return "—";
  const ms = (until ? Date.parse(until) : Date.now()) - Date.parse(iso);
  if (!isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}

const states: UnitState[] = ["running", "deploying", "sleeping", "error", "stopping", "stopped"];

export function renderSummary(el: HTMLElement, units: Unit[], health: Map<ProviderId, ProviderStatus>, drawn: number, sector: string | null) {
  el.className = "bay summary";
  const counts = states.map(state => ({ state, n: units.filter(u => u.state === state).length }));
  const providers = PROVIDERS.map(p => ({ p, n: units.filter(u => u.provider === p.id).length })).filter(({ n }) => n);
  el.innerHTML = `<div class="rollup">
    <h2><i></i>Fleet status <span>${sector ? `${esc(sector)} · ` : ""}${units.length} units${drawn < units.length ? ` · ${drawn} drawn` : ""}</span></h2>
    <div class="meter">${counts.map(({ state, n }) => `<i class="${state}" style="flex:${n}"></i>`).join("")}</div>
    <div class="states">${counts.map(({ state, n }) => `<div class="${state}"><i></i>${state}<b>${n}</b></div>`).join("")}</div>
  </div>
  <div class="manifest">
    <h2><i></i>Providers <span>${providers.length} in view</span></h2>
    <div>${providers.map(({ p, n }) => {
      const status = health.get(p.id);
      return `<div title="${esc(status ? providerDescription(status) : p.name)}">${logoSvg(p.id, 17)}<span>${p.name}</span>
        ${status ? `<i class="health ${status.status}"></i>` : ""}<b>${n}</b></div>`;
    }).join("")}</div>
  </div>`;
}

function details(u: Unit, facts: [string, string][]) {
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<form method="dialog"><button aria-label="Close details">×</button></form>
    <h2>${esc(u.name)}</h2><dl><dt>State</dt><dd>${esc(u.state)}</dd>${facts
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  document.body.append(dialog); dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}

export function renderPanel(el: HTMLElement, u: SectorUnit, onClose: () => void, onFocus: (id: string) => void) {
  const p = BY_ID[u.provider];
  const size = [u.vcpu && `${u.vcpu} vCPU`, u.memGb && `${u.memGb} GB RAM`].filter(Boolean).join(" · ");
  const facts: [string, string][] = [["Provider", p.name], ["Zone", u.project?.trim() || "Unassigned"]];
  if (u.sector) facts.push(["Sector", u.sector]);
  const source = sourceLabel(u.projectSource);
  if (source) facts.push(["Zone source", source]);
  if (size) facts.push(["Size", size]);
  const duration = uptime(u.createdAt, u.stoppedAt), since = uptime(u.stoppedAt);
  if (duration !== "—" && (u.state !== "stopped" || u.stoppedAt)) facts.push(["Uptime", duration]);
  if (since !== "—") facts.push(["Stopped", `${since} ago`]);
  el.className = "bay selected";
  el.style.setProperty("--c", p.color);
  el.innerHTML = `<div class="portrait"><img src="${portrait(u.provider)}" alt="${esc(p.unitName)}">
      <span>${logoSvg(p.id, 15)} ${esc(p.unitName)}</span></div>
    <div class="unit">
      <div class="unit-head"><h3 title="${esc(u.name)}">${esc(u.name)}</h3>
        <span class="badge ${esc(u.state)}">${esc(u.state)}</span>
        <button id="pn-close" aria-label="Deselect" title="Deselect (Esc)">×</button></div>
      <dl>${facts.map(([label, value]) => `<div class="${label === "Zone" || label === "Sector" || label === "Size" ? "wide" : ""}"><dt>${label}</dt><dd title="${esc(value)}">${esc(value)}</dd></div>`).join("")}</dl>
      <div class="unit-actions"><button id="pn-focus">Focus <kbd>F</kbd></button>
        <button id="pn-details">Details</button></div>
    </div>`;
  el.querySelector("#pn-close")!.addEventListener("click", onClose);
  el.querySelector("#pn-focus")!.addEventListener("click", () => onFocus(u.id));
  el.querySelector("#pn-details")!.addEventListener("click", () => details(u, facts));
}

/** Bottom-console details for a clicked zone: the full key and which provider field produced it. */
export function renderZone(el: HTMLElement, key: string, members: SectorUnit[], onClose: () => void, onFocus: () => void) {
  const sources = zoneSources(members);
  const live = members.filter((u) => u.state !== "stopped").length;
  el.className = "bay summary zone";
  el.style.removeProperty("--c");
  el.innerHTML = `<div class="rollup">
    <h2><i></i>Zone <span>${members.length} units · ${live} live</span></h2>
    <div class="zone-name" title="${esc(key || "Unassigned")}">${esc(key || "Unassigned")}</div>
    <p class="zone-note">${members[0]?.sector ? `${esc(members[0].sector)} · ` : ""}${key && sources.some(s => s.label)
      ? "These sandboxes share a feed label. Each source shows which field supplied the label."
      : "These sandboxes have no zone assigned by the producer."}</p>
    <div class="unit-actions"><button id="zn-focus">Focus <kbd>F</kbd></button><button id="zn-close" aria-label="Close zone" title="Close (Esc)">×</button></div>
  </div>
  <div class="manifest">
    <h2><i></i>Zone source <span>${sources.length} ${sources.length === 1 ? "source" : "sources"}</span></h2>
    <div class="zone-src">${sources.map(s => `<div>${logoSvg(s.provider, 17)}<span>${esc(BY_ID[s.provider].name)}<small>${esc(s.label || "none")}</small></span><b>${s.n}</b></div>`).join("") || "<div><span>none</span></div>"}</div>
  </div>`;
  el.querySelector("#zn-close")!.addEventListener("click", onClose);
  el.querySelector("#zn-focus")!.addEventListener("click", onFocus);
}
