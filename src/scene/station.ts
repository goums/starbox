import {
  Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
} from "three";
import type { ProviderId } from "../types";
import { brands } from "./brand";
import { causeway, deck, deckTexture } from "./deck";
import { type Base, type Layout, clamp, corner, tau } from "./layout";
import { Builder } from "./shapes";
import type { Insignia } from "./insignia";

const plate = "#bccddf", steel = "#47516b", joint = "#111c30", white = "#ffffff";
const signs = [-1, 1];

function crown(id: ProviderId) {
  const b = new Builder(), { hull, trim, glow, chip } = brands[id];
  switch (id) {
    case "groundbox":
      for (const s of signs) {
        b.slab(trim, s * 1.54, .34, 0, .86, .68, 3.2, .16);
        b.box(hull, s * 1.54, 1.7, 0, .49, 2.95, .72);
        b.box(glow, s * 1.54, 2.52, .37, .24, .56, .04);
      }
      b.slab(hull, 0, 3.23, 0, 4.25, .54, 1.05, .14);
      b.box(trim, 0, 2.68, 0, .24, .76, .24);
      b.slab(chip, 0, 1.47, 0, 1.72, 1.72, 1.72, .12);
      b.box(glow, 0, .17, .92, 2.3, .16, .18);
      break;
    case "boat": {
      const rig = new Builder();
      for (const s of signs) {
        const h = s === 1 ? 4.1 : 2.79;
        rig.box(trim, s * .88, h / 2, -1.29, .17, h, .17);
        rig.loft(hull, [[-1.3, .21, .19, h, s * .88], [-.15, .52, .19, h * .65, s * .53],
          [1.68, .13, .2, .48, s * .84]]);
        rig.box(trim, s * .76, .15, .05, .44, .25, 3.24);
      }
      b.add(rig, 0, 0, 0, 1, .84);
      break;
    }
    case "munito":
      b.slab(hull, 0, 1.08, 0, 3.5, 2.3, 3.45, .28);
      b.box(trim, 0, 2.26, 0, 2, .15, 2);
      b.box(glow, 0, 2.37, 0, 1.04, .17, 1.04);
      b.box(chip, 0, 1.17, 1.74, 1.22, 1.22, .12);
      break;
    case "briq":
    case "orble":
      b.slab(hull, 0, .92, 0, 3.7, 1.94, 3.05, .46);
      b.slab(trim, 0, .92, 1.52, 2.6, 1.31, .36, .16);
      for (const s of signs) {
        if (id === "briq") {
          for (const end of signs) b.slab(chip, s * .84, 2.08, end * .7, .92, .45, .87, .13);
          b.box(glow, s * .52, 1, 1.72, .46, .49, .1);
        } else {
          b.box(chip, s * 1.94, 1.23, 0, .77, .56, 1.21, 0, 0, s * .5);
          b.ball(glow, s * .51, .95, 1.72, .47, .77, .26);
        }
      }
      break;
    case "instabox":
      b.slab(hull, 0, .91, 0, 3.83, 1.97, 3.65, .62);
      b.slab(trim, 0, .56, 0, 3.97, .24, 3.75, .64);
      b.plate(trim, 1.95, .12, [[-.3, -1.4], [.93, -1.4], [-.2, .18], [-1.21, .18]]);
      b.plate(trim, 1.96, .12, [[-.37, -.29], [1.1, -.29], [-.8, 1.54]]);
      break;
    case "luxor":
    case "depot":
      b.part("spire", trim, 0, 1.32, 0, 1.78, 3.2, 3.5);
      for (const s of signs) {
        b.loft(hull, [[-1.55, .34, .73, 3.78, s * 1.67], [-.53, .87, -.1, 2.2, s * 1.22],
          [1.65, .43, 0, .49, s * .56]]);
        if (id === "depot") b.box(trim, s * .52, 1.85, -.1, .42, 3.95, .56, .85, 0, -s * .34);
      }
      break;
    case "agents37":
      b.ball(trim, 0, .72, -.24, 2.15);
      b.ball(glow, 0, 1.34, .28, 1.17);
      for (const s of signs) b.loft(hull, [[-1.77, 1.7, 0, 1.3, s * .75], [-.49, 1.3, 0, 2.29, s * 1.37],
        [.79, .99, 0, 1.52, s * 1.59], [1.98, .09, .2, .67, s * .94]]);
      break;
    case "runcloud":
      for (const s of signs) b.ball(hull, s * 1.12, .77, .06, 2.08, 1.9, 2.54);
      b.ball(hull, -.08, 1.42, -.4, 2.73);
      b.ball(glow, 0, .76, .93, 1.88, 1.82, 1.68);
      break;
    case "lizard":
      for (const s of signs) for (const t of signs) {
        b.box(hull, s * 1.18, .62, t * .97, 2.23, .68, .74, 0, -s * t * .68);
        b.part("rock", chip, s * 1.9, .84, t * 1.6, .97);
      }
      b.part("trunk", hull, 0, 1, 0, 2.59, 2.23, 3.38);
      for (const s of signs) b.ball(glow, s * .54, 2.12, .48, .58);
      break;
    case "celesto":
      b.part("dish", hull, 0, .69, 0, 4.52, 1.53);
      b.part("cylinder", trim, 0, 1.51, 0, 2.37, .19);
      for (const s of signs) b.box(glow, -.45, 1.64, s * .27, .81, .12, .21, 0, s * .72);
      b.box(glow, .5, 1.64, .43, .66, .12, .21);
      break;
    case "superserve":
      for (const s of signs) b.slab(hull, s * 1.53, .99, 0, 1.09, 2.13, 3.69, .29);
      b.part("cylinder", trim, 0, .71, 0, 2.26, 1.6);
      for (let i = 0; i < 3; i++) {
        const a = i * tau / 3;
        b.box(hull, .54 * Math.sin(a), 1.53, .54 * Math.cos(a), .43, .16, 1, 0, a + .47);
      }
      break;
    case "styne":
      for (let i = 0; i < 4; i++) {
        const a = i * tau / 4;
        b.slab(hull, 1.53 * Math.sin(a), .65, 1.53 * Math.cos(a), i % 2 ? 1.01 : 2.5, 1.42, i % 2 ? 2.5 : 1.01, .3);
      }
      b.box(trim, 0, .91, 0, 1.99, 1.93, 1.99);
      b.box(glow, 0, 1.94, 0, 1.25, .19, 1.25);
      break;
    case "avrea":
      b.part("roof", hull, 0, .93, 0, 4.4, 2.03, 3.6);
      for (const s of signs) {
        b.part("cylinder", trim, s * .86, 2.03, -.6, .87, .95, .87, 1.34);
        b.box(glow, s * .41, 1.08, 1.27, .98, .24, .18, 0, 0, s * .48);
      }
      break;
    case "archil":
      for (let i = 0; i < 3; i++) b.part("cylinder", hull, 0, i * .45, 0, 3.96, .32);
      for (const s of signs) {
        b.box(hull, s * 1.62, 1.7, -.49, .54, 2.59, 1.12, 0, 0, s * .4);
        b.box(hull, s * .63, 2.93, -.49, 1.46, .51, 1.12, 0, 0, -s * .34);
      }
      b.part("gem", glow, 0, 1.61, .19, .88, 1.21);
  }
  return b;
}

function command() {
  const hull = new Builder(), paint = new Builder(), lamps = new Builder(), beacon = new Builder();
  hull.slab(joint, 0, .27, 0, 5.8, .52, 5.38, 1.1);
  paint.slab(white, 0, .65, 0, 5.6, .36, 5.23, 1.1);
  hull.slab(steel, 0, 1.07, 0, 5.24, .53, 4.86, 1);
  lamps.slab(white, 0, 1.34, 0, 5.16, .17, 4.87, 1);
  hull.slab(plate, 0, 1.59, 0, 5.44, .41, 4.94, 1.07);
  hull.slab(joint, 0, 1.8, 0, 4.65, .2, 4.22, .93);
  hull.box(joint, 0, .76, 2.55, 2.38, 1.52, .49);
  for (let i = 0; i < 4; i++) hull.box(steel, 0, .39 + i * .23, 2.82, 1.91, .17, .07);
  lamps.box(white, 0, 1.36, 2.81, 2, .14, .1);
  hull.box(plate, -2.21, 2.49, -1.53, .13, 2.85, .13);
  beacon.ball(white, -2.21, 3.98, -1.53, .39);
  return { hull, paint, lamps, beacon };
}

function annex(kind: "habitat" | "solar" | "cargo" | "tower") {
  const hull = new Builder(), paint = new Builder(), lamps = new Builder();
  hull.slab(joint, 0, -.23, 0, 3.65, 1.03, 3.68, .72);
  paint.slab(white, 0, .33, 0, 3.67, .29, 3.73, .72);
  hull.slab(steel, 0, .54, 0, 3.43, .16, 3.45, .72);
  lamps.box(white, 0, -.12, 1.86, 1.73, .16, .09);
  if (kind === "solar") {
    hull.box(plate, 0, 1.2, 0, .34, 1.39, .34);
    for (const s of signs) {
      hull.box(plate, s * .96, 1.85, 0, 1.87, .19, 2.97, .38);
      for (let i = -2; i <= 2; i++) hull.box("#2659a3", s * .96, 1.98 - i * .21, i * .52, 1.68, .09, .49, .38);
    }
  } else if (kind === "cargo") {
    for (let i = 0; i < 3; i++) {
      const z = i * .97 - .97, h = i === 1 ? 1.47 : .83;
      paint.box(white, 0, .61 + h / 2, z, 2.67, h, .91);
      for (const s of signs) hull.box(joint, s * .87, .61 + h / 2, z, .15, h + .07, .95);
    }
  } else {
    const n = kind === "tower" ? 4 : 2;
    hull.slab(joint, 0, .6 + n * .64, 0, 2.6, n * 1.28, 2.66, .52);
    for (let i = 0; i < n; i++) {
      paint.slab(white, 0, 1 + i * 1.28, 0, 2.83, .78, 2.83, .58);
      lamps.box(white, 0, 1.59 + i * 1.28, 1.35, 1.32, .16, .11);
    }
    hull.part("roof", plate, 0, .78 + n * 1.28, 0, 2.87, .61, 2.87);
    lamps.box(white, 0, 1.11 + n * 1.28, 0, .86, .09, .86);
  }
  return { hull, paint, lamps };
}

export function reach(b: Base, dx: number, dz: number) {
  return Math.min(b.halfWidth / Math.abs(dx), b.radius / Math.abs(dz),
    (b.halfWidth + b.radius * (1 - corner)) / (Math.abs(dx) + Math.abs(dz)));
}

export function stations(initial: Layout, marks: Insignia) {
  const group = new Group(), pose = new Object3D(), color = new Color();
  const hull = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const light = new MeshBasicMaterial({ vertexColors: true, color: new Color(1.8, 1.8, 1.8) });
  const blink = light.clone();
  const surface = new MeshBasicMaterial({ map: deckTexture(), alphaTest: .5 });
  const badge = new MeshBasicMaterial({ map: marks.texture, alphaTest: .33, side: DoubleSide });
  badge.onBeforeCompile = shader => {
    shader.vertexShader = "attribute vec2 tileOffset;\n" + shader.vertexShader.replace("#include <uv_vertex>", `
      #include <uv_vertex>
      vMapUv = tileOffset + vMapUv * .25;
    `);
  };
  const meshes: InstancedMesh[] = [], transforms: (() => void)[] = [];
  let map = initial, from = initial.bases, progress = 1;
  type Placement = (b: Base, side: number, i: number) => boolean;
  function batch(mesh: InstancedMesh, place: Placement, name: string, pairs = false, single?: number) {
    transforms.push(() => {
      mesh.count = 0;
      const n = single !== undefined ? single + 1 : name === "road" ? map.roads.length : map.bases.length;
      for (let i = single ?? 0; i < n; i++) {
        const b = name === "road" ? map.roads[i][0] : map.bases[i];
        for (let side = pairs ? -1 : 1; side <= 1; side += 2) {
          pose.rotation.y = 0;
          if (!place(b, side, i)) continue;
          pose.updateMatrix();
          if (name === "paint" || name === "lamps" || name === "beacon" || name === "surface") {
            color.set(name === "paint" ? b.color : name === "surface" ? brands[b.provider].hull : brands[b.provider].glow);
            if (name === "surface") color.multiplyScalar(1.47).addScalar(.39);
            mesh.setColorAt(mesh.count, color);
          }
          mesh.setMatrixAt(mesh.count++, pose.matrix);
        }
      }
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    mesh.frustumCulled = false;
    meshes.push(mesh); group.add(mesh);
  }
  function parts(parts: Record<string, Builder>, place: Placement, pairs = false, road = false) {
    for (const [name, builder] of Object.entries(parts)) {
      const mat = name === "beacon" ? blink : name === "lamps" ? light : hull;
      const count = road ? map.roads.length : map.bases.length * (pairs ? 2 : 1);
      batch(new InstancedMesh(builder.geometry(), mat, count), place, road ? "road" : name, pairs);
    }
  }
  function platform(b: Base) {
    pose.position.set(b.x, 0, b.z); pose.scale.setScalar(b.radius / 10);
    return true;
  }
  function headquarters(b: Base, _: number, i: number) {
    const size = b.scale * (.77 + .23 * clamp(from[i].tier + (b.tier - from[i].tier) * progress, 0, 1));
    pose.position.set(b.x, 0, b.z); pose.scale.setScalar(size);
    return true;
  }
  parts(deck(), platform);
  batch(new InstancedMesh(new PlaneGeometry(31, 20).rotateX(-Math.PI / 2), surface, map.bases.length), platform, "surface");
  parts(command(), headquarters);
  const flag = new PlaneGeometry(2.16, 2.16).rotateX(-.88).translate(-2.21, 4.63, -1.53);
  flag.setAttribute("tileOffset", new InstancedBufferAttribute(marks.uv, 2));
  batch(new InstancedMesh(flag, badge, map.bases.length), headquarters, "badge");
  map.bases.forEach((b, i) => {
    batch(new InstancedMesh(crown(b.provider).geometry().translate(0, 1.91, 0), hull, 1), headquarters, "hull", false, i);
  });
  for (const kind of ["habitat", "solar", "cargo", "tower"] as const) {
    const level = { habitat: 2, solar: 3, cargo: 4, tower: 5 }[kind];
    parts(annex(kind), (b, s, i) => {
      const old = from[i].tier >= level, active = b.tier >= level;
      if (!old && !active) return false;
      const grow = old === active ? 1 : active ? progress : 1 - progress;
      if (grow < .001) return false;
      if (kind === "habitat" || kind === "tower") {
        pose.position.set(b.x + s * 3.79 * b.scale, 0, b.z + (kind === "tower" ? -1.37 : .92) * b.scale);
        pose.scale.setScalar(.59 * b.scale * grow);
      } else {
        const end = kind === "solar" ? -1 : 1;
        pose.position.set(b.x + s * (b.halfWidth - b.radius * .17), 0, b.z + end * b.radius * .84);
        pose.scale.setScalar(b.scale * grow);
      }
      return true;
    }, true);
  }
  parts(causeway(), (_, __, i) => {
    const [a, b] = map.roads[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!length) return false;
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const start = reach(a, dx, dz), end = length - reach(b, dx, dz);
    if (end < start) return false;
    pose.position.set(a.x + dx * (start + end) / 2, 0, a.z + dz * (start + end) / 2);
    pose.rotation.y = Math.atan2(dx, dz);
    pose.scale.set(1, 1, (end - start + .54) / 10);
    return true;
  }, false, true);
  for (const position of transforms) position();
  return {
    group,
    setMap(next: Layout) { from = map.bases; map = next; progress = -1; },
    update(t: number, k: number) {
      if (k !== progress) {
        progress = k;
        for (const position of transforms) position();
      }
      blink.color.setScalar(.38 + 4 * Math.pow(Math.max(0, Math.sin(t * 4)), 5));
    },
    dispose() {
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose(); }
      surface.map?.dispose();
      for (const m of [hull, light, blink, surface, badge]) m.dispose();
    },
  };
}
