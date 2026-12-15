import { CanvasTexture, SRGBColorSpace } from "three";
import { corner, deckAspect, outline, random, tau } from "./layout";
import { Builder } from "./shapes";

const h = 10, w = h * deckAspect, cut = h * corner;
const steel = "#43516a", iron = "#253145", dark = "#0e192b", trim = "#8997a6";
const ice = "#71ddff", amber = "#ff9a32";

export function deckTexture(damaged: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1550; canvas.height = 1000;
  const g = canvas.getContext("2d")!, rng = random(damaged ? 6527 : 8232);
  g.translate(canvas.width / 2, canvas.height / 2);
  g.scale(50, 50);
  function rect(x: number, z: number, width: number, height: number, color: string) {
    g.fillStyle = color; g.fillRect(x, z, width, height);
  }
  function path(points: number[][]) {
    g.beginPath();
    for (const [x, z] of points) g.lineTo(x, z);
    g.closePath();
  }
  function border(inset: number, color: string, line: number) {
    path(outline(w - inset, h - inset, cut - .5858 * inset));
    g.strokeStyle = color; g.lineWidth = line; g.stroke();
  }
  path(outline(w, h, cut)); g.clip();
  rect(-w, -h, w * 2, h * 2, "#101c2d");
  const panels = damaged ? ["#53454a", "#3a3b45", "#4d4142", "#48474a", "#354052"]
    : ["#364358", "#3b4b5f", "#39485e", "#3b495c", "#435269"];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 10; col++) {
      const x = -w + col * 3.1, z = -h + row * 2.5;
      g.save(); g.translate(x, z);
      const fault = damaged && rng() < .11;
      const plate = panels[Math.floor(rng() * panels.length)];
      path(outline(1.51, 1.21, .17).map(([a, b]) => [a + 1.55, b + 1.25]));
      g.fillStyle = fault ? "#1e2330" : plate; g.fill();
      g.lineWidth = .025; g.strokeStyle = "#adbdcc61"; g.stroke();
      rect(.21, .065, 2.68, .027, "#e2efff33");
      rect(.22, 2.385, 2.66, .055, "#121b2b87");
      for (const s of [.22, 2.83]) for (const t of [.23, 2.2]) rect(s, t, .064, .064, "#121b2b");
      if (fault || rng() < .13) {
        rect(.48, .7, 2.13, 1.1, "#00081283");
        for (let i = 0; i < 9; i++) rect(.57 + i * .22, .78, .115, .95, fault ? "#744f38" : "#415166");
      } else {
        rect(.47, .19, .73, .085, "#102138a6");
        rect(.47, .27, .73, .022, "#abb6bc88");
        if (rng() < .46) for (let i = 0; i < 3; i++) rect(2.15 + i * .14, 2.13, .085, .12, "#afc6d35e");
      }
      g.restore();
    }
  }
  for (let i = 0; i < 4; i++) {
    g.save(); g.rotate(i * Math.PI / 2);
    const end = i % 2 ? w : h;
    rect(-1.67, 3, 3.34, end - 3, "#0e182b48");
    for (const s of [-1, 1]) {
      rect(s * 1.68, 3, .065, end - 3, "#d6e6f071");
      for (let j = 3.5; j < end - 1; j += 1.2) rect(s * 1.51, j, .048, .68, "#ffca6199");
    }
    for (let j = 0; j < 3; j++) {
      const z = end - 2 - j * .46;
      path([[-.54, z], [0, z + .23], [.54, z], [.54, z + .19], [0, z + .42], [-.54, z + .19]]);
      g.fillStyle = "#dbeffe70"; g.fill();
    }
    g.restore();
  }
  const shade = g.createRadialGradient(0, 0, 2, 0, 0, 6);
  shade.addColorStop(0, "#000717e6"); shade.addColorStop(1, "#020d2600");
  g.fillStyle = shade; g.fillRect(-6, -6, 12, 12);
  for (const r of [3.7, 3.87]) {
    g.beginPath(); g.arc(0, 0, r, 0, tau); g.lineWidth = .055; g.strokeStyle = "#8bb3d686"; g.stroke();
  }
  border(.54, "#0d1929", 1.1);
  border(.54, damaged ? "#775347" : "#5d6c7b", .86);
  border(.84, "#c2cedd", .055);
  border(1.28, "#b6cdea9c", .053);
  const corners = outline(w - .54, h - .54, cut - .316);
  for (let i = 0; i < corners.length; i++) {
    const [x, z] = corners[i], [a, b] = corners[(i + 1) % corners.length];
    const length = Math.hypot(a - x, b - z);
    g.save(); g.translate(x, z); g.rotate(Math.atan2(b - z, a - x));
    const stripe = i % 2 ? length - 1.4 : 3.8;
    const start = (length - stripe) / 2;
    rect(start - .22, -.32, stripe + .44, .64, "#131a24");
    for (let j = start; j < start + stripe - .28; j += .62) {
      path([[j, .29], [j + .34, -.29], [j + .61, -.29], [j + .27, .29]]);
      g.fillStyle = damaged ? "#d9782d" : "#f9b73e"; g.fill();
    }
    for (let j = .17; j < length; j += 1.44) rect(j, .67, .105, .19, "#bdcede9c");
    g.restore();
  }
  if (damaged) {
    for (let i = 0; i < 26; i++) {
      g.save(); g.translate((rng() - .5) * 29, (rng() - .5) * 19); g.rotate(rng() * tau);
      const burn = g.createRadialGradient(0, 0, 0, 0, 0, 2.2);
      burn.addColorStop(0, "#140e12e0"); burn.addColorStop(.6, "#63291257"); burn.addColorStop(1, "#38151200");
      g.fillStyle = burn; g.fillRect(-2.2, -2.2, 4.4, 4.4);
      for (let j = 0; j < 9; j++) rect(rng() - 1.5, rng() - .5, rng() * 2, rng() * .07, "#0b1019be");
      g.restore();
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  return map;
}

export function deck(damaged: boolean) {
  const hull = new Builder(), lamps = new Builder(), paint = new Builder();
  const brace = damaged ? "#925538" : steel, lamp = damaged ? amber : ice;
  hull.slab(dark, 0, -1.53, 0, w * 2 - 1.6, 1.6, h * 2 - 1.6, cut);
  hull.slab(brace, 0, -1.08, 0, w * 2 - .55, .38, h * 2 - .55, cut);
  hull.slab(dark, 0, -.72, 0, w * 2, .51, h * 2, cut);
  hull.slab(steel, 0, -.25, 0, w * 2, .46, h * 2, cut);
  for (let i = 0; i < 4; i++) {
    const edge = new Builder(), bulbs = new Builder(), band = new Builder();
    const length = (i % 2 ? h : w) - cut, front = i % 2 ? w : h;
    for (const sign of [-1, 1]) {
      const x = sign * (length + 2.3) / 2, span = length - 2.3;
      band.box("#ffffff", x, -.28, front, span, .28, .07);
      bulbs.box(lamp, x, -.65, front, span, .088, .065);
      for (let j = 0; j < 3; j++) {
        const dx = x + (j - 1) * span * .43;
        edge.box(brace, dx, -.95, front, .59, 1.83, .51);
        edge.box(trim, dx, -.06, front - .18, .61, .34, .92);
        bulbs.box(j === 1 ? amber : lamp, dx, .12, front - .2, .29, .04, .49);
      }
      if (i % 2) continue;
      const v = sign * (length - 1.52);
      edge.slab(dark, v, .22, front - .94, 3.16, .5, 1.12, .22);
      for (let j = 0; j < 8; j++) edge.box(steel, v + j * .34 - 1.2, .53, front - .94, .22, .18, .91, -.25);
      bulbs.box(lamp, v, .33, front - .36, 2.48, .105, .08);
    }
    const angle = i * Math.PI / 2;
    hull.add(edge, 0, 0, 0, 1, angle); lamps.add(bulbs, 0, 0, 0, 1, angle); paint.add(band, 0, 0, 0, 1, angle);
    const sx = i < 2 ? 1 : -1, sz = i % 3 ? -1 : 1;
    const x = sx * (w - cut / 2), z = sz * (h - cut / 2), yaw = Math.atan2(sx, sz);
    hull.box(dark, x, -1.12, z, 6.4, 1.54, .4, 0, yaw);
    paint.box("#ffffff", x * 1.01, -.38, z * 1.01, 5.7, .38, .34, 0, yaw);
    lamps.box(lamp, x * 1.018, -.88, z * 1.03, 4, .16, .2, 0, yaw);
    for (const s of [-1, 1]) {
      const a = x + s * sz * 1.88, b = z - s * sx * 1.88;
      hull.box(brace, a, -.87, b, .76, 2.43, .94, 0, yaw);
      lamps.box(amber, a, .39, b, .42, .1, .45, 0, yaw);
    }
  }
  return { hull, paint, lamps };
}

export function causeway() {
  const hull = new Builder(), lamps = new Builder();
  hull.box(dark, 0, -.8, 0, 4.2, .95, 10);
  hull.box(steel, 0, -.28, 0, 4.6, .4, 10);
  for (let i = 0; i < 10; i++) {
    const z = i - 4.5;
    hull.box(i % 2 ? "#5c6b7d" : "#556474", 0, -.092, z, 3.52, .135, .945);
    hull.box(iron, 0, -.006, z, .15, .02, .56);
    for (const s of [-1, 1]) {
      hull.box("#e8ac47", s * 1.52, -.01, z, .1, .03, .94);
      hull.box(iron, s * 1.97, .05, z, .49, .44, .94);
      if (i % 2 === 0) {
        hull.box(trim, s * 1.97, .34, z, .31, .55, .27);
        lamps.box(ice, s * 1.97, .67, z, .31, .14, .35);
      }
    }
  }
  for (const s of [-1, 1]) {
    hull.box(trim, s * 1.97, .5, 0, .17, .12, 10);
    lamps.box(ice, s * 2.11, -.33, 0, .1, .115, 9.4);
  }
  return { hull, lamps };
}
