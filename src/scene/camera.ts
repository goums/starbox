import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from "three";
import { clamp, type Layout, type Point } from "./layout";

const incline = 52 * Math.PI / 180;
const sine = Math.sin(incline), cosine = Math.cos(incline);
const ground = new Plane(new Vector3(0, 1, 0));
const lens = 33;
const fov = Math.tan(lens * Math.PI / 360);

export function createCamera(canvas: HTMLCanvasElement, pick: (ray: Raycaster, click: boolean, twice: boolean) => void,
                             leave: () => void) {
  const camera = new PerspectiveCamera(lens, 1, .15, 1400);
  const ndc = new Vector2(), ray = new Raycaster(), projected = new Vector3();
  let x = 0, z = 0, distance = 36, yaw = 0, tx = 0, tz = 0, td = 36, ty = 0;
  let overview = true, maxDistance = 100, bounds = 16, width = 1, height = 1;
  let world: Layout | undefined;
  const pointers = new Map<number, Vector2>();
  const keys = new Set<string>(), cursor = new Vector2(), start = new Vector2();
  let dragging = false, hovering = false;
  const events = new AbortController();
  const options = { signal: events.signal };
  function pose() {
    camera.position.set(x + distance * cosine * Math.sin(yaw), distance * sine, z + distance * cosine * Math.cos(yaw));
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
  }
  function getRay(px: number, py: number) {
    ray.setFromCamera(ndc.set(2 * px / width - 1, 1 - 2 * py / height), camera);
    return ray;
  }
  function worldPoint(px: number, py: number) {
    getRay(px, py).ray.intersectPlane(ground, projected);
    return { x: projected.x, z: projected.z };
  }
  function fit(map: Layout, snap = false) {
    world = map;
    bounds = Math.max(map.width, map.depth) + 7;
    const topInset = width > 900 ? clamp((920 - height) / 210, 0, 1) * .076 : 0;
    const target = map.depth * (.13 - topInset) - .64;
    const full = Math.max(20, (map.depth + 1.1) * sine / fov * 1.12 + map.depth * .25,
      (map.width + 1.5) / (camera.aspect * fov) * 1.04 + map.depth * .44);
    maxDistance = Math.max(full * 1.3, 41);
    if (!overview) return;
    tx = ty = 0; tz = target; td = full;
    if (snap) { x = tx; z = tz; distance = td; yaw = 0; pose(); }
  }
  function moveTo(p: Point, d?: number) {
    overview = false; tx = p.x; tz = p.z;
    if (d) td = clamp(d, 8, maxDistance);
  }
  function zoom(factor: number, px: number, py: number) {
    const hit = worldPoint(px, py);
    const next = clamp(td * factor, 8, maxDistance);
    tx += (hit.x - x) * (td - next) / distance;
    tz += (hit.z - z) * (td - next) / distance;
    td = next;
    overview = false;
  }
  function local(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return new Vector2(e.clientX - rect.left, e.clientY - rect.top);
  }
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    const p = local(e);
    zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? .037 : .00124), -.51, .51)), p.x, p.y);
  }, { ...options, passive: false });
  canvas.addEventListener("contextmenu", e => e.preventDefault(), options);
  canvas.addEventListener("pointerdown", e => {
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    if (pointers.size === 0) start.copy(p);
    pointers.set(e.pointerId, p);
    dragging = pointers.size > 1 || e.button !== 0;
    hovering = false;
  }, options);
  canvas.addEventListener("pointermove", e => {
    const p = local(e), old = pointers.get(e.pointerId);
    cursor.copy(p);
    if (!old) { hovering = e.pointerType !== "touch"; return; }
    if (!dragging && start.distanceTo(p) < 5) return;
    dragging = true;
    leave();
    canvas.style.cursor = "grabbing";
    const other = [...pointers.values()].find(a => a !== old);
    if (other) zoom(clamp(old.distanceTo(other) / Math.max(1, p.distanceTo(other)), .6, 1.6),
      (p.x + other.x) / 2, (p.y + other.y) / 2);
    const from = worldPoint(old.x, old.y), to = worldPoint(p.x, p.y);
    tx += (from.x - to.x) / pointers.size;
    tz += (from.z - to.z) / pointers.size;
    overview = false;
    old.copy(p);
  }, options);
  canvas.addEventListener("pointerup", e => {
    const p = local(e);
    if (pointers.has(e.pointerId) && !dragging && !e.button) pick(getRay(p.x, p.y), true, false);
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      dragging = false;
      canvas.style.cursor = "grab";
      cursor.copy(p);
      hovering = e.pointerType !== "touch";
    }
  }, options);
  canvas.addEventListener("pointercancel", e => {
    pointers.delete(e.pointerId); if (!pointers.size) dragging = false;
  }, options);
  canvas.addEventListener("pointerleave", () => { hovering = false; leave(); }, options);
  canvas.addEventListener("dblclick", e => { const p = local(e); pick(getRay(p.x, p.y), false, true); }, options);
  window.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey || (e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select,[contenteditable=true]"))) return;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"].includes(e.code)) {
      keys.add(e.code); e.preventDefault();
    }
    if (e.code === "Home" && world) { overview = true; fit(world); }
  }, options);
  window.addEventListener("keyup", e => keys.delete(e.code), options);
  window.addEventListener("blur", () => { keys.clear(); hovering = false; pointers.clear(); dragging = false; leave(); }, options);
  const key = (code: string, alt?: string) => Number(keys.has(code) || !!alt && keys.has(alt));
  return {
    camera, fit, moveTo, worldPoint,
    home() { overview = true; if (world) fit(world); },
    resize(w: number, h: number) {
      width = w; height = h; camera.aspect = w / h; camera.updateProjectionMatrix();
      if (world) fit(world, true);
    },
    update(dt: number) {
      const dx = key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft");
      const dz = key("KeyS", "ArrowDown") - key("KeyW", "ArrowUp");
      const spin = key("KeyE") - key("KeyQ");
      if (dx || dz || spin) {
        overview = false;
        const speed = dt * td * .52;
        tx += speed * (dx * Math.cos(yaw) + dz * Math.sin(yaw));
        tz += speed * (dz * Math.cos(yaw) - dx * Math.sin(yaw));
        ty += spin * dt * 1.55;
      }
      tx = clamp(tx, -bounds, bounds); tz = clamp(tz, -bounds, bounds);
      const alpha = 1 - Math.exp(-dt * (dragging ? 30 : 7.8));
      x += (tx - x) * alpha; z += (tz - z) * alpha; yaw += (ty - yaw) * alpha;
      distance += (td - distance) * alpha;
      pose();
      if (hovering && !dragging) pick(getRay(cursor.x, cursor.y), false, false);
      return distance;
    },
    dispose() { events.abort(); },
  };
}
