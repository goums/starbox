import {
  CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { type Layout, type Point, random, tau } from "./layout";
import { Builder } from "./shapes";
import { village } from "./village";

const sea = "#2096ac";
const greens = ["#7fb64a", "#91bd50", "#72ad4e", "#80b754", "#a2c557", "#62a650"];
const foliage = ["#297755", "#379447", "#77af34", "#568b36", "#87b83b", "#419747"];
const crystals = ["#4cf4f2", "#77ceff", "#ad93fa", "#ffad65"];

function island(map: Layout, a: number) {
  const w = map.width + 9, d = map.depth + 8;
  return Math.pow((Math.cos(a) / w) ** 4 + (Math.sin(a) / d) ** 4, -.25)
    + Math.sin(a * 8) * 1.65 + Math.sin(a * 15 + 2) * .99 + Math.sin(a * 28) * .49;
}
function segment(p: Point, start: Point, end: Point) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const f = Math.max(0, Math.min(1, ((p.x - start.x) * dx + (p.z - start.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - start.x - dx * f, p.z - start.z - dz * f);
}
function meadow(map: Layout, range: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rnd = random(233);
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)];
  const coord = () => (rnd() - .5) * range * 2;
  const ellipse = (x: number, z: number, width: number, depth: number, fill: string, angle = 0) => {
    ctx.beginPath(); ctx.ellipse(x, z, width, depth, angle, 0, tau); ctx.fillStyle = fill; ctx.fill();
  };
  const coast = (size: number, fill: string) => {
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const a = i / 256 * tau, r = island(map, a) + size;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  ctx.translate(1024, 1024);
  ctx.scale(1024 / range, 1024 / range);
  ctx.fillStyle = sea;
  ctx.fillRect(-range, -range, 2 * range, 2 * range);
  coast(6, "#25a9bf"); coast(3.5, "#30bfcb"); coast(2.7, "#52cecf");
  coast(1.94, "#9fe8dc"); coast(1.59, "#62cbc0");
  for (let i = 0; i < 3500; i++) ellipse(coord(), coord(), .18 + rnd() * .68, .025 + rnd() * .027, "#e3fffa64", -.15);
  coast(1.04, "#e3fff1"); coast(.78, "#e7b767"); coast(.43, "#ffe1a0");
  coast(-.22, "#d9b15d"); coast(-.49, "#adc654"); coast(-1, "#7fb54d");
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 1900; i++) {
    const x = coord(), z = coord(), size = .5 + rnd() * 3;
    const tone = pick(greens) + "88";
    for (let j = 0; j < 3; j++) ellipse(x + rnd() * size, z + rnd() * size, size, size * .59, tone, -.36);
  }
  ctx.lineCap = "round";
  for (const [a, b] of map.roads) {
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.z);
    ctx.bezierCurveTo(mx - 1.8, mz + 2.9, mx + 2.5, mz - 2, b.x, b.z);
    const strokes: [number, string][] = [[2.3, "#c9c364"], [1.79, "#c69a51"], [1.59, "#edc174"], [.97, "#e5b569"]];
    for (const [w, color] of strokes) { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); }
  }
  for (const { x, z, radius: r, key, color } of map.bases) {
    ellipse(x, z, r, r, "#f8de8275");
    for (const [factor, fill] of [[.87, "#d4b55b"], [.7, "#dcaf5e"], [.52, "#ecc077"]] as const) {
      for (let i = 0; i < 14; i++) {
        const a = i * tau / 14;
        ellipse(x + Math.cos(a) * r * factor * .64, z + Math.sin(a) * r * factor * .64,
          r * factor * (.3 + rnd() * .15), r * factor * .39, fill, a);
      }
    }
    for (let i = 0; i < 95; i++) {
      const a = rnd() * tau, d = (.5 + rnd() * .52) * r;
      ellipse(x + Math.cos(a) * d, z + Math.sin(a) * d, .1 + rnd() * .47, .12 + rnd() * .18,
        rnd() < .47 ? "#e8c37799" : "#a1b65384", a);
    }
    for (let i = 0; i < 100; i++) {
      const a = rnd() * tau, d = Math.sqrt(rnd()) * r * .8;
      ellipse(x + Math.cos(a) * d, z + Math.sin(a) * d, .08 + rnd() * .16, .07 + rnd() * .09,
        rnd() < .47 ? "#f9df93a0" : "#ba8b4880", a);
    }
    ctx.beginPath(); ctx.arc(x, z, r + .16, 0, tau);
    ctx.strokeStyle = "#60422180"; ctx.lineWidth = .19; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = .109; ctx.stroke();
    ctx.strokeStyle = "#ffedac"; ctx.lineWidth = .091; ctx.setLineDash([.9, .38, .13, .38]); ctx.stroke(); ctx.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8;
      const px = x + Math.cos(a) * (r + .16), pz = z + Math.sin(a) * (r + .16);
      ellipse(px, pz, .31, .31, "#8e6527"); ellipse(px, pz, .23, .23, "#ffea90");
      ellipse(px, pz, .15, .15, color);
    }
    ellipse(x, z - 1.25, key ? 2.71 : 1.33, 1.97, "#4f351645");
  }
  for (let i = 0; i < 34000; i++) {
    const x = coord(), z = coord(), size = .06 + rnd() * .2;
    const dark = rnd() < .52;
    ctx.fillStyle = dark ? "#33563222" : "#fff79b46";
    ctx.beginPath(); ctx.moveTo(x, z); ctx.lineTo(x + size * 1.58, z + size * .3);
    ctx.lineTo(x + size * .53, z + size * .65); ctx.fill();
  }
  ctx.restore();
  return canvas;
}

function tree(b: Builder, x: number, z: number, s: number, rng: () => number) {
  const pick = (i: number) => foliage[Math.min(foliage.length - 1, i)];
  b.part("trunk", "#6e4831", x, .79 * s, z, s * .51, 1.66 * s, .51 * s);
  if (rng() < .64) {
    const i = rng() < .7 ? 0 : 3;
    b.part("cone", pick(i), x, s * 1.78, z, 2.23 * s, 2.1 * s, 2.18 * s, 0, rng());
    b.part("cone", pick(i + 1), x, s * 2.49, z, 1.91 * s, 1.86 * s, 1.84 * s, 0, rng());
    b.part("cone", i ? "#b1cc48" : "#70b53f", x, s * 3.16, z, 1.37 * s, 1.73 * s, 1.37 * s, 0, rng());
  } else {
    const autumn = rng() < .15;
    b.part("rock", autumn ? "#d17625" : "#477d32", x, s * 1.89, z, s * 2.85, s * 2.52, s * 2.75);
    b.ball(autumn ? "#ef9a22" : pick(1 + Math.floor(rng() * 4)), x - .33 * s, s * 2.49, z, s * 2.42, s * 2.24, s * 2.42);
    b.part("rock", autumn ? "#ffc030" : "#97c73a", x + .45 * s, s * 2.76, z + .19 * s, s * 1.85, s * 1.86, s * 1.74);
  }
}

export function terrain(map: Layout) {
  const range = Math.max(map.width, map.depth) + 19;
  const group = new Group(), b = new Builder(), rng = random(534857);
  const water = new Mesh(new PlaneGeometry(1100, 1100), new MeshBasicMaterial({ color: sea }));
  water.rotation.x = -Math.PI / 2; water.position.y = -.09;
  group.add(water);
  const canvas = meadow(map, range);
  const ctx = canvas.getContext("2d")!;
  const area = (map.width + 8) * (map.depth + 8) * 4;
  const shade = (x: number, z: number, r: number) => {
    ctx.beginPath(); ctx.ellipse(x, z, r, r * .86, 0, 0, tau);
    ctx.fillStyle = "#12362b48"; ctx.fill();
  };
  const spots: Point[] = [];
  for (let i = 0; i < Math.min(area * .43, 4800); i++) {
    const x = (rng() * 2 - 1) * (map.width + 11), z = (rng() * 2 - 1) * (map.depth + 11);
    const shore = island(map, Math.atan2(z, x)) - Math.hypot(x, z);
    if (shore < -3 || map.bases.some(b => Math.hypot(b.x - x, b.z - z) < b.radius + 1.22) ||
        map.roads.some(([a, b]) => segment({ x, z }, a, b) < 1.9)) continue;
    const s = .56 + rng() * .79;
    if (spots.some(p => Math.abs(x - p.x) < 1.27 * s && Math.abs(z - p.z) < 1.27 * s)) continue;
    if (shore > 1.6 && rng() + Math.sin(.57 * x) * .23 + Math.cos(.49 * z) * .17 > .39) {
      tree(b, x, z, s, rng);
      shade(x, z, .98 * s);
      spots.push({ x, z });
    } else if (rng() < .28) {
      const crystal = shore > -.8 && rng() < .17;
      const color = crystals[Math.floor(rng() * crystals.length)];
      for (let j = 0; j < 3; j++) {
        const px = x + (rng() - .5) * 1.16, pz = z + (rng() - .5) * 1.16;
        const size = s * (.41 + rng() * .91);
        if (crystal) b.part("gem", color, px, size * .68, pz, size * .76, size * 2, size * .73, rng() - .5, rng(), rng() - .5);
        else b.part("rock", j === 1 ? "#8c9082" : "#a6a392", px, .16 * size, pz, size, size * .93, size * 1.34, rng(), rng());
        shade(px, pz, size * .51);
      }
      spots.push({ x, z });
    }
  }
  for (let i = 0; i < Math.min(area * .74, 4800); i++) {
    const x = (rng() * 2 - 1) * (map.width + 9), z = (rng() * 2 - 1) * (map.depth + 9);
    if (island(map, Math.atan2(z, x)) - Math.hypot(x, z) < 1.34 ||
        map.bases.some(b => Math.hypot(b.x - x, b.z - z) < b.radius * .94) ||
        map.roads.some(([a, b]) => segment({ x, z }, a, b) < .98)) continue;
    const h = .11 + rng() * .39;
    for (let j = 0; j < 3; j++) {
      const dx = x + j * .079;
      b.triangle(j === 1 ? "#476f21" : "#abc737", [dx - .092, .01, z], [dx + .089, .01, z],
        [dx + rng() * .33 - .12, h * (.58 + rng() * .63), z - .12]);
    }
    if (rng() < .26) b.part("gem", rng() < .61 ? "#ffe342" : "#fff7db", x + .13, h, z, .21, .19, .2);
  }
  for (const base of map.bases) b.add(village(base), base.x, 0, base.z);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const ground = new Mesh(new PlaneGeometry(range * 2, range * 2), new MeshLambertMaterial({ map: texture }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  const props = new Mesh(b.geometry(), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  props.castShadow = true;
  props.receiveShadow = true;
  group.add(props);
  return {
    group, canvas, range,
    dispose() {
      for (const mesh of [water, ground, props]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      texture.dispose();
    },
  };
}
