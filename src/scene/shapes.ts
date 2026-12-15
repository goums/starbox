import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, Euler,
  Float32BufferAttribute, IcosahedronGeometry, Matrix4, OctahedronGeometry, Quaternion,
  TorusGeometry, Vector3,
} from "three";

type Shape = "box" | "ball" | "rock" | "gem" | "ring" | "cylinder" | "cone" | "spire" | "roof" | "taper" | "dish" | "trunk";
const shapes: Record<Shape, BufferGeometry> = {
  box: new BoxGeometry(),
  ball: new DodecahedronGeometry(.5),
  rock: new IcosahedronGeometry(.5),
  gem: new OctahedronGeometry(.5),
  ring: new TorusGeometry(.46, .04, 5, 24),
  cylinder: new CylinderGeometry(.5, .5, 1, 10),
  cone: new CylinderGeometry(0, .5, 1, 7),
  spire: new CylinderGeometry(0, .5, 1, 4).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, Math.SQRT2),
  roof: new CylinderGeometry(.23, .5, 1, 4).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, Math.SQRT2),
  taper: new CylinderGeometry(.32, .5, 1, 8),
  dish: new CylinderGeometry(.29, .5, 1, 16),
  trunk: new CylinderGeometry(.33, .5, 1, 5),
};
const v = new Vector3(), pos = new Vector3(), scale = new Vector3();
const m = new Matrix4(), q = new Quaternion(), euler = new Euler();
const palette = new Map<string, Color>();
function paint(color: string) {
  if (!palette.has(color)) palette.set(color, new Color(color));
  return palette.get(color)!;
}

export class Builder {
  private positions: number[] = [];
  private colors: number[] = [];

  part(shape: Shape, color: string, x: number, y: number, z: number, w: number, h = w, d = w,
       rx = 0, ry = 0, rz = 0) {
    const geometry = shapes[shape];
    const points = geometry.getAttribute("position"), indices = geometry.index;
    const c = paint(color);
    m.compose(pos.set(x, y, z), q.setFromEuler(euler.set(rx, ry, rz, "YXZ")), scale.set(w, h, d));
    const count = indices?.count ?? points.count;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(points, indices ? indices.getX(i) : i).applyMatrix4(m);
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(c.r, c.g, c.b);
    }
    return this;
  }
  box(color: string, x: number, y: number, z: number, w: number, h: number, d: number,
      rx = 0, ry = 0, rz = 0) {
    return this.part("box", color, x, y, z, w, h, d, rx, ry, rz);
  }
  ball(color: string, x: number, y: number, z: number, w: number, h = w, d = w) {
    return this.part("ball", color, x, y, z, w, h, d);
  }
  triangle(color: string, a: number[], b: number[], c: number[]) {
    const t = paint(color);
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.colors.push(t.r, t.g, t.b);
    return this;
  }
  private sweep(color: string, rings: number[][][]) {
    const first = rings[0], last = rings[rings.length - 1];
    for (let i = 1; i < first.length - 1; i++) {
      this.triangle(color, first[0], first[i + 1], first[i]);
      this.triangle(color, last[0], last[i], last[i + 1]);
    }
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i];
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length;
        this.triangle(color, a[j], a[k], b[k]);
        this.triangle(color, a[j], b[k], b[j]);
      }
    }
    return this;
  }
  loft(color: string, sections: [z: number, width: number, bottom: number, top: number, x?: number][], bevel = .22) {
    return this.sweep(color, sections.map(([z, w, low, high, x = 0]) => {
      const l = x - w / 2, r = x + w / 2, c = Math.min(w, high - low) * bevel;
      if (!c) return [[l, low, z], [r, low, z], [r, high, z], [l, high, z]];
      return [
        [l + c, low, z], [r - c, low, z], [r, low + c, z], [r, high - c, z],
        [r - c, high, z], [l + c, high, z], [l, high - c, z], [l, low + c, z],
      ];
    }));
  }
  plate(color: string, y: number, h: number, outline: [x: number, z: number][]) {
    const area = outline.reduce((a, [x, z], i) => {
      const [u, v] = outline[(i + 1) % outline.length];
      return a + x * v - z * u;
    }, 0);
    const points = area > 0 ? outline.slice().reverse() : outline;
    return this.sweep(color, [y - h / 2, y + h / 2].map(level => points.map(([x, z]) => [x, level, z])));
  }
  slab(color: string, x: number, y: number, z: number, w: number, h: number, d: number, cut: number) {
    const l = x - w / 2, r = x + w / 2, a = z - d / 2, b = z + d / 2;
    return this.plate(color, y, h, [
      [l + cut, a], [r - cut, a], [r, a + cut], [r, b - cut],
      [r - cut, b], [l + cut, b], [l, b - cut], [l, a + cut],
    ]);
  }
  add(other: Builder, x: number, y: number, z: number, size = 1, angle = 0, pitch = 0) {
    m.compose(pos.set(x, y, z), q.setFromEuler(euler.set(pitch, angle, 0, "YXZ")), scale.setScalar(size));
    for (let i = 0; i < other.positions.length; i += 3) {
      v.fromArray(other.positions, i).applyMatrix4(m);
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(other.colors[i], other.colors[i + 1], other.colors[i + 2]);
    }
    return this;
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    return g;
  }
}
