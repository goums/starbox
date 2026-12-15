import {
  Color, DoubleSide, Group, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D,
} from "three";
import { type Base, hash, random, ringSpeed, tau } from "./layout";
import { Builder } from "./shapes";

const plate = "#c1cedc", pearl = "#f1f6fa", alloy = "#71859e", steel = "#384960", joint = "#172237";
const ice = "#76e8ff", amber = "#ffb156";

function blueprint() {
  return {
    hull: new Builder(), paint: new Builder(), lamps: new Builder(), beacon: new Builder(),
    drum: new Builder(), slots: new Builder(),
  };
}

function station(n: number) {
  const parts = blueprint();
  const { hull, paint, lamps, beacon, drum, slots } = parts;
  hull.part("taper", steel, 0, -.45, 0, 2.38, 1.51, 2.38, Math.PI);
  hull.part("cylinder", alloy, 0, .28, 0, 2.54, .35);
  hull.part("cylinder", joint, 0, .7, 0, 2.22, .68);
  paint.part("taper", pearl, 0, 1.19, 0, 2.53, .44);
  hull.part("cylinder", pearl, 0, 1.45, 0, 1.81, .19);
  hull.part("cylinder", joint, 0, 1.72, 0, 1.38, .4);
  hull.ball(plate, 0, 1.94, 0, 1.46, .81, 1.46);
  lamps.part("cylinder", ice, 0, 1.7, 0, 1.405, .1);
  hull.part("cylinder", alloy, 0, 2.51, 0, .093, 1);
  hull.part("cylinder", steel, 0, 2.29, 0, .32, .33);
  beacon.ball("#ff6235", 0, 3.05, 0, .17);
  for (let i = 0; i < 10; i++) {
    const a = tau * (i + .5) / 10;
    const x = Math.sin(a), z = Math.cos(a);
    lamps.box(i % 4 ? ice : amber, x * 1.07, .75, z * 1.07, .51, .15, .04, 0, a);
    hull.box(plate, x * 1.11, .61, z * 1.11, .11, .8, .15, 0, a - .28);
    hull.box(steel, x * .89, 1.41, z * .89, .17, .24, .11, .18, a);
  }
  for (let i = 0; i < n; i++) {
    const a = tau * i / n;
    const arm = new Builder(), accent = new Builder(), light = new Builder();
    arm.box(steel, 0, .02, 2.04, .37, .36, 2.35);
    arm.box(alloy, 0, .25, 2.04, .19, .1, 2.2);
    if (i % 3 === 0) {
      arm.part("cylinder", plate, 0, .58, 2.13, .92, 1.72, .92, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) {
        accent.part("cylinder", pearl, s * .65, .58, 2.13, .95, .16, .95, 0, 0, Math.PI / 2);
        arm.ball(alloy, s * .86, .58, 2.13, .36, .8, .8);
        light.box(ice, .32 * s, .8, 2.52, .35, .11, .1, -.39);
      }
    } else if (i % 3 === 1) {
      arm.box(steel, 0, .5, 2.08, .48, .61, .65);
      arm.box(plate, 0, .83, 2.08, 2.48, .1, 1.02);
      for (let j = 0; j < 6; j++) {
        arm.box("#1f4077", (j - 2.5) * .4, .895, 2.08, .37, .06, .94);
      }
      for (let j = -1; j <= 1; j++) arm.box("#527fd1", 0, .93, 2.08 + j * .23, 2.37, .015, .017);
    } else {
      arm.box(alloy, 0, .5, 2.04, 1.14, .65, .93);
      accent.box(pearl, 0, .58, 2.04, 1.18, .21, .98);
      arm.part("cylinder", joint, 0, 1, 2.04, .22, .52);
      arm.part("taper", pearl, 0, 1.32, 2.04, 1.09, .31, 1.09, Math.PI + .54);
      arm.part("cylinder", steel, 0, 1.56, 2.2, .074, .57, .074, .54);
      light.ball(amber, 0, 1.81, 2.34, .114);
    }
    hull.add(arm, 0, 0, 0, 1, a);
    paint.add(accent, 0, 0, 0, 1, a);
    lamps.add(light, 0, 0, 0, 1, a);
  }
  const segments = n * 6;
  for (let i = 0; i < segments; i++) {
    const a = tau * i / segments, x = Math.sin(a), z = Math.cos(a);
    const length = 6.2 * Math.tan(Math.PI / segments);
    drum.box(joint, x * 3.1, 0, z * 3.1, length * 1.02, .4, .4, 0, a);
    drum.box(i % 3 ? plate : alloy, x * 3.1, .21, z * 3.1, length * .96, .16, .47, 0, a);
    if (i % 3) drum.box(steel, x * 3.1, .294, z * 3.1, length * .57, .024, .13, 0, a);
    slots.box(i % 6 ? ice : amber, x * 3.31, .016, z * 3.31, length * .75, .105, .048, 0, a);
    if (i % 3 === 0) {
      drum.box(steel, x * 3.16, .3, z * 3.16, .31, .23, .73, 0, a);
      slots.box(ice, x * 3.25, .429, z * 3.25, .11, .036, .39, 0, a);
    }
  }
  return parts;
}

function salvage() {
  const parts = blueprint(), { hull, paint, lamps, beacon, drum, slots } = parts;
  const rng = random(728);
  hull.part("rock", "#6e5860", 0, -.33, 0, 4, 2.67, 3.5, .2, .8, .1);
  hull.box("#754a3d", 0, .7, -.3, 2.8, .73, 1.29, -.17, 0, .21);
  paint.box(plate, .79, 1.2, -.6, .9, .74, 1.37, -.17, 0, .21);
  hull.box(steel, -.7, 1.75, -.1, .14, 3.46, .17, 0, 0, -.21);
  hull.box("#b48a66", -.49, 2.69, -.1, 1.22, .15, .13, 0, 0, -.13);
  beacon.ball("#ff5228", -.36, 3.47, -.1, .3);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = 1.19 + rng() * 1.83;
    const x = Math.sin(a) * r, z = Math.cos(a) * r, y = rng() * 1.56 - .8;
    drum.part(i % 3 ? "box" : "rock", i % 2 ? "#ac7250" : "#60738b", x, y, z,
      1.12, i % 3 ? .21 : .98, 1.34, rng(), a, rng() * 2);
    if (i % 3) slots.ball(amber, x, y + .38, z, .15);
    else drum.box(alloy, x / 2, y / 2, z / 2, .045, .045, Math.hypot(r, y), -Math.atan2(y, r), a);
  }
  lamps.box(amber, .79, 1.29, .09, .72, .13, .13, 0, 0, .21);
  return parts;
}

export function stations(bases: Base[]) {
  const group = new Group(), pose = new Object3D(), color = new Color();
  const meshes: InstancedMesh[] = [];
  const hull = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const light = new MeshBasicMaterial({ vertexColors: true, color: new Color(2.4, 2.4, 2.4) });
  const blink = light.clone(), flicker = light.clone();
  const components: { mesh: InstancedMesh; sites: Base[]; rotating: boolean }[] = [];
  function position(mesh: InstancedMesh, sites: Base[], t: number, rotate: boolean) {
    for (let i = 0; i < sites.length; i++) {
      const b = sites[i];
      pose.position.set(b.x, b.key ? 0 : Math.sin(t * .4) * .16, b.z);
      pose.scale.setScalar(b.scale);
      pose.rotation.y = rotate ? t * ringSpeed : hash(b.key) % 6;
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  for (const n of [0, 3, 4, 5, 6]) {
    const sites = bases.filter(b => (b.key ? b.modules : 0) === n);
    if (!sites.length) continue;
    const parts = n ? station(n) : salvage();
    for (const [name, builder] of Object.entries(parts)) {
      const rotating = name === "slots" || name === "drum";
      const mat = name === "beacon" ? blink : name === "slots" || name === "lamps" ? n ? light : flicker : hull;
      const mesh = new InstancedMesh(builder.geometry(), mat, sites.length);
      mesh.frustumCulled = false;
      if (name === "paint") sites.forEach((b, i) => mesh.setColorAt(i, color.set(b.color)));
      position(mesh, sites, 0, rotating);
      components.push({ mesh, sites, rotating });
      group.add(mesh); meshes.push(mesh);
    }
  }
  return {
    group,
    update(t: number, reposition: boolean) {
      for (const part of components) {
        if (part.rotating || reposition || !part.sites[0].key) position(part.mesh, part.sites, t, part.rotating);
      }
      blink.color.setScalar(.18 + 6 * Math.pow(Math.max(0, Math.sin(t * 4)), 5));
      flicker.color.setScalar(1.7 + Math.sin(t * 7.5) * Math.sin(t * 13) * 1.6);
    },
    dispose() {
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const m of [hull, light, blink, flicker]) m.dispose();
    },
  };
}
