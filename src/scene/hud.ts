import { type PerspectiveCamera, Vector3 } from "three";
import type { Unit, UnitState } from "../types";
import { type Base, type Point, clamp, colors, tau } from "./layout";

const stateColors: Record<UnitState, string> = {
  running: "#74f06e", sleeping: "#b8c5de", error: "#ff6756", deploying: "#69c6ff",
  stopping: "#ffc872", stopped: "#abb1bf",
};
const icons: Record<UnitState, string> = {
  running: "⚙", sleeping: "Zᶻ", error: "!", deploying: "⚒", stopping: "◷", stopped: "■",
};
const css = `
.rts-hud { position:absolute; inset:0; pointer-events:none; overflow:hidden; user-select:none;
  background:radial-gradient(ellipse at 50% 46%, transparent 54%, #172d483b 98%, #12213854); }
.rts-base,.rts-bubble,.rts-bar { position:absolute; left:0; top:0; box-sizing:border-box; white-space:nowrap;
  display:flex; align-items:center; color:#fff4cd; line-height:1; transform-origin:bottom center;
  transition:opacity .15s; text-shadow:0 1px 2px #181225; }
.rts-base { padding:5px 7px 5px 9px; gap:8px; border:1px solid #f8d888; border-radius:5px;
  background:linear-gradient(#343241f7,#1a1724f7); box-shadow:0 0 0 2px #201927,0 4px 5px #23142066,inset 0 1px #fff2;
  font:bold 15px/1.2 Georgia,serif; letter-spacing:.2px; }
.rts-base:before { content:""; width:10px; height:14px; background:var(--flag); clip-path:polygon(0 0,100% 0,100% 100%,50% 72%,0 100%); }
.rts-base:after,.rts-bubble:after { content:""; position:absolute; bottom:-7px; left:calc(50% - 6px);
  width:12px; height:7px; clip-path:polygon(0 0,100% 0,50% 100%); background:#f8d888; }
.rts-base b { color:#ffdc83; font:700 12px/16px system-ui,sans-serif; border-left:1px solid #ab8e56; padding-left:7px; }
.rts-base span { max-width:184px; overflow:hidden; text-overflow:ellipsis; }
.rts-bubble { gap:6px; padding:5px 9px 5px 6px; background:#171c2af2; border:1px solid var(--state); border-radius:8px;
  color:#fffcf5; box-shadow:0 2px 5px #241f2580; font:600 12px/1.22 system-ui,sans-serif; }
.rts-bubble:after { background:var(--state); }
.rts-bubble b { display:grid; place-items:center; min-width:17px; height:17px; font:900 14px/1 sans-serif; color:var(--state); }
.rts-bubble[data-state=error] b { border-radius:50%; background:#e53e31; color:white; }
.rts-bubble[data-state=sleeping] b { font-size:12px; letter-spacing:-1px; }
.rts-bubble.rts-small { width:19px; height:19px; padding:0; display:grid; place-items:center; border-radius:50%; }
.rts-bubble.rts-small:after,.rts-bubble.rts-small:before,.rts-bubble.rts-small span { display:none; }
.rts-bubble.rts-small[data-state=sleeping] { background:none; border:0; box-shadow:none; }
.rts-bubble.rts-small[data-state=sleeping] b { color:white; font-size:15px; text-shadow:0 1px 2px #1a163f,1px 1px #312a62,-1px -1px #312a62; animation:rts-zzz 2.6s ease-in-out infinite; }
@keyframes rts-zzz { 50% { transform:translate(3px,-4px); opacity:.76; } }
.rts-bubble[data-state=deploying] { padding-bottom:8px; }
.rts-bubble[data-state=deploying]:before { content:""; position:absolute; bottom:3px; left:8px; right:8px;
  height:2px; background:linear-gradient(90deg,#23598b,#90deff,#23598b); background-size:160%; animation:rts-work 1.5s linear infinite; }
@keyframes rts-work { to { background-position:260% 0 } }
.rts-bar { height:7px; width:48px; border-radius:3px; border:2px solid #241f2a; background:var(--state); box-shadow:0 1px 3px #0006; }
.rts-minimap { box-sizing:border-box; position:absolute; bottom:18px; left:18px; pointer-events:auto; cursor:crosshair; touch-action:none;
  background:#24384a; width:clamp(106px,14vw,188px); aspect-ratio:1; border-radius:50%; border:4px solid #392c27;
  box-shadow:0 0 0 2px #deb357,0 0 0 4px #231c29,0 6px 12px #1717259c; }
@media(max-width:600px) { .rts-minimap { bottom:13px; left:13px } }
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
  mini.setAttribute("aria-label", "Minimap — click to move camera");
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
  const project = (p: Point, y: number) => {
    temp.set(p.x, y, p.z).project(camera);
    return { x: (temp.x + 1) * width * .5, y: (1 - temp.y) * height * .5, behind: temp.z > 1 };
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
    const text = u.state + (u.command ? ": " + shorten(u.command, 28) : "");
    if (el.lastElementChild!.textContent !== text) {
      el.lastElementChild!.textContent = text;
      el.firstElementChild!.textContent = icons[u.state];
      el.dataset.state = u.state;
      el.style.setProperty("--state", stateColors[u.state]);
    }
    return el;
  }
  function minimap(markers: Iterable<Marker>, point: (x: number, y: number) => Point) {
    ctx.drawImage(chart, 0, 0);
    const coord = (v: number) => (v / span + .5) * 384;
    for (const m of markers) {
      if (!m.visible) continue;
      ctx.fillStyle = colors[m.unit.provider];
      ctx.strokeStyle = "#201d27d9"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(coord(m.x), coord(m.z), 3.7 + m.size * .88, 0, tau);
      ctx.stroke(); ctx.fill();
    }
    ctx.beginPath();
    for (const [x, y] of [[0, 0], [width, 0], [width, height], [0, height]]) {
      const p = point(x, y);
      ctx.lineTo(coord(p.x), coord(p.z));
    }
    ctx.closePath(); ctx.fillStyle = "#ffffea18"; ctx.fill();
    ctx.strokeStyle = "#fff5be"; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = "#eec974"; ctx.beginPath(); ctx.arc(192, 192, 189, 0, tau); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(170, 1); ctx.lineTo(214, 1); ctx.lineTo(192, 47); ctx.closePath();
    ctx.fillStyle = "#35262a"; ctx.fill(); ctx.stroke();
    ctx.font = "bold 22px Georgia"; ctx.fillStyle = "#fff0b8"; ctx.textAlign = "center"; ctx.fillText("N", 192, 24);
  }
  return {
    resize(w: number, h: number) { width = w; height = h; },
    setMap(canvas: HTMLCanvasElement, range: number, reach: number) {
      span = reach * 2;
      const g = chart.getContext("2d")!;
      const pixels = 384 * range * 2 / span;
      g.fillStyle = "#28616d"; g.fillRect(0, 0, 384, 384);
      g.drawImage(canvas, 192 - pixels / 2, 192 - pixels / 2, pixels, pixels);
      g.fillStyle = "#11233261"; g.fillRect(0, 0, 384, 384);
    },
    setBases(bases: Base[], visible: (u: Unit) => boolean) {
      const alive = new Set<string>();
      for (const el of labels.values()) el.remove();
      labels.clear();
      for (const b of bases) {
        b.members.forEach(u => alive.add(u.id));
        const count = b.members.filter(visible).length;
        if (!count) continue;
        const el = item("base");
        el.style.setProperty("--flag", b.color);
        const name = document.createElement("span"), badge = document.createElement("b");
        name.textContent = b.key || "Unassigned"; badge.textContent = String(count);
        el.append(name, badge); labels.set(b.key, el);
      }
      for (const [id, el] of bubbles) if (!alive.has(id)) { el.remove(); bubbles.delete(id); }
    },
    update(bases: Base[], markers: Map<string, Marker>, distance: number, selected: string | null,
           hover: string | null, point: (x: number, y: number) => Point) {
      const rects: { x: number; y: number; r: number; h?: number }[] = [];
      const collision = (x: number, y: number, r: number) =>
        rects.some(p => Math.abs(x - p.x) < p.r + r + 4 && Math.abs(y - p.y) < (p.h ?? 33));
      const size = clamp(Math.min(width / 880, height / 690), .72, 1);
      for (const b of bases) {
        const el = labels.get(b.key);
        if (!el) continue;
        const p = project({ x: b.x, z: b.z - 2.4 }, b.key ? 6.2 : 3.94);
        const r = (37 + Math.min(11, (b.key || "Unassigned").length) * 3.8) * size;
        const hide = p.behind || collision(p.x, p.y, r);
        display(el, p.x, p.y - 5, size, hide ? 0 : 1);
        if (!hide) rects.push({ x: p.x, y: p.y, r });
      }
      const used = new Set<string>();
      let activeBars = 0;
      function show(m: Marker, active: boolean) {
        if (!m.visible || used.has(m.unit.id)) return;
        const p = project(m, m.altitude + .23 * m.size);
        if (p.behind || p.x < -50 || p.x > width + 50 || p.y > height + 50) return;
        const worldPixels = height * 1.69 / camera.position.distanceTo(temp.set(m.x, 0, m.z));
        const lod = clamp((worldPixels - 27) / 16, 0, 1);
        const small = !active && lod < .32;
        if (small && (m.unit.state === "running" || worldPixels < 8)) return;
        if (small) {
          const x = p.x + m.size * worldPixels * .45, y = p.y - 2;
          if (collision(x, y, 8)) return;
          const el = bubble(m.unit);
          el.classList.add("rts-small");
          el.style.zIndex = "0";
          display(el, x, y, .91);
          rects.push({ x, y, r: 8 }); used.add(m.unit.id);
          return;
        }
        const r = 49 + Math.min(28, m.unit.command?.length || 0) * 3.5;
        const y = Math.max(36, p.y - 9);
        if (!active && (p.y < 35 || collision(p.x, y, r))) return;
        const el = bubble(m.unit);
        el.classList.remove("rts-small");
        el.style.zIndex = active ? "3" : "0";
        const x = active ? clamp(p.x, Math.min(r, width / 2), Math.max(width - r, width / 2)) : p.x;
        display(el, x, y, active ? 1 : .88 + .12 * lod, active ? 1 : lod);
        rects.push({ x, y, r }); used.add(m.unit.id);
        if (active) {
          const foot = project(m, .02), bar = bars[activeBars++];
          const radius = worldPixels * m.size;
          rects.push({ x: foot.x, y: foot.y, r: radius, h: radius * 1.3 });
          bar.style.setProperty("--state", stateColors[m.unit.state]);
          display(bar, foot.x, foot.y + Math.max(13, radius * 1.23 + 7), clamp(radius / 63, .84, 1.4));
        }
      }
      for (const id of [selected, hover]) if (id && markers.has(id)) show(markers.get(id)!, true);
      if (distance < height * .27) for (const m of markers.values()) show(m, false);
      for (const [id, el] of bubbles) if (!used.has(id)) el.style.opacity = "0";
      for (let i = activeBars; i < bars.length; i++) bars[i].style.opacity = "0";
      minimap(markers.values(), point);
    },
    dispose() { overlay.remove(); },
  };
}
