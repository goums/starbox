import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage,
  Euler, Group, InstancedMesh, Material, Matrix4, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry,
  NormalBlending, PlaneGeometry, Quaternion, RingGeometry, Vector3,
} from "three";
import type { ProviderId, Unit } from "../types";
import { clamp, hash, type Point, random, tau, tier } from "./layout";
import { model } from "./models";
import type { Marker } from "./hud";

const euler = new Euler(), pos = new Vector3(), quat = new Quaternion(), scale = new Vector3();
const matrix = new Matrix4(), tone = new Color();
const white = new Color(), shadow = new Color("#a8adbc"), ghost = new Color("#fcfcff");
const tauHalf = Math.PI;

export interface Actor extends Marker {
  home: Point;
  phase: number;
  angle: number;
  age: number;
  death: number;
  sleeping: number;
  speed: number;
  goal: number;
  build: number;
}
export function actor(unit: Unit, home: Point, delay: number): Actor {
  const phase = random(hash(unit.id))() * tau;
  return {
    ...home, home, unit, phase, angle: Math.sin(phase * 7) * 1.24, age: -delay, death: 0,
    sleeping: 0, size: tier(unit), goal: tier(unit), visible: false, speed: 0, altitude: 0, build: 1,
  };
}
function decal(type: "ring" | "shadow" | "portal") {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (type === "shadow") {
    grad.addColorStop(0, "#130b13c9"); grad.addColorStop(.61, "#1a0d1a69"); grad.addColorStop(1, "#1a0d1a00");
  } else {
    grad.addColorStop(0, "#ffffff00"); grad.addColorStop(.75, "#ffffff22");
    grad.addColorStop(.81, "#ffffff5e"); grad.addColorStop(.819, "#ffffffff");
    grad.addColorStop(.848, "#ffffffff"); grad.addColorStop(.86, "#ffffff67"); grad.addColorStop(1, "#ffffff00");
  }
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  if (type === "ring") {
    ctx.fillStyle = "#ffffff";
    ctx.translate(64, 64);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(tau / 4); ctx.beginPath(); ctx.moveTo(0, 43); ctx.lineTo(-8, 60); ctx.lineTo(8, 60); ctx.fill();
    }
  }
  return new CanvasTexture(c);
}

export function createArmy() {
  const group = new Group();
  const batches: { start(): void; finish(): void; dispose(): void }[] = [];
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const maps = [decal("shadow"), decal("ring"), decal("portal")];
  const basic = new MeshBasicMaterial({ side: DoubleSide });
  const emissive = new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: .27 });
  const materials = new Set<Material>();
  function batch(geo: BufferGeometry, mat: Material, initial = 16, lit = false) {
    const make = (n: number) => {
      const mesh = new InstancedMesh(geo, mat, n);
      mesh.count = 0; mesh.receiveShadow = lit;
      mesh.setColorAt(0, white); mesh.instanceColor!.setUsage(DynamicDrawUsage);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    materials.add(mat);
    let mesh = make(initial);
    const result = {
      start() { mesh.count = 0; },
      add(color: Color | string, x: number, y: number, z: number, w: number, h = w, d = w,
          rx = 0, ry = 0, rz = 0) {
        if (mesh.count === mesh.instanceMatrix.count) {
          const before = mesh;
          mesh = make(before.count * 2);
          mesh.instanceMatrix.array.set(before.instanceMatrix.array);
          mesh.instanceColor!.array.set(before.instanceColor!.array);
          mesh.count = before.count;
          group.remove(before); before.dispose();
        }
        matrix.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz, "YXZ")), scale.set(w, h, d));
        mesh.setColorAt(mesh.count, typeof color === "string" ? tone.set(color) : color);
        mesh.setMatrixAt(mesh.count++, matrix);
      },
      finish() {
        mesh.visible = !!mesh.count;
        if (mesh.visible) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
      },
      dispose() { geo.dispose(); mesh.dispose(); },
    };
    batches.push(result);
    return result;
  }
  const planes = maps.map((map, i) => batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: i === 2 ? AdditiveBlending : NormalBlending }), i ? 12 : 192));
  const [shade, selection, portal] = planes;
  const sparkle = batch(new OctahedronGeometry(.5), basic, 512);
  const crown = batch(new RingGeometry(.945, 1, 40).rotateX(-Math.PI / 2), basic, 96);
  const beam = batch(new CylinderGeometry(.58, .41, 1, 10), emissive, 32);
  const smoke = batch(new OctahedronGeometry(.5), new MeshLambertMaterial({ flatShading: true }), 96);
  const messengers = new Map<ProviderId, ReturnType<typeof prepare>>();
  function prepare(id: ProviderId) {
    const detail = model(id);
    return { ...detail, body: batch(detail.body, material, 16, true), moving: batch(detail.moving, material, 16, true) };
  }
  const rnd = random(77);
  const dust = Array.from({ length: 150 }, () => ({ x: rnd() * 2 - 1, z: rnd() * 2 - 1, phase: rnd() * tau }));
  function draw(a: Actor, dt: number, t: number, selected: boolean, hover: boolean, cameraYaw: number) {
    if (!messengers.has(a.unit.provider)) messengers.set(a.unit.provider, prepare(a.unit.provider));
    const m = messengers.get(a.unit.provider)!;
    const p = a.phase, state = a.unit.state;
    const asleep = state === "sleeping" || state === "stopped" || state === "stopping";
    const deploying = state === "deploying", running = state === "running";
    const blend = 1 - Math.exp(-dt * 6);
    a.sleeping += (Number(asleep) - a.sleeping) * blend;
    a.build += ((deploying ? .74 : 1) - a.build) * blend;
    a.size += (a.goal - a.size) * blend;
    const clock = t * .42 + p * 5;
    const roam = running && !a.death ? .45 : 0;
    const dx = a.home.x + Math.cos(clock * 1.28) * roam - a.x, dz = a.home.z + Math.sin(clock) * roam - a.z;
    const dist = Math.hypot(dx, dz), step = Math.min(dist, dt * Math.min(12, 1.3 + dist));
    if (dist > .039) {
      a.x += dx * step / dist; a.z += dz * step / dist;
      if (dist > .52 || running && !selected && Math.sin(t * .66 + p * 2) > .51) {
        const diff = Math.atan2(dx, dz) - a.angle;
        a.angle += Math.atan2(Math.sin(diff), Math.cos(diff)) * blend * .52;
      }
    }
    if (selected && dist <= .52) {
      const face = cameraYaw + (a.unit.provider === "boat" ? .61 : -.27) - a.angle;
      a.angle += Math.atan2(Math.sin(face), Math.cos(face)) * blend;
    }
    a.speed += (Math.min(1, dist * 1.8) - a.speed) * blend;
    const land = clamp(a.age / .54, 0, 1), gone = a.death;
    const fall = (1 - land) ** 2 * 5.5;
    const born = .18 + .82 * land + Math.sin(land * Math.PI) * .47;
    const bob = Math.sin(t * 2.4 + p), walk = Math.sin(t * 12 + p);
    const hoverer = ["celesto", "orble", "runcloud"].includes(a.unit.provider);
    const x = a.x, z = a.z, raw = a.size * a.build, s = raw * born * (1 - gone ** 2) * (selected ? 1.05 + .038 * bob : 1);
    const y = .035 + fall + gone * gone * 6 + s * ((hoverer ? .115 + .11 * bob : .013 + .013 * bob) +
      Math.abs(walk) * .131 * a.speed + .16 * a.sleeping);
    const h = s * (1 + bob * .026 + Math.sin(t * 7 + p) * (deploying ? .078 : .014) - a.sleeping * .16);
    const tilt = a.sleeping * .83 + walk * .083 * a.speed;
    const color = ghost.copy(white).lerp(shadow, a.sleeping);
    m.body.add(color, x, y, z, s, h, s, 0, a.angle, tilt);
    m.moving.add(color, x, y + s * (bob + 1) * .046, z, s, h, s, 0, a.angle +
      (m.orbit ? t * 1.62 + p : Math.sin(t * 3 + p) * (a.unit.provider === "lizard" ? .44 : .064)), tilt + .047 * bob);
    a.altitude = y + m.height * h * (1 - a.sleeping * .21);
    shade.add(white, x + .14 * s, .023, z, 2.68 * s, 1, 2.23 * s);
    if (raw > 1.28) {
      crown.add("#ffd459", x, .037, z, s * 1.02);
      const n = raw >= 2.43 ? 3 : raw >= 1.8 ? 2 : 1;
      for (let i = 0; i < n; i++) sparkle.add("#ffef8e", x + (i - (n - 1) / 2) * s * .26, .09, z + s, s * .24, s * .14, s * .25);
    }
    if (selected || hover) selection.add(selected ? "#91ff4d" : "#fff8c1", x, .065, z, (2.92 + bob * .14) * s);
    if (a.unit.provider === "orble") portal.add("#4afff4", x, .039, z, s * (2.54 + .25 * bob));
    if (a.age < 1.08 || gone) {
      const f = gone || a.age / 1.08;
      const tint = gone ? "#8dfaff" : "#fff288";
      portal.add(tint, x, .08, z, raw * 3.7 * Math.sin(f * tauHalf));
      if (gone) beam.add(tint, x, 4.5, z, raw * 2.6 * Math.sin(f * tauHalf), 9, raw * 2.6 * Math.sin(f * tauHalf));
      for (let i = 0; i < 8; i++) {
        const r = raw * (.25 + f * 1.37), size = raw * Math.sin(f * tauHalf) * .45;
        const px = x + Math.sin(i * .785 + p) * r, pz = z + Math.cos(i * .785 + p) * r;
        smoke.add(gone ? tint : "#efcb8d", px, gone ? f * (i % 4 + 2) : .26 + f * .34, pz, size);
      }
    }
    if (running || deploying || state === "error") {
      const n = deploying ? 5 : running ? 1 : 4;
      for (let i = 0; i < n; i++) {
        const f = (t * (running ? .55 : .86) + p + i / n) % 1;
        const px = x + s * Math.cos(i * 2.73 + p) * .7, pz = z + s * Math.sin(i * 2.73 + p) * .7;
        const size = Math.sin(f * tauHalf) * s;
        if (state === "error") smoke.add(i % 2 ? "#5e4852" : "#3d3240", px, y + s * (1 + f * 2.12), pz, size * .55);
        else sparkle.add(deploying ? "#ffee72" : "#fdffaf", px, y + s * (.58 + f * 1.47), pz, size * .14, size * .29, size * .14);
      }
    }
  }
  return {
    group,
    update(actors: Map<string, Actor>, dt: number, t: number, selected: string | null, hover: string | null,
           shown: (u: Unit) => boolean, reach: number, cameraYaw: number) {
      for (const batch of batches) batch.start();
      for (const [id, a] of actors) {
        a.age += dt;
        if (a.death) a.death += dt * 1.16;
        if (a.death >= 1) { actors.delete(id); continue; }
        a.visible = a.age >= 0 && !a.death && shown(a.unit);
        if (a.visible || a.death && shown(a.unit)) draw(a, dt, t, selected === id, hover === id, cameraYaw);
      }
      for (const p of dust) {
        const size = .048 + .036 * Math.sin(t * 1.7 + p.phase);
        sparkle.add("#fff4a5", p.x * reach + Math.sin(t * .35 + p.phase), 1.73 + Math.sin(t * .63 + p.phase) * 1.39,
          p.z * reach + Math.cos(t * .29 + p.phase), size);
      }
      for (const batch of batches) batch.finish();
    },
    dispose() {
      for (const b of batches) b.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of maps) tex.dispose();
    },
  };
}
