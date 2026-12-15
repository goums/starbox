import { logoSvg } from "./logo";
import { BY_ID } from "./providers";
import type { Unit } from "./types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function uptime(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.now() - Date.parse(iso);
  if (!isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}

export function renderPanel(el: HTMLElement, u: Unit | null, onClose: () => void, onFocus: (id: string) => void) {
  if (!u) { el.hidden = true; return; }
  const p = BY_ID[u.provider];
  const meta = Object.entries(u.metadata ?? {});
  const size = u.vcpu || u.memGb ? `${u.vcpu ?? "?"} vCPU · ${u.memGb ?? "?"} GB RAM${u.diskGb ? ` · ${u.diskGb} GB disk` : ""}` : "unknown";
  const pct = Math.min(100, ((u.vcpu ?? 2) / 32) * 100);
  el.hidden = false;
  el.style.setProperty("--c", p.color);
  el.innerHTML = `
    <div class="ph"><div class="portrait">${logoSvg(p.id, 30)}</div>
      <div><h3>${esc(u.name)}</h3><div class="sub">${esc(p.name)} ${esc(p.unitName)} · <span class="badge ${u.state}">${u.state}</span></div></div>
      <button class="close" id="pn-close" title="Deselect (Esc)">✕</button></div>
    <dl class="kv">
      <dt>Provider</dt><dd>${esc(p.name)}</dd>
      <dt>ID</dt><dd><code>${esc(u.providerId)}</code></dd>
      <dt>Size</dt><dd>${esc(size)}<div class="bar"><b style="width:${pct}%"></b></div></dd>
      <dt>State</dt><dd>${u.state}${u.rawState && u.rawState !== u.state ? ` <span class="sub">(${esc(u.rawState)})</span>` : ""}</dd>
      <dt>Uptime</dt><dd>${uptime(u.createdAt)}</dd>
      <dt>Region</dt><dd>${esc(u.region ?? "—")}</dd>
      <dt>Command</dt><dd>${u.command ? `<code>${esc(u.command)}</code>` : '<span class="sub">not exposed by provider</span>'}</dd>
      <dt>Base</dt><dd>${u.project ? `${esc(u.project)} <span class="sub">(${esc(u.projectSource ?? "")})</span>` : '<span class="sub">Unassigned debris field</span>'}</dd>
    </dl>
    ${meta.length ? `<h4>Metadata</h4><dl class="kv">${meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
    <div class="actions"><button id="pn-focus">🎯 Focus</button></div>`;
  el.querySelector("#pn-close")!.addEventListener("click", onClose);
  el.querySelector("#pn-focus")!.addEventListener("click", () => onFocus(u.id));
}
