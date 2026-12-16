import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage,
  Euler, Group, InstancedMesh, Material, Matrix4, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry,
  PlaneGeometry, Quaternion, Vector3,
} from "three";
import type { ProviderId, Unit } from "../types";
import { type Base, berth, clamp, colors, hash, random, type Slot, tau, tier } from "./layout";
import { model } from "./models";
import type { Marker } from "./hud";

const euler = new Euler(), pos = new Vector3(), quat = new Quaternion(), scale = new Vector3();
const matrix = new Matrix4(), tone = new Color();
const white = new Color(), drive = new Color("#68eeff"), hazard = new Color("#ff291c");
const patrolPoint = { x: 0, z: 0, angle: 0 };
const slag = new Color("#332b2c"), ash = new Color("#545262"), char = new Color("#080405");

export interface Flight {
  x: number; y: number; z: number;
  mix: number; returning: boolean; pilot: boolean;
  roll: number; bank: number; pitch: number; lastY: number;
}

export interface Actor extends Marker {
  port: Base;
  slot: Slot;
  phase: number;
  angle: number;
  age: number;
  death: number;
  center: number;
  goal: number;
  flight?: Flight;
  pushX: number;
  pushZ: number;
  recoil: number;
}
export function actor(unit: Unit, port: Base, slot: Slot, delay: number): Actor {
  const phase = random(hash(unit.id))() * tau;
  return {
    x: port.x + slot.x, z: port.z + slot.z, port, slot, unit, phase, angle: 0, age: -delay, death: 0,
    size: tier(unit), goal: tier(unit), visible: false, altitude: 0, center: 0, pushX: 0, pushZ: 0, recoil: 0,
  };
}
function decal(type: "ring" | "halo" | "portal" | "berth") {
  const c = document.createElement("canvas"); c.width = c.height = type === "ring" ? 512 : 128;
  const ctx = c.getContext("2d")!;
  ctx.scale(c.width / 128, c.height / 128);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (type === "berth") {
    grad.addColorStop(0, "#000918ee"); grad.addColorStop(.54, "#010812ac"); grad.addColorStop(1, "#00091800");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "#d4e5f39c"; ctx.lineWidth = 2.5; ctx.translate(64, 64);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(tau / 4); ctx.beginPath(); ctx.moveTo(23, 45); ctx.lineTo(37, 45);
      ctx.lineTo(45, 37); ctx.lineTo(45, 23); ctx.stroke();
    }
    return new CanvasTexture(c);
  } else if (type === "halo") {
    grad.addColorStop(0, "#ffffffff"); grad.addColorStop(.37, "#ffffff63"); grad.addColorStop(1, "#ffffff00");
  } else {
    grad.addColorStop(0, "#ffffff00"); grad.addColorStop(.78, "#ffffff15");
    grad.addColorStop(.82, "#ffffff4e"); grad.addColorStop(.827, "#ffffffff");
    grad.addColorStop(.844, "#ffffffff"); grad.addColorStop(.853, "#ffffff48"); grad.addColorStop(1, "#ffffff00");
  }
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  if (type === "ring") {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.7;
    ctx.translate(64, 64);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(tau / 4); ctx.beginPath(); ctx.moveTo(29, 48); ctx.lineTo(48, 48); ctx.lineTo(48, 29); ctx.stroke();
    }
  }
  return new CanvasTexture(c);
}

export function createArmy() {
  const group = new Group();
  const batches: { start(): void; finish(): void; dispose(): void }[] = [];
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const glow = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying float hologram, fracture;\n" + shader.vertexShader.replace("#include <color_vertex>", `
      hologram = instanceColor.b;
      fracture = instanceColor.g * (position.x + .36 * position.z + .27 * position.y);
      vec3 hull = color.rgb;
      float luma = dot(hull, vec3(.22,.71,.07));
      vec3 cold = (.039 + luma*.16) * vec3(.74,.76,.89) + hull*.076;
      cold = mix(cold, vec3(.039,.018,.014), smoothstep(.04,.68,fracture));
      vec3 blueprint = (.25 + luma*.87) * vec3(.045,1.3,2.35);
      hull = mix(mix(hull,cold,instanceColor.g),blueprint,instanceColor.b);
      vColor = vec4(hull * instanceColor.r, 1.);
    `);
    shader.fragmentShader = "varying float hologram, fracture;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      if (fracture > .7 + .05*sin(fracture*18. + vViewPosition.y*16.)) discard;
      if (hologram > .5 && mod(gl_FragCoord.y, 5.) < 1.) discard;
    `);
  };
  glow.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `
      vColor = vec4(mix(color.rgb, vec3(1.,.024,.016), instanceColor.g) * instanceColor.r, 1.);
    `);
  };
  const maps = [decal("halo"), decal("ring"), decal("portal")];
  const basic = new MeshBasicMaterial({ side: DoubleSide });
  const emissive = new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: .38 });
  const materials = new Set<Material>([material, glow]);
  function batch(geo: BufferGeometry, mat: Material, initial = 16) {
    const make = (n: number) => {
      const mesh = new InstancedMesh(geo, mat, n);
      mesh.count = 0;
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
  const [halo, selection, portal] = maps.map((map, i) => batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: AdditiveBlending }), i ? 16 : 256));
  const pad = decal("berth");
  const parking = batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: pad, transparent: true, depthWrite: false }), 256);
  const spark = batch(new OctahedronGeometry(.5), basic, 384);
  const beam = batch(new CylinderGeometry(.5, .5, 1, 6), emissive, 64);
  const smoke = batch(new OctahedronGeometry(.5), new MeshLambertMaterial({ flatShading: true }), 96);
  const debris = batch(new BoxGeometry(), new MeshLambertMaterial(), 128);
  const scorch = batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: maps[0], transparent: true, depthWrite: false, opacity: .92 }), 64);
  const laser = batch(new CylinderGeometry(.5, .5, 1, 5),
    new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false }), 208);
  const ships = new Map<ProviderId, ReturnType<typeof prepare>>();
  function prepare(id: ProviderId) {
    const detail = model(id);
    const accent = new Color(colors[id]).lerp(drive, .47);
    return {
      ...detail, accent, body: batch(detail.body, material), moving: batch(detail.moving, material),
      glow: detail.glow && batch(detail.glow, glow),
    };
  }
  function draw(a: Actor, dt: number, t: number, selected: boolean, hover: boolean, yaw: number) {
    if (!ships.has(a.unit.provider)) ships.set(a.unit.provider, prepare(a.unit.provider));
    const m = ships.get(a.unit.provider)!;
    const p = a.phase, state = a.unit.state, { port, flight } = a;
    const slot = flight?.returning ? port.slots.get(a.unit.id) ?? a.slot : a.slot;
    const stopped = state === "stopped", asleep = state === "sleeping" || state === "stopping";
    const deploying = state === "deploying", running = state === "running", error = state === "error";
    const blend = 1 - Math.exp(-dt * 4.5);
    a.size += (a.goal - a.size) * blend;
    const patrol = slot.spin && !stopped ? berth(slot.turn + t * slot.spin, slot.distance, patrolPoint) : null;
    const bob = stopped ? 0 : Math.sin(t * 1.79 + p);
    const ease = a.age <= dt ? 1 : blend;
    let tx = port.x + (patrol ?? slot).x, tz = port.z + (patrol ?? slot).z;
    if (flight) {
      tx += (flight.x - tx) * flight.mix;
      tz += (flight.z - tz) * flight.mix;
    }
    const arrival = clamp(a.age / .48, 0, 1), departure = a.death;
    const warp = departure || 1 - arrival;
    const s = a.size * (1 - warp ** 2) * (selected ? 1 : .94);
    let y = stopped ? .23 * s : patrol ? 1.48 + bob * .2 : running ? .32 + bob * .08 : .15 + bob * .024;
    if (flight) y += (flight.y - y) * flight.mix;
    const dx = tx - a.x, dz = tz - a.z;
    const flying = flight?.pilot && flight.mix > .01;
    const heading = flying ? (Math.abs(dx) + Math.abs(dz) > .0001 ? Math.atan2(dx, dz) : a.angle)
      : selected ? yaw + .57 : patrol?.angle ?? (slot.x < 0 ? .36 : -.36);
    const diff = heading - a.angle, turnRate = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (flying) {
      const follow = 1 - Math.exp(-dt * 12);
      flight.bank += (clamp(-turnRate * .28 / Math.max(.001, dt), -.96, .96) - flight.bank) * follow;
      flight.pitch += (clamp(Math.atan2(flight.lastY - y, Math.hypot(dx, dz)), -.76, .76) - flight.pitch) * follow;
      flight.lastY = y;
    }
    a.angle += turnRate * (flying ? 1 : ease);
    a.x += dx * (flight ? 1 : ease);
    a.z += dz * (flight ? 1 : ease);
    const kick = a.recoil, shake = kick * Math.sin(19 * kick);
    const x = a.x + kick * a.pushX, z = a.z + kick * a.pushZ;
    a.recoil = Math.max(0, kick - dt * 2.85);
    const height = m.height * s;
    a.center = y + height * .48; a.altitude = y + height;
    const tilt = (stopped ? -.37 : flying ? flight.bank + flight.roll : patrol ? .13 + .092 * bob : .018 * bob) + shake * .36;
    const pitch = stopped ? .17 : flying ? flight.pitch : patrol ? .064 * bob : 0;
    const angle = a.angle + shake * .25;
    const flicker = .76 + .21 * Math.sin(29 * t + p) + .08 * Math.sin(63 * t);
    const pulse = .57 + .42 * Math.sin(6 * t + p);
    const brightness = (deploying ? flicker : asleep ? .67 : 1) + kick ** 3 * 3.6;
    const hull = tone.setRGB(brightness, Number(stopped), Number(deploying));
    const depth = s * (1 + 3.16 * warp);
    let mx = x, my = y, mz = z;
    if (flying) {
      pos.set(0, height * .48, 0).applyEuler(euler.set(pitch, angle, tilt, "YXZ"));
      mx -= pos.x; my = a.center - pos.y; mz -= pos.z;
    }
    m.body.add(hull, mx, my, mz, s, s, depth, pitch, angle, tilt);
    const turn = stopped || asleep ? 0 : m.orbit ? t * 1.16 + p : Math.sin(2.1 * t + p) * .052;
    if (!stopped || a.unit.provider !== "boat") m.moving.add(hull, mx, my, mz, s, s, depth, pitch, angle + turn, tilt);
    if (m.glow && !stopped) {
      const power = asleep ? .16 + .1 * bob : deploying ? 3.8 * flicker : error ? 6 * pulse : 3.6;
      m.glow.add(tone.setRGB(power, Number(error), 0), mx, my, mz, s, s, depth, pitch, angle, tilt);
    }
    if (stopped) {
      scorch.add(char, x, .065, z, s * 3.42);
      for (let i = 0; i < 5; i++) {
        const angle = p + i * 2.41, r = s * (1.02 + .09 * (i % 3)), w = s * (.098 + i * .023);
        debris.add(i % 2 ? ash : slag, x + r * Math.sin(angle), .11 + w * .4, z + r * Math.cos(angle),
          w * 1.37, w * .74, w, i, angle, p);
      }
    } else if (!patrol && !flight) parking.add(white, x, .055, z, s * 2.8);
    if (selected || hover) selection.add(selected ? drive : white, x, y - .02, z, s * (3.31 + bob * .09));
    if (warp > 0) {
      const flash = Math.sin(warp * Math.PI);
      const spread = (departure ? warp : arrival) * a.size;
      portal.add(tone.copy(drive).multiplyScalar(flash * 2), x, y, z, spread * 4.3);
      halo.add(tone.copy(drive).multiplyScalar(flash * 4), x, a.center, z, a.size * 3, 1, flash * 12, 0, a.angle);
      spark.add(white, x, a.center, z, s * .66 * flash, s * .66 * flash, flash * 7, 0, a.angle);
    }
    if (stopped || asleep && !flight) return;
    if (running || flight) {
      const rear = s * (flying ? 1.87 : 1.34);
      const dx = Math.sin(angle) * Math.cos(pitch), dz = Math.cos(angle) * Math.cos(pitch);
      const exhaust = flying ? a.center + rear * Math.sin(pitch) : y + s * .39;
      halo.add(tone.copy(m.accent).multiplyScalar(flying ? 1.45 : .64), x - rear * dx, exhaust, z - rear * dz,
        s * (flying ? .84 : .48), 1, s * ((flying ? 4.2 : 2.32) + .3 * bob), pitch, angle);
      spark.add(tone.copy(m.accent).multiplyScalar(1.7), x - rear * dx, exhaust, z - rear * dz,
        s * .084, s * .071, (flying ? 2.2 : .74) * s, pitch, angle, tilt);
      return;
    }
    if (deploying) {
      const dx = x - port.x, dz = z - port.z, dy = a.center - .87;
      const length = Math.hypot(dx, dz, dy);
      beam.add(drive, x - dx * .5, .87 + dy * .5, z - dz * .5, .062, length, .062,
        Math.acos(dy / length), Math.atan2(dx, dz));
      portal.add(drive, x, y + height * ((t * .67 + p) % 1), z, s * 2.42);
    } else {
      halo.add(tone.copy(hazard).multiplyScalar(2.4 * pulse), x, a.altitude, z, s * 1.8);
      spark.add(tone.copy(hazard).multiplyScalar(8 * pulse), x, a.altitude, z, s * .29);
    }
    for (let i = 0; i < 5; i++) {
      const f = (t * 1.28 + p + i / 5) % 1;
      const px = x + s * Math.cos(i * 2.73 + p) * .78, pz = z + s * Math.sin(i * 2.73 + p) * .78;
      const width = Math.sin(f * Math.PI) * s;
      if (error && i % 2) smoke.add("#535164", px, a.center + s * f * 1.7, pz, width * .39);
      else spark.add(error ? "#ff9134" : "#abfaff", px, y + f * height * 1.2, pz, width * .08, width * .24, width * .08);
    }
  }
  return {
    group,
    fx: { halo, portal, spark, smoke, debris, scorch, laser },
    update(actors: Map<string, Actor>, dt: number, t: number, selected: string | null, hover: string | null,
           shown: (u: Unit) => boolean, yaw: number, drawCombat: () => void) {
      for (const batch of batches) batch.start();
      for (const a of actors.values()) {
        const id = a.unit.id;
        a.age += dt;
        if (a.death) a.death += dt * 1.74;
        if (a.death >= 1) { actors.delete(id); continue; }
        a.visible = a.age >= 0 && !a.death && shown(a.unit);
        if (a.visible || a.death && shown(a.unit)) draw(a, dt, t, selected === id, hover === id, yaw);
      }
      drawCombat();
      for (const batch of batches) batch.finish();
    },
    dispose() {
      for (const b of batches) b.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of maps) tex.dispose();
      pad.dispose();
    },
  };
}
