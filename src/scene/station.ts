import {
  Color, DoubleSide, Group, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
} from "three";
import { causeway, deck, deckTexture } from "./deck";
import { type Base, type Layout, corner, random, tau } from "./layout";
import { Builder } from "./shapes";

const plate = "#b6c8d8", pearl = "#eff5ff", alloy = "#71869f", steel = "#34455f", joint = "#172237";
const ice = "#79ecff", amber = "#ffa449";

function command() {
  const hull = new Builder(), paint = new Builder(), lamps = new Builder(), beacon = new Builder();
  hull.slab(joint, 0, .2, 0, 6.9, .4, 5.8, 1.4);
  hull.slab(alloy, 0, .53, 0, 6.45, .36, 5.56, 1.35);
  hull.slab(steel, 0, .91, 0, 5.88, .56, 5.12, 1.12);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const x = side * 2.46, z = end * 1.65;
      hull.slab(joint, x, .63, z, 1.72, 1.1, 1.85, .39);
      hull.slab(plate, x, 1.24, z, 1.57, .57, 1.73, .32);
      paint.slab(pearl, x, 1.58, z, 1.41, .23, 1.5, .31);
      hull.box(steel, x, 1.73, z, .9, .11, .74);
      for (let i = 0; i < 4; i++) hull.box(alloy, x, 1.81, z - .28 + .18 * i, .72, .095, .092);
      lamps.box(ice, x, 1.12, z + .88 * end, .85, .14, .045);
    }
    hull.slab(steel, side * 2.88, .96, 0, 1.36, 1.81, 1.49, .33);
    hull.slab(plate, side * 2.88, 2, 0, 1.12, .45, 1.42, .24);
    lamps.box(ice, side * 2.88, 2.24, 0, .35, .09, .92);
    hull.box(plate, side * 1.34, 1.14, 2.37, .46, 1.84, 1.04, -.28);
    paint.box(pearl, side * 1.34, 1.42, 2.79, .31, 1.21, .28, -.28);
    lamps.box(amber, side * 1.32, .42, 2.93, .39, .12, .29);
  }
  hull.slab(joint, 0, 1.47, 0, 4.7, .86, 4.24, 1.03);
  paint.slab(pearl, 0, 1.98, 0, 4.8, .5, 4.33, 1.08);
  hull.slab(plate, 0, 2.3, 0, 4.35, .22, 4.01, .95);
  hull.part("cylinder", steel, 0, 2.58, 0, 3.79, .51);
  lamps.part("cylinder", ice, 0, 2.67, 0, 3.84, .22);
  for (let i = 0; i < 10; i++) {
    const a = i * tau / 10;
    hull.box(joint, Math.sin(a) * 1.86, 2.64, Math.cos(a) * 1.86, .16, .49, .18, 0, a);
  }
  hull.part("taper", pearl, 0, 3.06, 0, 4.25, .67);
  paint.part("cylinder", pearl, 0, 3.42, 0, 2.75, .16);
  hull.part("cylinder", joint, 0, 3.54, 0, 1.72, .15);
  lamps.part("ring", ice, 0, 3.65, 0, 1.36, 1.36, 1.36, Math.PI / 2);
  paint.part("gem", pearl, 0, 3.93, 0, .86, 1.1, .86);
  hull.box(joint, 0, 1.03, 2.38, 2.36, 1.55, .51);
  for (let i = 0; i < 5; i++) hull.box(alloy, 0, .45 + .22 * i, 2.65, 1.72, .19, .05);
  lamps.box(ice, 0, 1.67, 2.69, 1.93, .14, .09);
  hull.box(steel, 0, .21, 3.1, 2.23, .17, 1.19, .32);
  for (const s of [-1, 1]) {
    hull.box(joint, s * 2.24, 2.08, -1.58, .39, 1.22, .4);
    hull.part("cylinder", alloy, s * 2.24, 3.17, -1.58, .126, 1.44);
    beacon.ball("#ff4835", s * 2.24, 3.98, -1.58, .22);
  }
  return { hull, paint, lamps, beacon };
}

function salvage() {
  const hull = new Builder(), lamps = new Builder(), beacon = new Builder();
  const rust = "#a65835", crane = "#e59037", rng = random(728);
  hull.slab(joint, 0, .26, 0, 6.75, .53, 5.23, .94);
  hull.slab(rust, 0, .66, 0, 6.3, .3, 5.09, .87);
  hull.slab(steel, -.42, 1.37, -.92, 4.43, 1.52, 2.55, .46);
  hull.slab(crane, -.42, 2.18, -.92, 4.54, .21, 2.72, .52);
  lamps.box(amber, -.42, 1.79, .37, 3.28, .25, .07);
  for (let j = 0; j < 6; j++) hull.box(joint, j * .53 - 1.75, 1.77, .42, .12, .54, .13);
  hull.part("cylinder", joint, -1.43, 2.49, -.95, 1.43, .44);
  for (const x of [-1.83, -1.03]) hull.box(crane, x, 3.84, -.95, .24, 2.49, .46);
  for (let i = 0; i < 4; i++) hull.box(steel, -1.43, 2.99 + .55 * i, -.95, .98, .14, .18, 0, 0, i % 2 ? -.64 : .64);
  hull.box(crane, -.2, 5.12, -.95, 5.48, .4, .64, 0, 0, .14);
  hull.box(steel, -2.36, 4.51, -.95, 1.2, 1, .99);
  hull.box(joint, 2.27, 4.39, -.95, .092, 2.08, .092);
  hull.box(rust, 2.27, 3.19, -.95, 1.48, .74, 1.07, .05, .24, -.08);
  beacon.ball("#ff5530", 2.27, 5.78, -.95, .29);
  for (let i = 0; i < 8; i++) {
    const x = i % 4 * 1.46 - 2.21, z = i < 4 ? 1.12 : 2.08;
    hull.box(i % 3 ? alloy : rust, x, 1.19, z, 1.38, .76, .89, 0, .12 * rng());
    for (let j = 0; j < 3; j++) hull.box(steel, x + j * .45 - .45, 1.18, z, .08, .84, .93);
  }
  for (let i = 0; i < 21; i++) {
    const a = rng() * tau, r = 2.93 + rng() * .9;
    hull.part(i % 2 ? "rock" : "box", i % 3 ? rust : alloy, Math.sin(a) * r, .39, Math.cos(a) * r,
      .47, .53, 1.09, rng(), a, rng());
  }
  return { hull, lamps, beacon };
}

function reach(base: Base, dx: number, dz: number) {
  return Math.min(base.halfWidth / Math.abs(dx), base.radius / Math.abs(dz),
    (base.halfWidth + base.radius * (1 - corner)) / (Math.abs(dx) + Math.abs(dz)));
}

export function stations(map: Layout) {
  const group = new Group(), pose = new Object3D(), color = new Color();
  const hull = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const light = new MeshBasicMaterial({ vertexColors: true, color: new Color(2.1, 2.1, 2.1) });
  const blink = light.clone();
  const meshes: InstancedMesh[] = [], decks: MeshBasicMaterial[] = [];
  const transforms: (() => void)[] = [];
  function batch(mesh: InstancedMesh, position: (i: number) => void) {
    transforms.push(() => {
      for (let i = 0; i < mesh.count; i++) {
        position(i);
        pose.updateMatrix(); mesh.setMatrixAt(i, pose.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    mesh.frustumCulled = false;
    meshes.push(mesh); group.add(mesh);
  }
  function parts(parts: Record<string, Builder>, count: number, position: (i: number) => void, bases?: Base[]) {
    for (const [name, builder] of Object.entries(parts)) {
      const mat = name === "beacon" ? blink : name === "lamps" ? light : hull;
      const mesh = new InstancedMesh(builder.geometry(), mat, count);
      if (name === "paint") bases?.forEach((b, i) => mesh.setColorAt(i, color.set(b.color)));
      batch(mesh, position);
    }
  }
  for (const damaged of [false, true]) {
    const sites = map.bases.filter(b => (b.zone === "") === damaged);
    if (!sites.length) continue;
    function place(i: number, station = false) {
      const b = sites[i];
      pose.rotation.y = 0; pose.position.set(b.x, 0, b.z);
      pose.scale.setScalar(station ? b.scale : b.radius / 10);
    }
    parts(damaged ? salvage() : command(), sites.length, i => place(i, true), sites);
    parts(deck(damaged), sites.length, place, sites);
    const surface = new MeshBasicMaterial({ map: deckTexture(damaged), alphaTest: .5 });
    decks.push(surface);
    batch(new InstancedMesh(new PlaneGeometry(31, 20).rotateX(-Math.PI / 2), surface, sites.length), place);
  }
  if (map.roads.length) parts(causeway(), map.roads.length, i => {
    const [a, b] = map.roads[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!length) { pose.scale.setScalar(0); return; }
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const start = reach(a, dx, dz), end = length - reach(b, dx, dz);
    pose.position.set(a.x + dx * (start + end) / 2, 0, a.z + dz * (start + end) / 2);
    pose.rotation.y = Math.atan2(dx, dz);
    pose.scale.set(1, 1, Math.max(.001, (end - start + .54) / 10));
  });
  transforms.forEach(position => position());
  return {
    group,
    update(t: number, reposition: boolean) {
      if (reposition) transforms.forEach(position => position());
      blink.color.setScalar(.28 + 5 * Math.pow(Math.max(0, Math.sin(t * 4)), 5));
    },
    dispose() {
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const mat of decks) { mat.map?.dispose(); mat.dispose(); }
      for (const m of [hull, light, blink]) m.dispose();
    },
  };
}
