import {
  Box3, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight,
  LinearToneMapping, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, Points,
  PointsMaterial, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { brands } from "./brand";
import { model } from "./models";

type Id = keyof typeof brands;
const ids = Object.keys(brands) as Id[];
const params = new URLSearchParams(location.search);
const single = ids.find(id => id === params.get("ship"));
const main = document.querySelector("main")!;
const pause = document.querySelector("button")!;
const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas")! });
renderer.toneMapping = LinearToneMapping;
renderer.toneMappingExposure = .97;
const scene = new Scene(), camera = new OrthographicCamera(0, 1, 1, 0, 1, 5000);
camera.position.z = 2500;
scene.background = new Color("#080E1B");
const key = new DirectionalLight("#FFF5E9", 2.86), rim = new DirectionalLight("#A4C3FF", 1.55);
key.position.set(4, 7, 4);
rim.position.set(-5, 1, -3);
scene.add(key, rim, new HemisphereLight("#F3F6FF", "#B3C5F4", 1.21));
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new Vector2(), .15, .32, 1.36));
composer.addPass(new OutputPass());

const sky = new BufferGeometry();
let seed = 37;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
sky.setAttribute("position", new Float32BufferAttribute(
  Array.from({ length: 720 }, () => [rand(), -rand(), -900]).flat(), 3,
));
const stars = new Points(sky, new PointsMaterial({ size: 1.3, color: "#465773" }));
scene.add(stars);

const hull = new MeshLambertMaterial({ vertexColors: true });
const lights = new MeshBasicMaterial({ vertexColors: true });
lights.color.setScalar(3.5);
const fleet = new Map(ids.map(id => [id, model(id)]));
const slots: {
  frame: HTMLElement; base: Group; ship: Group; rotor: Mesh; id: Id; mini: boolean;
}[] = [];
function row(list: Id[], mini = false) {
  const section = document.createElement("section");
  section.className = `row${mini ? " mini" : single ? " detail" : ""}`;
  main.append(section);
  for (const id of list) {
    const brand = brands[id], detail = fleet.get(id)!;
    const link = document.createElement("a");
    link.href = single ? "ships.html" : `?ship=${id}`;
    link.title = brand.motif;
    link.className = "slot";
    link.innerHTML = `<span class="model"></span><strong style="color:${brand.chip}">${brand.name}</strong>`
      + (mini ? "" : `<small>${brand.label}</small>`);
    section.append(link);
    const base = new Group(), ship = new Group(), rotor = new Mesh(detail.moving, hull);
    ship.add(new Mesh(detail.body, hull), rotor, new Mesh(detail.glow, lights));
    ship.position.y = -detail.height / 2;
    base.rotation.x = params.has("top") ? Math.PI / 2 : mini ? .816 : .57;
    base.add(ship);
    scene.add(base);
    slots.push({ frame: link.querySelector(".model")!, base, ship, rotor, id, mini });
  }
}
if (single) {
  document.querySelector("nav span")!.outerHTML = `<a href="ships.html">← All ships</a>`;
  row([single]);
} else {
  document.querySelector("nav span")!.textContent = `${ids.length} providers`;
  const split = Math.ceil(ids.length / 2);
  row(ids.slice(0, split));
  row(ids.slice(split));
  main.insertAdjacentHTML("beforeend", "<footer>Flight scale<span>48 px</span></footer>");
  row(ids, true);
}

let spinning = !params.has("still") && !matchMedia("(prefers-reduced-motion)").matches;
let angle = Number(params.get("angle") ?? .685);
let then = 0;
function pose() {
  for (const { ship, rotor, id } of slots) {
    ship.rotation.y = angle;
    rotor.rotation.y = fleet.get(id)!.orbit ? angle * 6 : Math.sin(angle * 11) * (id === "lizard" ? .23 : .052);
  }
}
function resize() {
  const w = main.offsetWidth, h = main.offsetHeight;
  camera.right = w;
  camera.top = 0;
  camera.bottom = -h;
  camera.updateProjectionMatrix();
  stars.scale.set(w, h, 1);
  const ratio = Math.min(2, Math.max(1.35, devicePixelRatio));
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  composer.setPixelRatio(ratio);
  composer.setSize(w, h);
  pose();
  for (const { base, frame, mini } of slots) {
    const rect = frame.getBoundingClientRect();
    base.position.set(rect.left + scrollX + rect.width / 2, -rect.top - scrollY - rect.height / 2, 0);
    if (mini) {
      base.scale.setScalar(1);
      const size = new Box3().setFromObject(base, true).getSize(new Vector3());
      base.scale.setScalar(48 / Math.max(size.x, size.y));
    } else base.scale.setScalar(Math.min(rect.width, rect.height) / 3.06);
  }
  composer.render();
}
function animate(now: number) {
  angle += Math.min(150, now - then) * .000215;
  then = now;
  pose();
  composer.render();
}
function updateRotation() {
  pause.textContent = spinning ? "Pause rotation" : "Rotate ships";
  renderer.setAnimationLoop(spinning ? animate : null);
}
pause.onclick = () => { spinning = !spinning; updateRotation(); };
window.addEventListener("resize", resize);
resize();
updateRotation();
