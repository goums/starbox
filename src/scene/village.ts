import { Color } from "three";
import { type Base, hash, random } from "./layout";
import { Builder } from "./shapes";

const dark = "#492f2d", oak = "#92542c", sand = "#fee0a3", cream = "#fff1c3", gold = "#ffbc31";
const gray = "#818086", stone = "#aaa394";
const sides = [-1, 1];
const shade = (color: string, value: number) => "#" + new Color(color).multiplyScalar(value).getHexString();

function tent(color: string, rough: boolean) {
  const b = new Builder();
  for (const s of sides) {
    b.box(rough ? "#bb8156" : cream, .53 * s, .73, 0, .105, 1.9, 2.12, 0, 0, Math.PI * .19 * s);
    b.box(color, .54 * s, .73, .81, .145, 1.94, .26, 0, 0, Math.PI * .19 * s);
    b.box(dark, s * 1.18, .27, 1, .091, .57, .09, 0, 0, -.17 * s);
  }
  b.triangle(dark, [-.96, .01, 1], [.96, .01, 1], [0, 1.5, 1]);
  b.triangle(sand, [-.96, .01, -1], [.96, .01, -1], [0, 1.5, -1]);
  b.box(oak, 0, 1.53, 0, .11, .12, 2.58);
  b.box(dark, 0, .89, 1.12, .1, 1.78, .1);
  return b;
}
function flag(b: Builder, x: number, z: number, y: number, color: string, rough = false) {
  b.part("cylinder", dark, x, y - .98, z, .079, 2.13, .079);
  b.part("gem", gold, x, y + .1, z, .22, .4, .22);
  const p = [x, y, z], q = [x, y - .73, z], r = [x + 1.26, y - .33, z - .24];
  if (rough) {
    b.triangle(color, p, q, r);
    b.triangle(color, q, [x + .87, y - .86, z], [x + .57, y - .4, z]);
  } else {
    b.triangle(color, p, q, [x + 1.55, y - .23, z - .3]);
    b.triangle(gold, q, [x + 1.55, y - .23, z - .3], [x, y - .62, z + .02]);
  }
}
function hall(color: string, variant: number) {
  const b = new Builder();
  const roof = shade(color, .74), trim = shade(color, .35);
  b.box(gray, 0, .29, 0, 3.35, .59, 2.93);
  b.box(stone, 0, .58, 0, 3.46, .22, 3.08);
  b.box(sand, 0, 1.41, 0, 3.15, 1.59, 2.78);
  for (const s of sides) {
    for (const t of sides) b.box(dark, 1.5 * s, 1.44, t * 1.34, .21, 1.72, .23);
    b.box(dark, s * .65, 1.4, 1.409, .14, 1.59, .15);
    b.box(dark, s * 1.055, 1.46, 1.397, .56, .77, .13);
    b.box("#ffae28", s * 1.055, 1.46, 1.465, .4, .59, .04);
    b.box(oak, s * 1.055, 1.46, 1.495, .068, .68, .04);
    for (const t of sides) b.box(oak, 1.57 * s, 1.41, .64 * t, .15, 1.9, .14, t * .74);
    b.box(oak, s * 1.594, 1.41, 0, .15, 1.54, .15);
  }
  b.box(dark, 0, .86, 1.48, 1.12, 1.72, .23);
  for (const s of sides) b.box(oak, s * .217, .76, 1.62, .38, 1.47, .07);
  b.box("#7d4930", 0, 1.6, 1.63, 1.37, .21, .35);
  b.box(stone, 0, .1, 1.74, 1.48, .21, .62);
  for (const y of [.45, 1.18]) b.box(dark, 0, y, 1.68, .93, .095, .062);
  b.ball(gold, .17, .81, 1.74, .12);
  b.box(dark, 0, 2.16, 0, 3.78, .29, 3.44);
  b.box(gold, 0, 2.3, 0, 3.89, .11, 3.49);
  b.part("roof", trim, 0, 2.86, 0, 3.98, 1.1, 3.59);
  b.part("roof", roof, 0, 3.08, 0, 3.53, 1.18, 3.21);
  b.part("roof", color, 0, 3.35, 0, 2.81, 1, 2.5);
  b.box(trim, 0, 3.81, 0, 1.59, .18, 1.4);
  b.part("spire", color, 0, 2.55, 1.5, 1.9, 1.22, 1.07);
  b.part("gem", gold, 0, 2.46, 1.968, .5, .64, .21);
  const side = variant % 2 ? 1 : -1;
  b.box(gray, -side * 1.19, 3.29, -.62, .46, 1.64, .49);
  b.box(stone, -side * 1.19, 4.14, -.62, .59, .22, .64);
  if (variant % 3 !== 1) {
    const x = side * 1.38;
    b.part("cylinder", stone, x, 1.84, -.82, 1.57, 3.68, 1.57);
    b.part("cylinder", dark, x, 3.74, -.82, 1.76, .23, 1.76);
    b.part("cylinder", gold, x, 3.9, -.82, 1.95, .15, 1.95);
    b.part("cone", roof, x, 4.73, -.82, 2.07, 1.62, 2.07);
    b.part("cone", color, x, 4.99, -.82, 1.72, 1.61, 1.72);
    flag(b, x, -.82, 6.52, color);
  } else {
    b.box(cream, 0, 4.17, 0, 1.23, .78, 1.17);
    b.box(dark, 0, 4.22, .59, .41, .6, .06);
    b.box(dark, 0, 4.57, 0, 1.65, .14, 1.55);
    b.part("spire", color, 0, 5.11, 0, 1.78, 1.07, 1.71);
    flag(b, 0, 0, 6.45, color);
  }
  return b;
}

export function village(base: Base) {
  const { key, radius, color } = base;
  const b = new Builder(), rng = random(hash(key)), rough = !key;
  const paint = rough ? "#b55936" : color;
  if (rough) {
    b.add(tent(paint, true), 0, 0, -2.64, 1.37, .16);
    flag(b, -1.49, -1.42, 3, "#9c4431", true);
    for (let i = 0; i < 8; i++) {
      b.part("rock", gray, .87 * Math.sin(i * .785), .15, .87 * Math.cos(i * .785), .53, .42, .49);
      b.part("cone", i % 2 ? "#ff6b19" : "#ffd238", .36 * Math.sin(i * .785), .58,
        .36 * Math.cos(i * .785), .57, 1 + .75 * rng(), .57, rng() * .57, i);
    }
  } else b.add(hall(color, hash(key)), 0, 0, -1.41, .94, -.13);
  for (const s of sides) {
    b.add(tent(paint, rough), 3.12 * s, 0, -3.15, .9 + rng() * .2, -.6 * s + (rough ? -.4 : 0));
    for (let i = 0; i < 4; i++) {
      const x = s * (2 + rng() * .81), z = -1.18 + rng() * 1.31;
      if (i % 2) {
        b.part("cylinder", oak, x, .32, z, .54, .64, .54);
        for (const y of [.15, .51]) b.part("cylinder", dark, x, y, z, .57, .079, .57);
      } else {
        b.box(oak, x, .31, z, .64, .62, .64);
        b.box("#c08a47", x, .34, z + .327, .75, .11, .05, 0, 0, .76);
      }
    }
    for (let i = 0; i < (rough ? 5 : 10); i++) {
      const a = .18 + i * .39 / radius, h = (rough ? .4 : .86) + rng() * .45;
      const x = s * Math.sin(a) * radius, z = -Math.cos(a) * radius;
      b.part("trunk", i % 2 ? oak : "#a96d39", x, h * .5, z, .4, h, .4);
      b.part("cone", "#e2a75c", x, h + .13, z, .27, .29, .27);
    }
  }
  return b;
}
