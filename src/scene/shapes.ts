import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, Euler,
  Float32BufferAttribute, IcosahedronGeometry, Matrix4, OctahedronGeometry, Quaternion,
  TorusGeometry, Vector3,
} from "three";

type Shape = "box" | "ball" | "rock" | "gem" | "ring" | "cylinder" | "cone" | "spire" | "roof" | "taper" | "trunk";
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
  add(other: Builder, x: number, y: number, z: number, size = 1, angle = 0) {
    const cos = Math.cos(angle) * size, sin = Math.sin(angle) * size;
    for (let i = 0; i < other.positions.length; i += 3) {
      const [dx, dy, dz] = [other.positions[i], other.positions[i + 1], other.positions[i + 2]];
      this.positions.push(x + dx * cos + dz * sin, y + dy * size, z + dz * cos - dx * sin);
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
