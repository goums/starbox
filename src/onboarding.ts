import { feedSource, isStale, isUpcoming, LOOPBACK_FEED, type Feeds, type Subscription } from "./feeds";
import type { ProviderStatus } from "./feed";
import { BY_ID } from "./providers";

function age(time: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function providerDescription(p: ProviderStatus) {
  return `${BY_ID[p.id].name}: ${p.status} · ${p.live} live · ${p.recent} recent · last OK ${p.at ? age(p.at * 60_000) : "never"}`;
}

export function statusText(s: Subscription) {
  if (!s.enabled) return "Off";
  if (isUpcoming(s)) return "Offline · coming soon";
  if (s.error) return isStale(s) ? `Stale · ${s.error}` : s.error;
  if (isStale(s)) return "Stale";
  return s.data ? "OK" : "Connecting…";
}

export function feedsDialog(feeds: Feeds, embedded: boolean) {
  const dialog = document.createElement("dialog");
  dialog.id = "feeds";
  dialog.setAttribute("aria-labelledby", "feeds-title");
  dialog.innerHTML = `<form method="dialog"><button aria-label="Close feeds">×</button></form>
    <h2 id="feeds-title">Feeds</h2>
    <p>All enabled feeds are merged into one fleet. A feed that is offline contributes nothing.</p>
    <div id="feed-list"></div>
    ${embedded ? "" : `<form id="feed-add">
      <h3>Add a feed</h3>
      <label>Feed URL<input type="url" name="url" placeholder="https://example.com/feed.json" required maxlength="2048" autocomplete="off"></label>
      <label>Name <span>(optional)</span><input name="name" placeholder="My fleet" maxlength="40" autocomplete="off"></label>
      <button class="primary">Add feed</button>
      <div role="alert"></div>
    </form>
    <div id="suggestion"></div>
    <div class="feed-help">Run a producer on your server <a href="https://github.com/goums/starbox/blob/main/FEED.md" target="_blank" rel="noopener noreferrer">Feed guide ↗</a>
      <code>npx github:goums/starbox feed</code></div>`}`;
  document.body.append(dialog);
  const list = dialog.querySelector<HTMLElement>("#feed-list")!;
  const form = dialog.querySelector<HTMLFormElement>("#feed-add");
  const suggestion = dialog.querySelector<HTMLElement>("#suggestion");
  if (form) form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    const source = feedSource(data.get("url"), data.get("name"));
    const alert = form.querySelector<HTMLElement>("[role=alert]")!;
    alert.textContent = !source ? "Enter an HTTP or HTTPS URL without credentials." :
      !feeds.add(source) ? "This feed is already on the list." : "";
    if (!alert.textContent) form.reset();
  };

  function row(s?: Subscription) {
    const item = document.createElement("div");
    item.className = "feed-row";
    const label = document.createElement("label");
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = s ? s.enabled : feeds.demoEnabled;
    toggle.onchange = () => s ? feeds.toggle(s) : feeds.toggleDemo();
    label.append(toggle, s?.name ?? "Demo");
    const status = document.createElement("span");
    status.className = "feed-status";
    const info = document.createElement("div");
    info.className = "feed-info";
    info.textContent = s ? (s.legacy ? "Host application" : s.url) : "Built-in simulation";
    info.title = info.textContent;
    item.append(label, status, info);
    if (s && !embedded) {
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${s.name}`);
      remove.onclick = () => feeds.remove(s);
      item.append(remove);
    }
    const summary = document.createElement("div");
    summary.className = "feed-summary";
    const detail = document.createElement("span");
    summary.append(detail);
    for (const p of s?.data?.providers ?? []) {
      const dot = document.createElement("i");
      dot.className = `health ${p.status}`;
      dot.title = providerDescription(p);
      dot.setAttribute("aria-label", dot.title);
      summary.append(dot);
    }
    if (s) item.append(summary);
    list.append(item);
    return () => {
      status.textContent = s ? statusText(s) : feeds.demoEnabled ? "On" : "Off";
      status.className = "feed-status " + (!toggle.checked || (s && isUpcoming(s)) ? "off" : s?.error ? "failed" : s && isStale(s) ? "stale" : "ok");
      detail.textContent = s?.data ? `${s.data.units.length} units · updated ${age(Date.parse(s.data.generatedAt))}` :
        s?.lastOk ? `Last received ${age(s.lastOk)}` : "";
    };
  }

  let updates: (() => void)[] = [];
  function update() {
    if (!dialog.open) return;
    list.replaceChildren();
    updates = feeds.sources.map(s => row(s));
    if (!embedded) updates.push(row());
    else if (!feeds.sources.length) list.textContent = "No feeds configured by the host.";
    updates.forEach(update => update());
    if (suggestion) {
      suggestion.replaceChildren();
      if (["localhost", "127.0.0.1"].includes(location.hostname) && !feeds.sources.some(s => s.url === LOOPBACK_FEED)) {
        const add = document.createElement("button");
        add.textContent = `+ Connect ${LOOPBACK_FEED}`;
        add.onclick = () => feeds.add({ name: "Local producer", url: LOOPBACK_FEED });
        suggestion.append(add);
      }
    }
  }
  let timer: number;
  dialog.onclose = () => { clearInterval(timer); updates = []; };
  return {
    open() {
      dialog.showModal();
      update();
      timer = window.setInterval(() => updates.forEach(fn => fn()), 1000);
    },
    update,
  };
}
