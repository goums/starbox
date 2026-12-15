import {
  Color, Group, IcosahedronGeometry, InstancedMesh, MeshLambertMaterial, Object3D,
} from "three";
import { type Layout, random, tau } from "./layout";
import { stations } from "./station";

export function sector(map: Layout, previous: Layout) {
  const group = new Group(), ports = stations(map);
  const old = new Map(previous.bases.map(b => [b.key, b]));
  const shifts = map.bases.flatMap(b => {
    const start = old.get(b.key);
    return start && (start.x !== b.x || start.z !== b.z) ? [{ b, start, x: b.x, z: b.z }] : [];
  });
  let progress = 0;
  const rng = random(2271), size = Math.max(map.width, map.depth);
  const pose = new Object3D();
  const rock = new IcosahedronGeometry(1, 0);
  const field = new InstancedMesh(rock, new MeshLambertMaterial({ flatShading: true }), 94);
  const tone = new Color();
  const rocks = Array.from({ length: field.count }, (_, i) => {
    const a = rng() * tau, r = 1.06 + rng() * .47;
    const x = (map.width + 6) * r * Math.sin(a), z = (map.depth + 6) * r * Math.cos(a);
    const y = -rng() * 8 - 1, s = (.12 + rng() ** 4 * 1.05) * Math.min(1.6, size / 26);
    field.setColorAt(i, tone.set(i % 4 ? "#303b50" : "#39384f").multiplyScalar(.42 + rng() * .44));
    return { x, y, z, s, a, rate: .018 + rng() * .087 };
  });
  group.add(ports.group, field);
  return {
    group,
    update(t: number, dt: number) {
      const moving = shifts.length > 0 && progress < 1;
      if (moving) {
        progress = Math.min(1, progress + dt / .83);
        const k = progress * progress * (3 - 2 * progress);
        for (const { b, start, x, z } of shifts) {
          b.x = start.x + (x - start.x) * k;
          b.z = start.z + (z - start.z) * k;
        }
      }
      ports.update(t, moving);
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i];
        pose.position.set(r.x, r.y, r.z);
        pose.rotation.set(r.a, r.a + t * r.rate, t * r.rate);
        pose.scale.set(r.s, r.s * .73, r.s * 1.19);
        pose.updateMatrix(); field.setMatrixAt(i, pose.matrix);
      }
      field.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      ports.dispose(); field.dispose();
      field.geometry.dispose(); field.material.dispose();
    },
  };
}
