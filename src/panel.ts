import { logoSvg } from "./logo";
import { BY_ID, PROVIDERS } from "./providers";
import type { Unit, UnitState } from "./types";
import { portrait } from "./ui/portrait";
import { sourceLabel, zoneSources } from "./zones";

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function uptime(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.now() - Date.parse(iso);
  if (!isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}

const states: UnitState[] = ["running", "deploying", "sleeping", "error", "stopping", "stopped"];

export function renderSummary(el: HTMLElement, units: Unit[]) {
  el.className = "bay summary";
  const counts = states.map(state => ({ state, n: units.filter(u => u.state === state).length }));
  const providers = PROVIDERS.map(p => ({ p, n: units.filter(u => u.provider === p.id).length })).filter(({ n }) => n);
  el.innerHTML = `<div class="rollup">
    <h2><i></i>Fleet status <span>${units.length} units</span></h2>
    <div class="meter">${counts.map(({ state, n }) => `<i class="${state}" style="flex:${n}"></i>`).join("")}</div>
    <div class="states">${counts.map(({ state, n }) => `<div class="${state}"><i></i>${state}<b>${n}</b></div>`).join("")}</div>
  </div>
  <div class="manifest">
    <h2><i></i>Providers <span>${providers.length} in view</span></h2>
    <div>${providers.map(({ p, n }) => `<div title="${p.name}">${logoSvg(p.id, 17)}<span>${p.name}</span><b>${n}</b></div>`).join("")}</div>
  </div>`;
}

function details(u: Unit, size: string) {
  const dialog = document.createElement("dialog");
  const facts = {
    Provider: BY_ID[u.provider].name, ID: u.providerId, State: u.rawState || u.state, Size: size,
    Uptime: uptime(u.createdAt), Region: u.region ?? "—", Command: u.command ?? "Not exposed by provider",
    Project: u.project || "Unassigned", Source: u.projectSource ?? "—",
  };
  const list = (entries: Record<string, string>) => `<dl>${Object.entries(entries)
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  dialog.innerHTML = `<form method="dialog"><button aria-label="Close details">×</button></form>
    <h2>${esc(u.name)}</h2>${list(facts)}${u.metadata && Object.keys(u.metadata).length ? `<h2>Metadata</h2>${list(u.metadata)}` : ""}`;
  document.body.append(dialog); dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
}

export function renderPanel(el: HTMLElement, u: Unit, onClose: () => void, onFocus: (id: string) => void) {
  const p = BY_ID[u.provider];
  const size = u.vcpu || u.memGb ? `${u.vcpu ?? "?"} vCPU · ${u.memGb ?? "?"} GB RAM` : "Unknown";
  const fact = (label: string, value: string) => `<div><dt>${label}</dt><dd title="${esc(value)}">${esc(value)}</dd></div>`;
  el.className = "bay selected";
  el.style.setProperty("--c", p.color);
  el.innerHTML = `<div class="portrait"><img src="${portrait(u.provider)}" alt="${esc(p.unitName)}">
      <span>${logoSvg(p.id, 15)} ${esc(p.unitName)}</span></div>
    <div class="unit">
      <div class="unit-head"><h3 title="${esc(u.name)}">${esc(u.name)}</h3>
        <span class="badge ${u.state}">${u.state}</span>
        <button id="pn-close" aria-label="Deselect" title="Deselect (Esc)">×</button></div>
      <dl>${fact("Provider", p.name)}${fact("Project", u.project?.trim() || "Unassigned")}
        ${fact("Uptime", uptime(u.createdAt))}${fact("Region", u.region ?? "—")}${fact("Size", size)}</dl>
      <div class="unit-actions"><button id="pn-focus">Focus <kbd>F</kbd></button>
        <button id="pn-details">Details</button>
        <code title="${esc(u.command ?? u.providerId)}">${esc(u.command ? "$ " + u.command : u.providerId)}</code></div>
    </div>`;
  el.querySelector("#pn-close")!.addEventListener("click", onClose);
  el.querySelector("#pn-focus")!.addEventListener("click", () => onFocus(u.id));
  el.querySelector("#pn-details")!.addEventListener("click", () => details(u, size + (u.diskGb ? ` · ${u.diskGb} GB disk` : "")));
}

const FIELD_HELP: Record<string, string> = {
  "metadata.project": "metadata key `project`", "metadata.repo": "metadata key `repo`", "metadata.ci_router_env": "metadata key `ci_router_env` (the ci-router environment)",
  "metadata.ci_router_run": "metadata key `ci_router_run` (the ci-router run id)", "label:project": "label `project`", projectId: "provider project id", template: "template / image name",
  "tags.project": "tag `project`", "tags.repo": "tag `repo`", fleet_group: "fleet group", stack: "briq stack", project: "provider project field", repo: "repo name",
  workspace: "workspace id", organization: "organization id", "name-prefix": "shared name prefix (guessed, no provider field)",
};

/** Bottom-console details for a clicked zone: the full key and which provider field produced it. */
export function renderZone(el: HTMLElement, key: string, members: Unit[], onClose: () => void, onFocus: (key: string) => void) {
  const sources = zoneSources(members);
  const live = members.filter((u) => u.state !== "stopped").length;
  el.className = "bay summary zone";
  el.style.removeProperty("--c");
  el.innerHTML = `<div class="rollup">
    <h2><i></i>Zone <span>${members.length} units · ${live} live</span></h2>
    <div class="zone-name" title="${esc(key || "Unassigned")}">${esc(key || "Unassigned")}</div>
    <p class="zone-note">${key
      ? "A zone is the project key Starbox derives from each sandbox. It is not a provider concept: each provider contributes the field listed on the right."
      : "These sandboxes expose no project field and share no name prefix, so Starbox cannot group them."}</p>
    <div class="unit-actions"><button id="zn-focus">Focus <kbd>F</kbd></button><button id="zn-close" aria-label="Close zone" title="Close (Esc)">×</button></div>
  </div>
  <div class="manifest">
    <h2><i></i>Source field <span>${sources.length} ${sources.length === 1 ? "source" : "sources"}</span></h2>
    <div class="zone-src">${sources.map((s) => `<div title="${esc(FIELD_HELP[s.source] ?? s.source)}">${logoSvg(s.provider, 17)}<span>${esc(BY_ID[s.provider].name)}<small>${esc(s.source || "no field")}${s.source && sourceLabel(s.source) !== s.source ? ` → ${esc(sourceLabel(s.source))}` : ""}</small></span><b>${s.n}</b></div>`).join("") || "<div><span>none</span></div>"}</div>
  </div>`;
  el.querySelector("#zn-close")!.addEventListener("click", onClose);
  el.querySelector("#zn-focus")!.addEventListener("click", () => onFocus(key));
}
