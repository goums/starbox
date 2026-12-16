import { logoSvg } from "./logo";
import { PROVIDERS } from "./providers";
import { startOAuth } from "./oauth";
import * as store from "./store";
import type { Settings } from "./store";
import type { ProviderId } from "./types";
import { ENV_SPECS } from "./envVars";
import type { LocalSnapshot } from "./local";

export const REPO_URL = "https://github.com/goums/starbox";
export const LOCAL_CMD = "npx github:goums/starbox";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export interface OnboardingHooks { onDemo(): void; onStart(): void; onClose(): void; toast(msg: string, color?: string): void; }

export function showOnboarding(root: HTMLElement, settings: Settings, hooks: OnboardingHooks, canClose: boolean) {
  const render = () => {
    const nKeys = Object.keys(settings.creds).length;
    root.innerHTML = `
    <div class="overlay"><div class="modal" role="dialog" aria-label="Providers and keys">
      <h1>✦ SANDBOX RTS</h1>
      <p class="lead">Every sandbox you run, as a fleet in orbit. Pick your providers, or just watch a demo fleet.</p>
      <div class="localbox"><div><b>Want all 13 providers?</b> Run Starbox locally: it reads keys from a <code>.env</code> file, calls every provider from your machine (no CORS limits) and the keys never reach the browser.
        <div class="cmd"><code id="ob-cmd">${LOCAL_CMD}</code><button id="ob-copy">Copy</button></div></div></div>
      <div class="disclaimer" id="disclaimer">
        <b>Frontend only.</b> This page is a static site on GitHub Pages: there is <b>no backend, no proxy and no analytics</b>.
        Your keys are stored <b>only in this browser's localStorage</b> and are sent <b>only to each provider's own API</b>, straight from your browser.
        Anyone with access to this browser profile can read them, so use read-scoped keys where the provider offers them.
        Source: <a href="${REPO_URL}" target="_blank" rel="noopener">${REPO_URL.replace("https://", "")}</a>.
        Many provider APIs do not send CORS headers and cannot be called from a browser page: those are flagged <span class="cors-badge needs" style="margin:0">needs CORS</span> below.
      </div>
      <div class="actions">
        <button class="primary" id="ob-demo">▶ Enter demo mode</button>
        <button class="primary" id="ob-start" ${nKeys ? "" : "disabled style='opacity:.5'"}>✦ Connect ${nKeys || "no"} provider${nKeys === 1 ? "" : "s"}</button>
        <button class="danger" id="ob-forget">🗑 Forget all keys</button>
        ${canClose ? '<button id="ob-close">Close</button>' : ""}
        <span class="fine">${nKeys} key${nKeys === 1 ? "" : "s"} saved in this browser</span>
      </div>
      <div class="grid">${PROVIDERS.map((p) => {
        const saved = settings.creds[p.id];
        return `<div class="card ${saved ? "saved" : ""}" style="--c:${p.color}" data-p="${p.id}">
          <header><span style="font-size:20px">${logoSvg(p.id, 22)}</span><b>${esc(p.name)}</b><span class="tag">${esc(p.tagline)}</span>
            <span class="cors-badge ${p.cors === "ok" ? "ok" : "needs"}" title="${esc(p.corsNote)}">${p.cors === "ok" ? "CORS ✓" : "needs CORS"}</span></header>
          ${p.oauth ? `<button class="oauth-btn" data-oauth="${p.id}">${esc(p.oauth.buttonLabel)}</button>
            <div class="row"><input data-clientid="${p.id}" placeholder="OAuth client_id (if Boat gave you one)" value="${esc(settings.oauthClients?.[p.id] ?? "")}" autocomplete="off" /></div>
            <div class="note">${esc(p.oauth.note)}</div><div class="note">…or paste an API key:</div>` : ""}
          <div class="row"><input type="password" data-key="${p.id}" placeholder="${esc(p.keyPlaceholder)}" value="${esc(saved?.token ?? "")}" autocomplete="off" spellcheck="false" />
            ${saved ? `<button data-clear="${p.id}" title="Forget this key">✕</button>` : ""}</div>
          <div class="note">${saved ? `✓ saved${saved.via === "oauth" ? " (via sign-in)" : ""} — ` : ""}${esc(p.corsNote)}</div>
          <div class="links"><a href="${p.docsUrl}" target="_blank" rel="noopener">API docs</a>${p.keysUrl ? `<a href="${p.keysUrl}" target="_blank" rel="noopener">Get a key</a>` : ""}<span class="fine">${esc(p.keyHeader)}</span></div>
        </div>`;
      }).join("")}</div>
      <details class="adv"><summary>Advanced (optional)</summary>
        <p class="fine">CORS proxy URL — <b>off by default</b>. If set, provider requests (including your key) are routed through <u>that proxy</u>, which can read them. Only use a proxy you run yourself. Use <code>{url}</code> as placeholder for the encoded target URL, otherwise it's appended.</p>
        <div class="row"><input id="ob-proxy" placeholder="https://my-proxy.example/?u={url}" value="${esc(settings.proxyUrl ?? "")}" /></div>
        <p class="fine">Refresh every <input id="ob-poll" type="number" min="5" max="300" value="${settings.pollSeconds}" style="width:70px;display:inline-block" /> seconds</p>
      </details>
    </div></div>`;

    root.querySelector("#ob-copy")!.addEventListener("click", () => { void navigator.clipboard?.writeText(LOCAL_CMD); hooks.toast("Copied: " + LOCAL_CMD); });
    root.querySelector("#ob-demo")!.addEventListener("click", () => { settings.demo = true; store.save(settings); hooks.onDemo(); root.innerHTML = ""; });
    root.querySelector("#ob-start")?.addEventListener("click", () => { settings.demo = false; store.save(settings); hooks.onStart(); root.innerHTML = ""; });
    root.querySelector("#ob-close")?.addEventListener("click", () => { store.save(settings); hooks.onClose(); root.innerHTML = ""; });
    root.querySelector("#ob-forget")!.addEventListener("click", () => {
      if (!confirm("Forget ALL saved keys, tokens and settings from this browser?")) return;
      store.forgetAll();
      settings.creds = {}; settings.demo = false; settings.proxyUrl = undefined; settings.oauthClients = {};
      store.save(settings);
      hooks.toast("All keys forgotten.");
      render();
    });
    root.querySelectorAll<HTMLInputElement>("input[data-key]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const id = inp.dataset.key as ProviderId;
        const v = inp.value.trim();
        if (v) settings.creds[id] = { token: v, via: "key" }; else delete settings.creds[id];
        store.save(settings); render();
      });
    });
    root.querySelectorAll<HTMLButtonElement>("button[data-clear]").forEach((b) => b.addEventListener("click", () => { delete settings.creds[b.dataset.clear as ProviderId]; store.save(settings); render(); }));
    root.querySelectorAll<HTMLInputElement>("input[data-clientid]").forEach((inp) => inp.addEventListener("change", () => {
      settings.oauthClients = { ...settings.oauthClients, [inp.dataset.clientid as ProviderId]: inp.value.trim() }; store.save(settings);
    }));
    root.querySelectorAll<HTMLButtonElement>("button[data-oauth]").forEach((b) => b.addEventListener("click", async () => {
      const p = PROVIDERS.find((x) => x.id === b.dataset.oauth)!;
      const cid = settings.oauthClients?.[p.id];
      if (!cid && !p.oauth!.clientId && !p.oauth!.registrationUrl) {
        hooks.toast(`${p.name} has no public OAuth client for this site yet. Paste a client_id from ${p.name}, or use an API key.`, p.color); return;
      }
      store.save(settings);
      try { await startOAuth(p.id, p.oauth!, cid); } catch (e) { hooks.toast(String((e as Error).message), p.color); }
    }));
    root.querySelector<HTMLInputElement>("#ob-proxy")!.addEventListener("change", (e) => { settings.proxyUrl = (e.target as HTMLInputElement).value.trim() || undefined; store.save(settings); });
    root.querySelector<HTMLInputElement>("#ob-poll")!.addEventListener("change", (e) => { settings.pollSeconds = Math.max(5, Number((e.target as HTMLInputElement).value) || 20); store.save(settings); });
  };
  render();
}

export function showLocalProviders(root: HTMLElement, snap: LocalSnapshot, hooks: { onDemo(): void; onLive(): void }) {
  const stateText = (st?: { state: string; message?: string }) => !st || st.state === "not-configured" ? `<span class="cors-badge needs">not configured</span>`
    : st.state === "ok" ? `<span class="cors-badge ok">live</span>` : st.state === "loading" ? `<span class="cors-badge needs">…</span>`
    : st.state === "auth" ? `<span class="cors-badge needs" style="background:#6b1f1a;color:#ffb4ac">key rejected</span>` : `<span class="cors-badge needs" style="background:#6b1f1a;color:#ffb4ac">error</span>`;
  root.innerHTML = `<div class="overlay"><div class="modal" role="dialog" aria-label="Providers">
    <h1>✦ LOCAL SERVER</h1>
    <p class="lead">Keys live in the <code>.env</code> file next to where you started Starbox. They are read by the local Node server and never sent to this page.</p>
    <div class="actions"><button class="primary" id="lp-close">Back to the fleet</button><button id="lp-demo">▶ Demo mode</button><button id="lp-live">📡 Live fleet</button></div>
    <div class="grid">${PROVIDERS.map((p) => {
      const st = snap.providers.find((x) => x.id === p.id);
      const spec = ENV_SPECS[p.id];
      return `<div class="card ${st?.configured ? "saved" : ""}" style="--c:${p.color}"><header><span style="font-size:20px">${logoSvg(p.id, 22)}</span><b>${esc(p.name)}</b>${stateText(st)}</header>
        <div class="note">${st?.configured ? `${st.count} sandbox${st.count === 1 ? "" : "es"}${st.message ? " · " + esc(st.message) : ""}` : `Add <code>${esc(spec.key)}=…</code> to .env and restart`}</div>
        <div class="links"><a href="${p.docsUrl}" target="_blank" rel="noopener">API docs</a>${p.keysUrl ? `<a href="${p.keysUrl}" target="_blank" rel="noopener">Get a key</a>` : ""}</div></div>`;
    }).join("")}</div></div></div>`;
  root.querySelector("#lp-close")!.addEventListener("click", () => { root.innerHTML = ""; });
  root.querySelector("#lp-demo")!.addEventListener("click", () => { hooks.onDemo(); root.innerHTML = ""; });
  root.querySelector("#lp-live")!.addEventListener("click", () => { hooks.onLive(); root.innerHTML = ""; });
}
