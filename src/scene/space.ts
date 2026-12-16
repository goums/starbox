import {
  Color, Group, IcosahedronGeometry, InstancedMesh, MeshLambertMaterial, Object3D,
} from "three";
import { type Layout, random, tau } from "./layout";
import { stations } from "./station";
import type { Insignia } from "./insignia";

export function createSpace(map: Layout, marks: Insignia) {
  const group = new Group(), ports = stations(map, marks);
  let start = map.bases, targets = map.bases, progress = 1;
  const rng = random(2271);
  const pose = new Object3D();
  const rock = new IcosahedronGeometry(1, 0);
  const field = new InstancedMesh(rock, new MeshLambertMaterial({ flatShading: true }), 94);
  const tone = new Color();
  const rocks = Array.from({ length: field.count }, (_, i) => {
    const a = rng() * tau, r = 1.06 + rng() * .47;
    const x = r * Math.sin(a), z = r * Math.cos(a);
    const y = -rng() * 8 - 1, s = (.12 + rng() ** 4 * 1.05) * 1.6;
    field.setColorAt(i, tone.set(i % 4 ? "#303b50" : "#39384f").multiplyScalar(.42 + rng() * .44));
    return { x, y, z, s, a, rate: .018 + rng() * .087 };
  });
  field.frustumCulled = false;
  group.add(ports.group, field);
  return {
    group,
    setMap(next: Layout) {
      start = map.bases;
      targets = next.bases.map(b => ({ ...b }));
      map = next; ports.setMap(map);
      progress = 0;
    },
    update(t: number, dt: number) {
      if (progress < 1) {
        progress = Math.min(1, progress + dt / .83);
        const k = progress * progress * (3 - 2 * progress);
        for (let i = 0; i < targets.length; i++) {
          const b = map.bases[i], a = start[i], goal = targets[i];
          b.x = a.x + (goal.x - a.x) * k;
          b.z = a.z + (goal.z - a.z) * k;
          b.radius = a.radius + (goal.radius - a.radius) * k;
          b.halfWidth = a.halfWidth + (goal.halfWidth - a.halfWidth) * k;
          b.scale = a.scale + (goal.scale - a.scale) * k;
        }
        ports.update(t, k);
      } else ports.update(t, 1);
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i];
        pose.position.set(r.x * (map.width + 6), r.y, r.z * (map.depth + 6));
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
