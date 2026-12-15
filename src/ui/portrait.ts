import {
  Box3, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from "three";
import { model } from "../scene/models";
import type { ProviderId } from "../types";

const portraits = new Map<ProviderId, string>();
let renderer: WebGLRenderer | undefined;

export function portrait(provider: ProviderId) {
  const cached = portraits.get(provider);
  if (cached) return cached;
  renderer ??= new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(384, 320);
  const { body, moving, glow } = model(provider);
  const scene = new Scene();
  const hull = new MeshLambertMaterial({ vertexColors: true });
  const lamps = new MeshBasicMaterial({ vertexColors: true, color: new Color(2.8, 2.8, 2.8) });
  scene.add(new Mesh(body, hull), new Mesh(moving, hull), new Mesh(glow, lamps));
  const box = new Box3().setFromObject(scene), center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3()).length() * .48;
  const camera = new OrthographicCamera(-size * 1.2, size * 1.2, size, -size, .1, 30);
  camera.position.set(-5, 4.3, 7).add(center); camera.lookAt(center);
  const sun = new DirectionalLight("#fff5e4", 3.2), rim = new DirectionalLight("#75dbff", 2.5);
  sun.position.set(-5, 9, 4); rim.position.set(5, 3, -4);
  scene.add(sun, rim, new HemisphereLight("#daebff", "#7274b8", 1.3));
  renderer.render(scene, camera);
  const image = renderer.domElement.toDataURL();
  for (const asset of [hull, lamps, body, moving, glow]) asset.dispose();
  portraits.set(provider, image);
  return image;
}
