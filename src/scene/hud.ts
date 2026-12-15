import { type PerspectiveCamera, Vector3 } from "three";
import type { Unit, UnitState } from "../types";
import { type Base, type Point, clamp, colors, tau } from "./layout";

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
.rts-base { padding:5px 8px 5px 10px; gap:9px; border:1px solid #7cdbff94; border-radius:3px;
  background:linear-gradient(115deg,#102b44f5,#071328dc); box-shadow:0 0 16px #1c99ef24,inset 0 1px #fff2;
  font:650 15px/1.2 system-ui,sans-serif; letter-spacing:.25px; }
.rts-base:before { content:""; width:7px; height:7px; background:var(--flag); transform:rotate(45deg);
  border:1px solid #ffffff7a; box-shadow:0 0 8px var(--flag); }
.rts-base:after,.rts-bubble:after { content:""; position:absolute; bottom:-6px; left:calc(50% - 5px);
  width:10px; height:6px; clip-path:polygon(0 0,100% 0,50% 100%); background:#83dfffad; }
.rts-base b { color:#9ceaff; font:600 12px/17px ui-monospace,monospace; border-left:1px solid #70cdf04f; padding-left:8px; }
.rts-base span { max-width:184px; overflow:hidden; text-overflow:ellipsis; }
.rts-base i { position:absolute; top:calc(100% + 6px); left:50%; width:1px; height:var(--leader);
  background:linear-gradient(#9ce6ff99,#70d6ff3b); }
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
.rts-minimap { box-sizing:border-box; position:absolute; bottom:18px; left:18px; pointer-events:auto; cursor:crosshair; touch-action:none;
  background:#051126; width:clamp(106px,13vw,178px); aspect-ratio:1; border-radius:50%; border:2px solid #081d33;
  box-shadow:0 0 0 1px #68d6faab,0 0 0 5px #06102494,0 0 19px #48c1ff38; z-index:4; }
@media(max-width:600px) {
  .rts-minimap { bottom:13px; left:13px }
  .rts-base { gap:5px; padding:4px 6px; font-size:14px; }
  .rts-base span { max-width:74px; }
  .rts-base b { padding-left:4px; }
}
`;

export interface Marker extends Point {
  unit: Unit;
  altitude: number;
  size: number;
  visible: boolean;
}
type Element = HTMLDivElement;
const temp = new Vector3();
function shorten(text: string, n: number) {
  return text.length > n ? text.slice(0, n - 1) + "…" : text;
}
export function createHud(container: HTMLElement, camera: PerspectiveCamera, move: (p: Point) => void) {
  const overlay = document.createElement("div");
  overlay.className = "rts-hud";
  const style = document.createElement("style");
  style.textContent = css;
  const mini = document.createElement("canvas");
  mini.width = mini.height = 384;
  mini.className = "rts-minimap";
  mini.setAttribute("aria-label", "Radar — click to move camera");
  overlay.append(style, mini);
  container.append(overlay);
  const ctx = mini.getContext("2d")!;
  const chart = document.createElement("canvas");
  chart.width = chart.height = 384;
  let span = 1, width = 1, height = 1;
  const place = (e: PointerEvent) => {
    const rect = mini.getBoundingClientRect();
    move({ x: ((e.clientX - rect.left) / rect.width - .5) * span,
           z: ((e.clientY - rect.top) / rect.height - .5) * span });
  };
  mini.onpointerdown = e => { mini.setPointerCapture(e.pointerId); place(e); };
  mini.onpointermove = e => { if (mini.hasPointerCapture(e.pointerId)) place(e); };
  const bubbles = new Map<string, Element>(), labels = new Map<string, Element>();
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
  trail.width = trail.height = 384;
  const sweep = trail.getContext("2d")!;
  const fade = sweep.createConicGradient(0, 192, 192);
  fade.addColorStop(0, "#53ddff00"); fade.addColorStop(.8, "#53ddff00"); fade.addColorStop(1, "#53ddff45");
  sweep.fillStyle = fade; sweep.beginPath(); sweep.arc(192, 192, 186, 0, tau); sweep.fill();
  sweep.fillStyle = "#71ebffdb"; sweep.fillRect(192, 191, 185, 2);
  const coord = (v: number) => (v / span + .5) * 384;
  let previousSweep = -1;
  function minimap(markers: Iterable<Marker>, point: (x: number, y: number) => Point, t: number) {
    if (t - previousSweep < .04) return;
    previousSweep = t;
    ctx.drawImage(chart, 0, 0);
    ctx.save(); ctx.translate(192, 192); ctx.rotate(t * .94); ctx.drawImage(trail, -192, -192); ctx.restore();
    for (const m of markers) {
      if (!m.visible) continue;
      const stopped = m.unit.state === "stopped";
      ctx.fillStyle = colors[m.unit.provider];
      ctx.globalAlpha = stopped ? .36 : 1;
      ctx.beginPath(); ctx.arc(coord(m.x), coord(m.z), stopped ? 1.95 : 2.86 + m.size * .48, 0, tau); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const p = point(i === 1 || i === 2 ? width : 0, i >= 2 ? height : 0);
      ctx.lineTo(coord(p.x), coord(p.z));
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
    resize(w: number, h: number) { width = w; height = h; },
    setBases(bases: Base[], visible: (u: Unit) => boolean) {
      span = 2.22 * Math.max(10, ...bases.map(b => Math.hypot(b.x, b.z) + b.radius));
      const g = chart.getContext("2d")!;
      const field = g.createRadialGradient(192, 192, 0, 192, 192, 192);
      field.addColorStop(0, "#12344b"); field.addColorStop(1, "#051327");
      g.fillStyle = field; g.fillRect(0, 0, 384, 384);
      g.strokeStyle = "#53c6ee5e"; g.lineWidth = 1.5;
      for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(192, 192, 47 * i, 0, tau); g.stroke(); }
      g.beginPath(); g.moveTo(0, 192); g.lineTo(384, 192); g.moveTo(192, 0); g.lineTo(192, 384); g.stroke();
      g.save(); g.translate(192, 192); g.fillStyle = "#7fdaefaf";
      for (let i = 0; i < 60; i++) { g.fillRect(-1, -187, 2, i % 5 ? 5 : 12); g.rotate(tau / 60); }
      g.restore();
      const alive = new Set<string>();
      for (const el of labels.values()) el.remove();
      labels.clear();
      for (const b of bases) {
        b.members.forEach(u => alive.add(u.id));
        const count = b.members.filter(visible).length;
        if (!count) continue;
        g.save(); g.translate(coord(b.x), coord(b.z)); g.rotate(Math.PI / 4);
        g.fillStyle = b.color; g.fillRect(-6, -6, 12, 12);
        g.strokeStyle = "#dbf8ff"; g.strokeRect(-6, -6, 12, 12); g.restore();
        const el = item("base");
        el.style.setProperty("--flag", b.color);
        const name = document.createElement("span"), badge = document.createElement("b");
        name.textContent = b.key || "Unassigned"; badge.textContent = String(count);
        el.append(name, badge, document.createElement("i")); labels.set(b.key, el);
      }
      for (const [id, el] of bubbles) if (!alive.has(id)) { el.remove(); bubbles.delete(id); }
    },
    update(bases: Base[], markers: Map<string, Marker>, distance: number, selected: string | null,
           hover: string | null, point: (x: number, y: number) => Point, t: number) {
      count = 0; used.clear();
      const size = clamp(Math.min(width / 880, height / 690), .72, 1);
      for (const b of bases) {
        const el = labels.get(b.key);
        if (!el) continue;
        const p = project(b, 4.65 * b.scale);
        const r = (width <= 600 ? 60 : 37 + Math.min(20, (b.key || "Unassigned").length) * 3.8) * size;
        const padding = clamp((distance - 28) / 27, 0, 1) * height * .68 * b.radius / distance;
        const y = Math.max(Math.min(p.y, height * .145), p.y - padding);
        const hide = p.behind || y < 0 || y > height + 50 || collision(p.x, y, r);
        display(el, p.x, y - 5, size, hide ? 0 : 1);
        if (!hide) {
          reserve(p.x, y, r);
          const end = project(b, 3.2 * b.scale).y;
          el.style.setProperty("--leader", `${Math.round(Math.max(0, end - y) / size)}px`);
        }
      }
      let activeBars = 0;
      function show(m: Marker, active: boolean) {
        if (!m.visible || used.has(m.unit.id) || (!active && m.unit.state === "stopped")) return;
        const p = project(m, m.altitude + (active ? .91 : .59) * m.size);
        if (p.behind || p.x < -50 || p.x > width + 50 || p.y > height + 50) return;
        const worldPixels = height * 1.54 / camera.position.distanceTo(temp.set(m.x, 0, m.z));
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
      if (distance < height * .27) for (const m of markers.values()) show(m, false);
      for (const [id, el] of bubbles) if (!used.has(id)) el.style.opacity = "0";
      for (let i = activeBars; i < bars.length; i++) bars[i].style.opacity = "0";
      minimap(markers.values(), point, t);
    },
    dispose() { overlay.remove(); },
  };
}
