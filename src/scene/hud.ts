import { FACTION_EVENT, settlementLabel } from "../factions";
import { logoSvg } from "../logo";
import { brands } from "./brand";
import type { Insignia } from "./insignia";
import { type PerspectiveCamera, Vector3 } from "three";
import type { Unit, UnitState } from "../types";
import { type Base, type Layout, type Point, clamp, colors, corner, outline, tau } from "./layout";

const stateColors: Record<UnitState, string> = {
  running: "#5ef2ca", sleeping: "#b5c9ef", error: "#ff665f", deploying: "#65daff",
  stopping: "#ffc675", stopped: "#abb1bf",
};
const icons: Record<UnitState, string> = {
  running: "▶", sleeping: "Zᶻ", error: "!", deploying: "◇", stopping: "◷", stopped: "■",
};
const css = `
.rts-hud { position:absolute; inset:0; pointer-events:none; overflow:hidden; user-select:none; }
.rts-base,.rts-bubble,.rts-bar { position:absolute; left:0; top:0; box-sizing:border-box; white-space:nowrap;
  display:flex; align-items:center; color:#edfaff; line-height:1; transform-origin:bottom center;
  transition:opacity .14s; text-shadow:0 1px 3px #031325; }
.rts-base { padding:4px 7px 4px 5px; gap:6px; border:1px solid #496579; border-left:3px solid var(--flag);
  background:linear-gradient(115deg,#142333fa,#081221f2); box-shadow:0 2px 6px #030713aa,inset 0 1px #ffffff16;
  font:600 13px/1.1 ui-monospace,monospace; cursor:pointer; text-align:left; pointer-events:auto; border-radius:2px; }
.rts-base[data-idle=true] { color:#c0cddd; background:#0a1424e6; }
.rts-base:hover,.rts-base:focus-visible { border-color:var(--flag); color:white; }
.rts-base .logo { display:block; width:19px; height:19px; }
.rts-bubble:after { content:""; position:absolute; bottom:-6px; left:calc(50% - 5px);
  width:10px; height:6px; clip-path:polygon(0 0,100% 0,50% 100%); background:#83dfffad; }
.rts-base b { color:var(--flag); font:600 13px/17px ui-monospace,monospace; border-left:1px solid #70cdf04f; padding-left:6px; }
.rts-base b span { font-size:11px; color:#adc3d8; }
.rts-base small { display:block; font:500 10px/1.3 ui-monospace,monospace; color:#aac3d9; }
.rts-bubble { gap:5px; padding:4px 9px 4px 5px; background:#071528e8; border:1px solid #77d7ff80; border-radius:5px;
  box-shadow:0 2px 7px #0511279a; font:500 12px/1.2 ui-monospace,monospace; }
.rts-bubble b { display:grid; place-items:center; min-width:16px; height:16px; font:800 12px/1 sans-serif; color:var(--state); }
.rts-bubble[data-state=error] b { border-radius:50%; background:#ce343e; color:white; }
.rts-bubble[data-state=stopped] { color:var(--state); border-color:#7c91b281; }
.rts-bubble[data-state=sleeping] b { font-size:13px; letter-spacing:-1px; }
.rts-bubble.rts-small { width:18px; height:18px; padding:0; display:grid; place-items:center; border-radius:50%; }
.rts-bubble.rts-small:after,.rts-bubble.rts-small:before,.rts-bubble.rts-small span { display:none; }
.rts-bubble.rts-small[data-state=sleeping] { background:none; border:0; box-shadow:none; }
.rts-bubble.rts-small[data-state=sleeping] b { color:#cce6ff; font-size:15px; text-shadow:0 1px 3px #0d1034; animation:rts-zzz 2.6s ease-in-out infinite; }
@keyframes rts-zzz { 50% { transform:translate(3px,-4px); opacity:.76; } }
.rts-bubble[data-state=deploying] { padding-bottom:7px; }
.rts-bubble[data-state=deploying]:before { content:""; position:absolute; bottom:3px; left:8px; right:8px;
  height:2px; background:linear-gradient(90deg,#23598b,#90deff,#23598b); background-size:160%; animation:rts-work 1.5s linear infinite; }
@keyframes rts-work { to { background-position:260% 0 } }
.rts-bar { height:4px; width:52px; border-radius:1px; border:1px solid #00152d;
  background:repeating-linear-gradient(90deg,var(--state) 0 9px,#0c2439 9px 10px); box-shadow:0 0 6px #092138; }
.rts-minimap { display:block; width:100%; height:100%; pointer-events:auto; cursor:crosshair; touch-action:none; }
.rts-hud .rts-minimap { position:absolute; bottom:18px; left:18px; width:240px; height:144px;
  border:1px solid #68d6faab; z-index:4; }
@media(max-width:600px) {
  .rts-hud .rts-minimap { width:145px; height:87px; bottom:13px; left:13px }
  .rts-base { gap:3px; padding:3px 3px 14px; font:600 10px/1.2 system-ui,sans-serif; border-left-width:2px; }
  .rts-base .logo { width:12px; height:12px; }
  .rts-base small { position:absolute; left:0; bottom:2px; width:100%; text-align:center; font:500 8.5px/1.2 system-ui,sans-serif; }
  .rts-base b { font-size:10px; line-height:12px; padding:0; border:0; }
  .rts-base b span { font-size:9px; }
}
`;

export interface Marker extends Point {
  unit: Unit;
  altitude: number;
  size: number;
  visible: boolean;
  flight?: object;
}
type Element = HTMLElement;
const temp = new Vector3();
function shorten(text: string, n: number) {
  return text.length > n ? text.slice(0, n - 1) + "…" : text;
}
export function createHud(container: HTMLElement, camera: PerspectiveCamera, move: (p: Point) => void, marks: Insignia) {
  const overlay = document.createElement("div");
  overlay.className = "rts-hud";
  const style = document.createElement("style");
  style.textContent = css;
  const mini = document.createElement("canvas");
  const mw = 600, mh = 360;
  mini.width = mw; mini.height = mh;
  mini.className = "rts-minimap";
  mini.setAttribute("aria-label", "Radar — click to move camera");
  overlay.append(style);
  const radar = container.dataset.radar && document.getElementById(container.dataset.radar);
  (radar || overlay).append(mini);
  container.append(overlay);
  const ctx = mini.getContext("2d")!;
  const chart = document.createElement("canvas");
  chart.width = mw; chart.height = mh;
  let scale = 1, width = 1, height = 1;
  const place = (e: PointerEvent) => {
    const rect = mini.getBoundingClientRect();
    move({ x: ((e.clientX - rect.left) / rect.width - .5) * mw / scale,
           z: ((e.clientY - rect.top) / rect.height - .5) * mh / scale });
  };
  mini.onpointerdown = e => { mini.setPointerCapture(e.pointerId); place(e); };
  mini.onpointermove = e => { if (mini.hasPointerCapture(e.pointerId)) place(e); };
  const bubbles = new Map<string, Element>(), labels = new Map<string, Element>();
  const widths = new Map<string, number>();
  function item(name: string) {
    const el = document.createElement("div"); el.className = "rts-" + name;
    overlay.append(el);
    return el;
  }
  const bars = [item("bar"), item("bar")];
  const projected = { x: 0, y: 0, behind: false };
  const project = (p: Point, y: number) => {
    temp.set(p.x, y, p.z).project(camera);
    projected.x = (temp.x + 1) * width * .5;
    projected.y = (1 - temp.y) * height * .5;
    projected.behind = temp.z > 1 || temp.z < -1;
    return projected;
  };
  function display(el: Element, x: number, y: number, scale: number, alpha = 1) {
    el.style.opacity = String(alpha);
    if (el.className === "rts-base") el.style.visibility = alpha ? "visible" : "hidden";
    if (alpha > 0) el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%) scale(${scale.toFixed(2)})`;
  }
  function bubble(u: Unit) {
    let el = bubbles.get(u.id);
    if (!el) {
      el = item("bubble");
      el.append(document.createElement("b"), document.createElement("span"));
      bubbles.set(u.id, el);
    }
    const text = u.state + (u.state === "running" && u.command ? ": " + shorten(u.command, 28) : "");
    if (el.lastElementChild!.textContent !== text) {
      el.lastElementChild!.textContent = text;
      el.firstElementChild!.textContent = icons[u.state];
      el.dataset.state = u.state;
      el.style.setProperty("--state", stateColors[u.state]);
    }
    return el;
  }
  const trail = document.createElement("canvas");
  trail.width = trail.height = 720;
  const sweep = trail.getContext("2d")!;
  const fade = sweep.createConicGradient(0, 360, 360);
  fade.addColorStop(0, "#53ddff00"); fade.addColorStop(.8, "#53ddff00"); fade.addColorStop(1, "#53ddff24");
  sweep.fillStyle = fade; sweep.fillRect(0, 0, 720, 720);
  sweep.fillStyle = "#71ebff66"; sweep.fillRect(360, 359, 360, 2);
  const mx = (v: number) => v * scale + mw / 2;
  const mz = (v: number) => v * scale + mh / 2;
  let previousSweep = -1;
  function minimap(bases: Base[], markers: Iterable<Marker>, point: (x: number, y: number) => Point, t: number, selected: string | null) {
    if (t - previousSweep < .04) return;
    previousSweep = t;
    ctx.drawImage(chart, 0, 0);
    ctx.save(); ctx.translate(mw / 2, mh / 2); ctx.rotate(t * .45); ctx.drawImage(trail, -360, -360); ctx.restore();
    for (let i = 0; i < bases.length; i++) {
      const b = bases[i];
      marks.draw(ctx, i, mx(b.x), mz(b.z), clamp(b.radius * scale, 12, 24));
    }
    for (const m of markers) {
      if (!m.visible) continue;
      const stopped = m.unit.state === "stopped";
      ctx.fillStyle = colors[m.unit.provider];
      ctx.globalAlpha = stopped ? .36 : 1;
      ctx.beginPath(); ctx.arc(mx(m.x), mz(m.z), stopped ? 1.6 : 2.35 + m.size * .45, 0, tau); ctx.fill();
      if (m.unit.id === selected) {
        ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.strokeStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(mx(m.x), mz(m.z), 10, 0, tau); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const p = point(i === 1 || i === 2 ? width : 0, i >= 2 ? height : 0);
      ctx.lineTo(mx(p.x), mz(p.z));
    }
    ctx.closePath(); ctx.fillStyle = "#70eaff11"; ctx.fill();
    ctx.strokeStyle = "#c5fbffd9"; ctx.lineWidth = 2.1; ctx.stroke();
  }
  const used = new Set<string>();
  const rects: { x: number; y: number; r: number; h: number }[] = [];
  let count = 0;
  function reserve(x: number, y: number, r: number, h = 31) {
    const rect = rects[count] ??= { x, y, r, h };
    rect.x = x; rect.y = y; rect.r = r; rect.h = h; count++;
  }
  function collision(x: number, y: number, r: number) {
    for (let i = 0; i < count; i++) {
      const p = rects[i];
      if (Math.abs(x - p.x) < p.r + r + 4 && Math.abs(y - p.y) < p.h) return true;
    }
    return false;
  }
  return {
    resize(w: number, h: number) { width = w; height = h; widths.clear(); },
    setBases(map: Layout, visible: (u: Unit) => boolean) {
      const { bases } = map;
      scale = Math.min(mw / (map.width * 2.56), mh / (map.depth * 2.54));
      const g = chart.getContext("2d")!;
      const field = g.createRadialGradient(300, 180, 0, 300, 180, 330);
      field.addColorStop(0, "#0a2937"); field.addColorStop(1, "#030d19");
      g.fillStyle = field; g.fillRect(0, 0, mw, mh);
      g.strokeStyle = "#488fa749"; g.lineWidth = 1.3;
      for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(300, 180, 72 * i, 0, tau); g.stroke(); }
      g.beginPath();
      for (let i = 0; i < mw; i += 30) {
        g.moveTo(i, 0); g.lineTo(i, mh); g.moveTo(0, i); g.lineTo(mw, i);
      }
      g.stroke();
      g.strokeStyle = "#4c72848c"; g.lineWidth = 2;
      for (const [a, b] of map.roads) {
        g.beginPath(); g.moveTo(mx(a.x), mz(a.z)); g.lineTo(mx(b.x), mz(b.z)); g.stroke();
      }
      const alive = new Set<string>();
      for (const b of bases) {
        b.members.forEach(u => alive.add(u.id));
        const filtered = b.members.length && !b.members.some(visible);
        g.beginPath();
        for (const [x, z] of outline(b.halfWidth, b.radius, b.radius * corner)) g.lineTo(mx(b.x + x), mz(b.z + z));
        g.closePath(); g.fillStyle = "#111e2f"; g.fill();
        g.fillStyle = b.color + (filtered ? "13" : "35"); g.fill();
        g.strokeStyle = b.color + (filtered ? "55" : "bc"); g.lineWidth = 1.9; g.stroke();
        let el = labels.get(b.key);
        if (!el) {
          el = document.createElement("button");
          el.className = "rts-base";
          el.style.setProperty("--flag", b.color);
          el.innerHTML = logoSvg(b.provider, 19) + "<span>" + brands[b.provider].name + "<small></small></span><b></b>";
          const key = b.key;
          el.onclick = () => window.dispatchEvent(new CustomEvent(FACTION_EVENT, { detail: { key } }));
          labels.set(key, el); overlay.append(el);
        }
        const name = settlementLabel(b.provider, b.tier);
        el.dataset.idle = String(!b.running || !!filtered);
        el.querySelector("small")!.textContent = name;
        el.lastElementChild!.innerHTML = b.running + "<span>/" + b.members.length + "</span>";
        el.title = brands[b.provider].name + " · " + name + " · " + b.running + " running of " + b.members.length;
        widths.delete(b.key);
      }
      for (const [id, el] of bubbles) if (!alive.has(id)) { el.remove(); bubbles.delete(id); }
    },
    update(bases: Base[], markers: Map<string, Marker>, distance: number, selected: string | null,
           hover: string | null, point: (x: number, y: number) => Point, t: number) {
      count = 0; used.clear();
      const mobile = width <= 600;
      const size = mobile ? 1 : clamp(width / 1150, .79, 1);
      if (widths.size !== labels.size) for (const [key, el] of labels) widths.set(key, el.offsetWidth);
      for (const b of bases) {
        const el = labels.get(b.key);
        if (!el) continue;
        const p = project(b, 0);
        const pixels = height * camera.projectionMatrix.elements[5] / (2 * camera.position.distanceTo(temp.set(b.x, 0, b.z)));
        const r = widths.get(b.key)! * .5 * size, h = mobile ? 32 : Math.ceil(39 * size);
        let x = clamp(p.x, r + 3, width - r - 3);
        let y = Math.max(h, p.y - b.radius * pixels * .8 - (mobile ? 2 : 5));
        const hide = p.behind || p.x < 0 || p.x > width || p.y < 0 || y > height + 35 || pixels > 58;
        if (!hide && collision(x, y, r)) {
          let min = Math.max(r + 3, x - 24), max = Math.min(width - r - 3, x + 24);
          for (let i = 0; i < count; i++) {
            const placed = rects[i];
            if (Math.abs(placed.y - y) >= h) continue;
            const gap = placed.r + r + 5;
            if (placed.x < x) min = Math.max(min, placed.x + gap);
            else max = Math.min(max, placed.x - gap);
          }
          if (min <= max) x = clamp(x, min, max);
          else y = y > h * 2 ? y - 2 * h : y + h;
        }
        const visible = !hide && !collision(x, y, r);
        display(el, x, y, size, visible ? 1 : 0);
        if (visible) reserve(x, y, r, h);
      }
      let activeBars = 0;
      function show(m: Marker, active: boolean) {
        if (!m.visible || used.has(m.unit.id) || (!active && m.unit.state === "stopped")) return;
        const p = project(m, m.altitude + (active ? .91 : .59) * m.size);
        if (p.behind || p.x < -50 || p.x > width + 50 || p.y > height + 50) return;
        const worldPixels = height * camera.projectionMatrix.elements[5] / (2 * camera.position.distanceTo(temp.set(m.x, 0, m.z)));
        const lod = clamp((worldPixels - 27) / 16, 0, 1);
        const small = !active && lod < .32;
        if (small && (m.unit.state === "running" || worldPixels < 12)) return;
        if (small) {
          const x = p.x + m.size * worldPixels * .45, y = p.y - 2;
          if (collision(x, y, 8)) return;
          const el = bubble(m.unit);
          el.classList.add("rts-small");
          el.style.zIndex = "0";
          display(el, x, y, .91);
          reserve(x, y, 8); used.add(m.unit.id);
          return;
        }
        const r = 49 + Math.min(28, m.unit.command?.length || 0) * 3.5;
        const y = Math.max(36, p.y - 9);
        if (!active && (p.y < 35 || collision(p.x, y, r))) return;
        const el = bubble(m.unit);
        el.classList.remove("rts-small");
        el.style.zIndex = active ? "3" : "0";
        const x = active ? clamp(p.x, Math.min(r, width / 2), Math.max(width - r, width / 2)) : p.x;
        display(el, x, y, active ? 1 : .88 + .12 * lod, active ? 1 : .58 + .42 * lod);
        reserve(x, y, r); used.add(m.unit.id);
        if (active) {
          const foot = project(m, .02), bar = bars[activeBars++];
          const radius = worldPixels * m.size;
          reserve(foot.x, foot.y, radius, radius * 1.3);
          bar.style.setProperty("--state", stateColors[m.unit.state]);
          display(bar, foot.x, foot.y + Math.max(13, radius * 1.23 + 7), clamp(radius / 63, .84, 1.4));
        }
      }
      for (const id of [selected, hover]) if (id && markers.has(id)) show(markers.get(id)!, true);
      if (distance < height * .27) {
        for (const m of markers.values()) if (m.flight) {
          const p = project(m, m.altitude);
          const clearance = height * camera.projectionMatrix.elements[5] * 1.65 / distance;
          reserve(p.x, p.y, clearance, clearance);
        }
        for (const m of markers.values()) show(m, false);
      }
      for (const [id, el] of bubbles) if (!used.has(id)) el.style.opacity = "0";
      for (let i = activeBars; i < bars.length; i++) bars[i].style.opacity = "0";
      minimap(bases, markers.values(), point, t, selected);
    },
    dispose() { mini.remove(); overlay.remove(); },
  };
}
