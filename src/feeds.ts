import { DemoFleet } from "./demo";
import { parseFeed, type Feed } from "./feed";
import { fetchLocal } from "./local";
import type { Unit } from "./types";
import type { SectorUnit } from "./zones";

const STORAGE = "starbox:feeds";
const MIN_POLL = 15_000;
const EXPIRE = 600_000;
export const LOOPBACK_FEED = "http://127.0.0.1:8787/feed.json";

export interface FeedSource { url: string; name: string }
export interface Subscription extends FeedSource {
  enabled: boolean;
  key: string;
  legacy?: boolean;
  seeded?: boolean;
  data?: Feed;
  lastOk?: number;
  error?: "Feed unreachable" | "Invalid feed";
  due: number;
  pending?: AbortController;
}

export function feedSource(url: unknown, name?: unknown): FeedSource | undefined {
  if (typeof url !== "string" || url.length > 2048 || (name !== undefined && typeof name !== "string")) return;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return;
    parsed.hash = "";
    const label = name?.trim() || parsed.host.slice(0, 40);
    if (label.length > 40 || /[\x00-\x1f\x7f]/.test(label)) return;
    return { url: parsed.href, name: label };
  } catch { return; }
}

export function configuredFeeds(env: string, runtime?: unknown) {
  const sources = new Map<string, FeedSource>();
  for (const entry of env.split(",")) {
    const match = entry.trim().match(/^([^=]+?)\s*=\s*(https?:\/\/.*)$/i);
    const source = feedSource(entry.trim()) ?? (match && feedSource(match[2], match[1]));
    if (source) sources.set(source.url, source);
  }
  if (Array.isArray(runtime)) for (const item of runtime) {
    const source = feedSource(item?.url, item?.name);
    if (source) sources.set(source.url, source);
  }
  return [...sources.values()];
}

export function mergeFeeds(sources: { name: string; units: Unit[] }[]): SectorUnit[] {
  if (sources.length < 2) return sources[0]?.units ?? [];
  return sources.flatMap(({ name, units }) => units.map(u => ({ ...u, sector: name })));
}

export function limitFleet(units: SectorUnit[], limit: number) {
  if (units.length <= limit) return units;
  const groups = new Map<string | undefined, SectorUnit[]>();
  for (const u of units) {
    if (!groups.has(u.sector)) groups.set(u.sector, []);
    groups.get(u.sector)!.push(u);
  }
  const sorted = [...groups.values()].sort((a, b) => a.length - b.length);
  let remaining = limit;
  sorted.forEach((list, i) => {
    list.length = Math.min(list.length, Math.ceil(remaining / (sorted.length - i)));
    remaining -= list.length;
  });
  return [...groups.values()].flat();
}

const pollDelay = (s: Subscription) => Math.max(MIN_POLL, (s.data?.intervalSeconds ?? 0) * 1000);
export const isStale = (s: Subscription, now = Date.now()) => !!s.data &&
  now - Math.min(Date.parse(s.data.generatedAt), s.lastOk ?? now) >= pollDelay(s) * 3;
export const isUpcoming = (s: Subscription) => !!s.seeded && s.lastOk === undefined && s.error === "Feed unreachable";
export const hasWarning = (s: Subscription) => !isUpcoming(s) && (!!s.error || isStale(s));

async function readSnapshot(response: Response, key: string) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing feed");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > 8 * 1024 * 1024) {
      void reader.cancel();
      throw new Error("Feed too large");
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return parseFeed(JSON.parse(text + decoder.decode()), key);
}

function preferences() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
    if (Array.isArray(parsed)) return { feeds: parsed };
    if (Array.isArray(parsed?.feeds)) return parsed;
  } catch {}
  return { feeds: [] };
}

export class Feeds {
  readonly sources: Subscription[] = [];
  private readonly removed = new Set<string>();
  private readonly demo: DemoFleet;
  private sequence = 0;
  demoEnabled: boolean;

  constructor(private options: {
    seeds: FeedSource[]; embedded: boolean; apiUrl?: string; seed?: number; demoOnly?: boolean;
    onChange: () => void;
  }) {
    this.demo = new DemoFleet(options.seed);
    const saved = options.embedded ? { feeds: [] } : preferences();
    if (Array.isArray(saved.removed)) for (const url of saved.removed) {
      if (options.seeds.some(s => s.url === url)) this.removed.add(url);
    }
    for (const source of options.seeds) {
      if (!this.removed.has(source.url) && !this.sources.some(s => s.url === source.url)) this.insert(source);
    }
    for (const item of saved.feeds) {
      const source = feedSource(item?.url, item?.name);
      if (!source || (item.enabled !== undefined && typeof item.enabled !== "boolean")) continue;
      const seeded = this.sources.find(s => s.url === source.url);
      if (seeded) seeded.enabled = item.enabled !== false;
      else if (!item.seeded) this.insert(source, item.enabled !== false);
    }
    if (options.embedded && typeof options.apiUrl === "string" && options.apiUrl && !this.sources.length) {
      this.insert({ name: "Host fleet", url: `${options.apiUrl.replace(/\/+$/, "")}/fleet?recent=30` }).legacy = true;
    }
    if (options.demoOnly) for (const s of this.sources) s.enabled = false;
    this.demoEnabled = !!options.demoOnly || (!options.embedded && (typeof saved.demo === "boolean" ? saved.demo : !this.sources.length));
  }

  private insert(source: FeedSource, enabled = true) {
    let name = source.name, suffix = 1;
    while (name === "Demo" || this.sources.some(s => s.name === name)) name = `${source.name.slice(0, 34)} (${++suffix})`;
    const seeded = this.options.seeds.some(seed => seed.url === source.url);
    const s: Subscription = { ...source, name, enabled, seeded, due: 0, key: `feed-${++this.sequence}` };
    this.sources.push(s);
    return s;
  }

  private save() {
    if (!this.options.embedded) {
      const feeds = this.sources.map(({ name, url, enabled, seeded }) => ({ name, url, enabled, seeded }));
      try { localStorage.setItem(STORAGE, JSON.stringify({ feeds, removed: [...this.removed], demo: this.demoEnabled })); } catch {}
    }
    this.options.onChange();
  }

  add(source: FeedSource) {
    if (this.options.embedded || this.sources.some(s => s.url === source.url)) return false;
    if (!this.sources.length) this.demoEnabled = false;
    this.removed.delete(source.url);
    this.insert(source);
    this.save();
    this.poll();
    return true;
  }

  remove(s: Subscription) {
    if (this.options.embedded || !this.sources.includes(s)) return;
    s.pending?.abort();
    this.sources.splice(this.sources.indexOf(s), 1);
    if (s.seeded) this.removed.add(s.url);
    if (!this.sources.length) this.demoEnabled = true;
    this.save();
  }

  toggle(s: Subscription) {
    s.enabled = !s.enabled;
    if (!s.enabled) { s.pending?.abort(); s.pending = undefined; }
    this.save();
    this.poll();
  }

  toggleDemo() { this.demoEnabled = !this.demoEnabled; this.save(); }
  tickDemo() { if (this.demoEnabled) { this.demo.tick(); this.options.onChange(); } }
  get active() { return this.sources.filter(s => s.enabled); }
  get snapshots() { return this.active.flatMap(s => s.data ? [s.data] : []); }
  units() {
    const groups = this.active.map(s => ({ name: s.name, units: s.data?.units ?? [] }));
    if (this.demoEnabled) groups.push({ name: "Demo", units: this.demo.snapshot() });
    return mergeFeeds(groups);
  }

  poll() {
    const now = Date.now();
    for (const s of this.active) {
      if (s.data && s.lastOk !== undefined && now - s.lastOk >= EXPIRE) {
        s.data = undefined;
        this.options.onChange();
      }
      if (!s.pending && now >= s.due) void this.refresh(s);
    }
  }

  private async refresh(s: Subscription) {
    const controller = s.pending = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    const start = Date.now();
    let invalid = false;
    try {
      let next: Feed;
      if (s.legacy) next = await fetchLocal(s.url, signal);
      else {
        const response = await fetch(s.url, { cache: "default", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal });
        if (!response.ok) throw new Error();
        invalid = true;
        next = await readSnapshot(response, s.key);
      }
      if (controller.signal.aborted) return;
      s.data = next;
      s.lastOk = Date.now();
      s.error = undefined;
    } catch {
      if (controller.signal.aborted) return;
      s.error = invalid && !signal.aborted ? "Invalid feed" : "Feed unreachable";
    }
    s.pending = undefined;
    s.due = start + pollDelay(s);
    this.options.onChange();
  }
}
