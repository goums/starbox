import {
  DirectionalLight, HemisphereLight, type Raycaster, Scene, Sphere,
  Vector3, WebGLRenderer,
} from "three";
import type { ProviderId, Unit } from "../types";
import type { FactionField } from "../factions";
import type { BattlefieldOptions } from "./Battlefield.contract";
import { actor, type Actor, createArmy } from "./army";
import { backdrop } from "./backdrop";
import { createCamera } from "./camera";
import { createCombat } from "./combat";
import { createHud } from "./hud";
import { insignia } from "./insignia";
import { corner, layout, tier } from "./layout";
import { createSpace } from "./space";
import { postfx } from "./postfx";

export type { Battlefield, BattlefieldOptions } from "./Battlefield.contract";

export function createBattlefield(opts: BattlefieldOptions): FactionField {
  const { container } = opts;
  const renderer = new WebGLRenderer({ powerPreference: "high-performance" });
  const canvas = renderer.domElement;
  canvas.className = "rts-field";
  canvas.style.cssText = "display:block;position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab";
  container.append(canvas);
  const scene = new Scene();
  const sun = new DirectionalLight("#fff5e7", 2.86);
  const fill = new DirectionalLight("#77b9ff", 1.07);
  const rim = new DirectionalLight("#ffb375", 1.28);
  sun.position.set(9, 12, 3); fill.position.set(-8, 2, 1); rim.position.set(2, 1, -7);
  const sky = backdrop(renderer);
  scene.add(sun, fill, rim, sky.group, new HemisphereLight("#cbdcff", "#767eb7", .89));
  const army = createArmy();
  scene.add(army.group);
  const actors = new Map<string, Actor>();
  let map = layout([]), space: ReturnType<typeof createSpace> | undefined, signature = "";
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
      sphere.center.set(a.x, a.center, a.z);
      sphere.radius = Math.max(.93 * a.size, sphere.center.distanceTo(ray.ray.origin) * .0059);
      if (ray.ray.intersectSphere(sphere, hit)) {
        const d = hit.distanceToSquared(ray.ray.origin);
        if (d < nearest) { nearest = d; found = a; }
      }
    }
    if (twice) {
      if (found) focus(found.unit.id);
      else {
        ray.ray.at(-ray.ray.origin.y / ray.ray.direction.y, hit);
        for (const b of map.bases) {
          const dx = Math.abs(hit.x - b.x), dz = Math.abs(hit.z - b.z);
          if (dx < b.halfWidth && dz < b.radius && dx + dz < b.halfWidth + b.radius * (1 - corner)) {
            focus(b.key); break;
          }
        }
      }
    } else if (click) {
      selected = found?.unit.id ?? null;
      if (found) opts.onUnitClick(found.unit);
      opts.onSelect(found?.unit ?? null);
    } else setHover(found);
  }
  const rig = createCamera(canvas, pick, setHover);
  const combat = createCombat(actors, shown, army.fx, rig.camera);
  const marks = insignia();
  const hud = createHud(container, rig.camera, rig.moveTo, marks);
  const effects = postfx(renderer, scene, rig.camera);
  function focus(id: string) {
    if (!id) return rig.home();
    const a = actors.get(id);
    if (a && !a.death) {
      rig.track(a, Math.max(10, 11.8 * a.size / Math.min(1, rig.camera.aspect * 1.3)));
      return;
    }
    const target = map.bases.find(b => b.key === id);
    if (target) {
      const side = Math.abs(Math.sin(rig.yaw)), front = Math.abs(Math.cos(rig.yaw));
      const z = front * target.radius + side * target.halfWidth, x = front * target.halfWidth + side * target.radius;
      rig.moveTo(target, Math.max(4.65 * z, 4.9 * x / rig.camera.aspect + .6 * z));
    }
  }
  function resize() {
    const w = Math.max(container.clientWidth, 1), h = Math.max(container.clientHeight, 1);
    const reflow = (rig.camera.aspect < 1) !== (w < h) && !!space;
    effects.resize(w, h);
    rig.resize(w, h); hud.resize(w, h);
    if (reflow) setUnits(map.bases.flatMap(b => b.members));
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  function setUnits(units: Unit[]) {
    const first = !space;
    const nextMap = layout(units, rig.camera.aspect < 1);
    const next = JSON.stringify(nextMap.bases.map(b => [b.key, b.x, b.z, b.radius, b.color, b.scale]));
    if (next !== signature) {
      signature = next;
      if (space) space.setMap(nextMap);
      else { space = createSpace(nextMap, marks); scene.add(space.group); }
      map = nextMap;
      rig.fit(map, first);
    } else {
      map.bases.forEach((base, i) => {
        base.members = nextMap.bases[i].members;
        base.slots = nextMap.bases[i].slots;
        base.running = nextMap.bases[i].running;
      });
    }
    const alive = new Set<string>();
    let index = 0;
    for (const base of map.bases) {
      for (const u of base.members) {
        const slot = base.slots.get(u.id)!;
        const a = actors.get(u.id);
        if (a) {
          if (!a.flight) a.slot = slot;
          a.port = base; a.unit = u; a.goal = tier(u); a.death = 0;
        } else actors.set(u.id, actor(u, base, slot, first ? .91 * index++ / units.length : 0));
        alive.add(u.id);
      }
    }
    for (const [id, a] of actors) if (!alive.has(id) && !a.death) a.death = .001;
    if (selected && !alive.has(selected)) selected = null;
    if (hover && !alive.has(hover)) setHover();
    hud.setBases(map, shown);
    combat.check();
  }
  let frame = 0, last = 0, t = 0;
  const stats = { frames: 0, cpu: 0, submit: 0, calls: 0, triangles: 0, quality: 0 };
  if (import.meta.env.DEV) Object.assign(canvas, { stats, moveTo: rig.moveTo });
  function render(ms: number) {
    if (document.hidden) return;
    const started = import.meta.env.DEV ? performance.now() : 0;
    const dt = last ? Math.min(.42, Math.max(0, (ms - last) / 1000)) : .016;
    last = ms; t += dt;
    if (!space) setUnits([]);
    space!.update(t, dt);
    combat.update(dt);
    army.update(actors, dt, t, selected, hover, shown, rig.yaw, combat.draw);
    const distance = rig.update(dt);
    sky.update(t, rig.x, rig.z, rig.yaw, rig.camera.aspect, effects.level);
    hud.update(map.bases, actors, distance, selected, hover, rig.worldPoint, t);
    const submitting = import.meta.env.DEV ? performance.now() : 0;
    effects.render(dt);
    if (import.meta.env.DEV) {
      stats.frames++; stats.cpu += submitting - started; stats.submit += performance.now() - submitting;
      stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
      stats.quality = effects.level;
    }
    frame = requestAnimationFrame(render);
  }
  function visibility() {
    cancelAnimationFrame(frame); last = 0;
    if (!document.hidden) frame = requestAnimationFrame(render);
    else combat.check(true);
  }
  document.addEventListener("visibilitychange", visibility);
  visibility();
  return {
    setUnits, focus, playCombat: combat.play,
    select(id) { selected = id; },
    setProviderFilter(visible) {
      filter = visible;
      combat.check();
      if (hover && !shown(actors.get(hover)!.unit)) setHover();
      hud.setBases(map, shown);
    },
    dispose() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visibility);
      observer.disconnect();
      combat.dispose(); rig.dispose(); hud.dispose(); army.dispose(); space?.dispose(); marks.dispose(); sky.dispose(); effects.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
