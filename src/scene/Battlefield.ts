import {
  Color, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, type Raycaster, Scene, Sphere,
  Vector3, WebGLRenderer,
} from "three";
import type { ProviderId, Unit } from "../types";
import type { Battlefield, BattlefieldOptions } from "./Battlefield.contract";
import { actor, type Actor, createArmy } from "./army";
import { createCamera } from "./camera";
import { createHud } from "./hud";
import { layout, tier } from "./layout";
import { terrain } from "./terrain";

export type { Battlefield, BattlefieldOptions } from "./Battlefield.contract";

export function createBattlefield(opts: BattlefieldOptions): Battlefield {
  const { container } = opts;
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.className = "rts-field";
  canvas.style.cssText = "display:block;position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab";
  container.append(canvas);
  const scene = new Scene();
  const haze = new Fog("#b0e5db", 58, 175);
  scene.background = new Color("#9ddde5");
  scene.fog = haze;
  const sun = new DirectionalLight("#fff1cc", 2.13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.00021;
  sun.shadow.normalBias = .035;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target, new HemisphereLight("#fffaff", "#a2a5c5", 1.69));
  const army = createArmy();
  scene.add(army.group);
  const actors = new Map<string, Actor>();
  let map = layout([]), land: ReturnType<typeof terrain> | undefined, signature = "";
  let filter: Set<ProviderId> | null = null;
  let selected: string | null = null, hover: string | null = null;
  const shown = (u: Unit) => !filter || filter.has(u.provider);
  const sphere = new Sphere(), hit = new Vector3();
  function setHover(a?: Actor) {
    const id = a?.unit.id ?? null;
    canvas.style.cursor = id ? "pointer" : "grab";
    if (id === hover) return;
    hover = id;
    opts.onHover?.(a?.unit ?? null);
  }
  function pick(ray: Raycaster, click: boolean, twice: boolean) {
    let nearest = Infinity, found: Actor | undefined;
    for (const a of actors.values()) {
      if (!a.visible) continue;
      sphere.center.set(a.x, a.altitude * .48, a.z);
      sphere.radius = Math.max(.87 * a.size, sphere.center.distanceTo(ray.ray.origin) * .0059);
      if (ray.ray.intersectSphere(sphere, hit)) {
        const d = hit.distanceToSquared(ray.ray.origin);
        if (d < nearest) { nearest = d; found = a; }
      }
    }
    if (twice) {
      if (found) focus(found.unit.id);
      else {
        for (const b of map.bases) {
          sphere.center.set(b.x, 1, b.z); sphere.radius = b.radius;
          if (ray.ray.intersectsSphere(sphere)) { focus(b.key || "Unassigned"); break; }
        }
      }
    } else if (click) {
      selected = found?.unit.id ?? null;
      if (found) opts.onUnitClick(found.unit);
      opts.onSelect(found?.unit ?? null);
    } else setHover(found);
  }
  const rig = createCamera(canvas, pick, setHover);
  const hud = createHud(container, rig.camera, rig.moveTo);
  function focus(id: string) {
    if (!id) return rig.home();
    const a = actors.get(id);
    if (a && !a.death) {
      rig.moveTo({ x: a.home.x, z: a.home.z - a.size * .59 }, Math.max(12, 9 + a.size * 4.61));
      return;
    }
    const base = map.bases.find(b => (b.key || "Unassigned") === id);
    if (base) rig.moveTo(base, Math.max(20, 3.6 * base.radius / Math.min(1, rig.camera.aspect)));
  }
  function resize() {
    const w = Math.max(container.clientWidth, 1), h = Math.max(container.clientHeight, 1);
    renderer.setSize(w, h, false);
    rig.resize(w, h); hud.resize(w, h);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  function setUnits(units: Unit[]) {
    const first = !map.bases.length;
    map = layout(units);
    const next = JSON.stringify(map.bases.map(b => [b.key, b.x, b.z, b.radius, b.color]));
    if (next !== signature) {
      signature = next;
      if (land) { scene.remove(land.group); land.dispose(); }
      land = terrain(map);
      scene.add(land.group);
      const r = Math.hypot(map.width, map.depth) + 6;
      hud.setMap(land.canvas, land.range, r);
      sun.position.set(-r * .92, r * 1.49, r * .12);
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: .1, far: 4 * r });
      sun.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      rig.fit(map, first);
    }
    const alive = new Set<string>();
    let index = 0;
    for (const base of map.bases) {
      for (const u of base.members) {
        const slot = base.slots.get(u.id)!;
        const home = { x: base.x + slot.x, z: base.z + slot.z };
        const a = actors.get(u.id);
        if (a) {
          a.home = home; a.unit = u; a.goal = tier(u); a.death = 0;
        } else actors.set(u.id, actor(u, home, first ? .91 * index++ / units.length : 0));
        alive.add(u.id);
      }
    }
    for (const [id, a] of actors) if (!alive.has(id) && !a.death) a.death = .001;
    if (selected && !alive.has(selected)) selected = null;
    if (hover && !alive.has(hover)) setHover();
    hud.setBases(map.bases, shown);
  }
  let frame = 0, last = 0, t = 0;
  function render(ms: number) {
    if (document.hidden) return;
    const dt = last ? Math.min(.42, Math.max(0, (ms - last) / 1000)) : .016;
    last = ms; t += dt;
    if (!land) setUnits([]);
    const distance = rig.update(dt);
    haze.near = distance * 1.09 + 5;
    haze.far = distance * 1.7 + 40;
    const forward = rig.camera.getWorldDirection(hit);
    army.update(actors, dt, t, selected, hover, shown, Math.max(map.width, map.depth) + 4,
      Math.atan2(-forward.x, -forward.z));
    renderer.render(scene, rig.camera);
    hud.update(map.bases, actors, distance, selected, hover, rig.worldPoint);
    frame = requestAnimationFrame(render);
  }
  function visibility() {
    cancelAnimationFrame(frame); last = 0;
    if (!document.hidden) frame = requestAnimationFrame(render);
  }
  document.addEventListener("visibilitychange", visibility);
  visibility();
  return {
    setUnits, focus,
    select(id) { selected = id; },
    setProviderFilter(visible) {
      filter = visible;
      if (hover && !shown(actors.get(hover)!.unit)) setHover();
      hud.setBases(map.bases, shown);
    },
    dispose() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      observer.disconnect();
      rig.dispose(); hud.dispose(); army.dispose(); land?.dispose(); sun.shadow.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
