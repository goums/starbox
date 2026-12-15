import type { ProviderId } from "../types";
import { colors } from "./layout";
import { Builder } from "./shapes";

const ink = "#22263c", leather = "#613227", wood = "#ae6035", ivory = "#fff5dc", white = "#fffdf7";
const gold = "#ffb926", cyan = "#54f2ff", rose = "#d94b6d", iron = "#464b61";
const sides = [-1, 1];

function eyes(b: Builder, x: number, y: number, z: number, size: number) {
  for (const s of sides) {
    b.ball(ink, s * x, y, z, size, size * 1.21, size * .82);
    b.ball(white, s * x + .014, y + size * .2, z + size * .31, size * .34);
  }
}
function wheels(b: Builder, x: number, z: number, d: number) {
  for (const s of sides) {
    b.part("cylinder", ink, x * s, d / 2, z, d, .23, d, 0, 0, 1.57);
    b.part("cylinder", gold, (x + .123) * s, d / 2, z, d * .53, .04, d * .53, 0, 0, 1.57);
    b.ball(iron, (x + .15) * s, d / 2, z, d * .23);
  }
}
function boots(b: Builder, x: number, color: string) {
  for (const s of sides) {
    b.box(iron, s * x, .31, 0, .17, .43, .19);
    b.ball(color, s * x, .16, s * .08 + .07, .37, .29, .51);
  }
}
function lens(b: Builder, y: number, z: number) {
  b.part("cylinder", iron, 0, y, z, .63, .22, .63, 1.57);
  b.part("cylinder", ink, 0, y, z + .11, .49, .07, .49, 1.57);
  b.ball("#157bba", 0, y, z + .16, .36, .36, .16);
  b.ball(cyan, .06, y + .07, z + .23, .13);
}

export function model(id: ProviderId) {
  const b = new Builder(), a = new Builder();
  const c = colors[id];
  let height = 1.8, orbit = false;
  switch (id) {
    case "boat":
      b.part("cylinder", "#1abedc", 0, .045, 0, 1.5, .08, 2.06);
      b.part("ring", "#adffff", 0, .105, 0, 1.49, 2, 1.26, 1.57);
      b.part("taper", leather, 0, .33, 0, 1.16, .44, 1.81, Math.PI);
      b.part("cylinder", c, 0, .53, 0, 1.23, .18, 1.87);
      b.part("cylinder", wood, 0, .63, 0, 1.1, .08, 1.67);
      for (const s of sides) for (const z of [-.34, 0, .34]) b.ball(gold, s * .547, .48, z, .1);
      a.box(leather, 0, 1.37, -.09, .09, 1.61, .09);
      a.box(wood, 0, 1.89, -.08, 1.36, .075, .09);
      for (let i = 0; i < 5; i++) {
        const y = .97 + i * .193;
        const z = .03 + .2 * Math.sin((i + .5) / 5 * Math.PI);
        a.box(i === 1 || i === 4 ? c : ivory, 0, y, z, 1.34 - .05 * i, .22, .11, (2 - i) * .275);
      }
      a.triangle("#ff4a28", [0, 2.37, -.1], [0, 2.06, -.1], [.68, 2.24, -.15]);
      height = 2.32;
      break;
    case "munito":
      wheels(b, .58, -.13, .88);
      b.box(leather, 0, .46, 0, .94, .28, 1.35);
      b.box(c, 0, .68, -.06, 1.04, .22, 1.32);
      for (const s of sides) b.box(c, s * .44, .87, -.1, .17, .45, .78);
      a.ball(iron, 0, .96, -.24, .92);
      a.part("cylinder", iron, 0, 1.13, .34, .68, 1.19, .68, 1.26);
      a.part("cylinder", c, 0, 1.27, .78, .79, .29, .79, 1.26);
      a.part("cylinder", gold, 0, 1.32, .93, .8, .075, .8, 1.26);
      a.part("cylinder", ink, 0, 1.34, .98, .53, .05, .53, 1.26);
      a.ball("#ff873d", 0, 1.31, -.46, .2);
      break;
    case "briq":
      boots(b, .26, c);
      b.box("#bb4616", 0, .68, 0, .82, .64, .65);
      b.box(c, 0, .82, 0, .96, .39, .7);
      for (const s of sides) {
        a.box(c, s * .61, .72, 0, .28, .5, .41);
        a.box(iron, s * .61, .47, .1, .27, .23, .32);
        for (const t of sides) b.part("cylinder", c, s * .31, 1.75, t * .2, .29, .15, .29);
      }
      b.box(c, 0, 1.37, 0, 1.25, .64, .9);
      b.box(ink, 0, 1.37, .46, .95, .38, .08);
      for (const s of sides) b.box(cyan, s * .24, 1.4, .51, .16, .19, .04);
      break;
    case "instabox":
      boots(b, .32, leather);
      b.box("#c8823a", 0, .93, 0, 1.31, 1.03, 1.01);
      b.box(c, 0, 1.26, 0, 1.34, .4, 1.05);
      b.box("#ffe7a1", 0, 1.47, 0, .27, .023, 1.06);
      b.box(ink, -.42, 1.25, .54, .24, .15, .08);
      a.box(iron, .32, 1.57, .28, .47, .27, .23);
      a.box(white, .32, 1.57, .41, .38, .2, .05);
      lens(b, .9, .58);
      break;
    case "luxor":
      b.part("cylinder", "#e4a357", 0, .08, 0, 1.78, .15, 1.78);
      b.box(leather, 0, .24, 0, 1.19, .18, 1.19);
      b.box(gold, 0, .37, 0, 1.03, .13, 1.03);
      a.part("roof", c, 0, 1.03, 0, .86, 1.13, .86);
      a.part("spire", "#ffdd4f", 0, 1.9, 0, .55, .59, .55);
      for (const s of sides) {
        a.part("gem", "#164463", 0, 1.04, s * .34, .37, .59, .22);
        a.part("gem", cyan, 0, 1.04, s * .41, .22, .35, .16);
      }
      height = 2.2; orbit = true;
      break;
    case "agents37":
      boots(b, .24, ink);
      b.part("taper", c, 0, .8, 0, 1.15, 1.02, .92);
      b.box(ivory, 0, 1.05, .366, .26, .43, .06, -.13);
      b.box(rose, 0, 1.05, .407, .111, .39, .05, -.13);
      for (const s of sides) {
        a.ball(c, s * .47, .85, 0, .33, .77, .42);
        a.ball(ink, s * .49, .57, .06, .28);
      }
      b.ball("#df945e", 0, 1.49, 0, .94, .82, .94);
      b.box(ink, 0, 1.52, .38, .93, .24, .14);
      for (const s of sides) b.box("#728fa8", s * .24, 1.55, .455, .13, .04, .03);
      b.part("cylinder", ink, 0, 1.78, 0, 1.46, .11, 1.43, .04, 0, -.09);
      b.part("taper", c, 0, 1.99, 0, 1.01, .41, .99, .04, 0, -.09);
      b.part("cylinder", ink, 0, 1.9, 0, .98, .12, .95, .04, 0, -.09);
      height = 2.22;
      break;
    case "runcloud":
      boots(b, .32, c);
      b.ball(c, 0, .91, 0, 1.68, 1.04, 1.1);
      for (const s of sides) b.ball("#c6efff", .49 * s, 1.13, 0, .88, .82, 1);
      b.ball("#e2f8ff", -.03, 1.3, .04, 1.11, 1.19, 1.24);
      eyes(b, .22, 1.2, .58, .18);
      a.triangle(gold, [.17, .96, .62], [-.24, .54, .64], [.09, .56, .66]);
      a.triangle(gold, [-.09, .68, .66], [-.2, .18, .65], [.27, .67, .65]);
      break;
    case "lizard":
      b.ball("#17975b", 0, .53, -.19, .91, .89, 1.59);
      for (const s of sides) for (const t of sides)
        b.ball(c, .46 * s, .23, .42 * t, .43, .38, .47);
      a.part("cone", c, 0, .57, -1, .63, 1.31, .63, -1.28);
      b.ball(c, 0, .86, .53, 1.32, 1.05, 1.19);
      b.ball("#c1ee75", 0, .63, .79, 1.02, .48, .87);
      for (const s of sides) b.ball(white, s * .355, 1.19, .77, .52, .59, .53);
      eyes(b, .36, 1.22, 1, .29);
      for (let i = 0; i < 3; i++) b.part("cone", "#b4f542", 0, 1.03 - i * .115, -.06 - .31 * i, .36, .48, .35);
      height = 1.5;
      break;
    case "celesto":
      b.ball("#513795", 0, .7, 0, 1.41, .67, 1.41);
      b.ball("#8eecff", 0, 1.15, 0, 1.16, 1.11, 1.16);
      b.part("taper", c, 0, .93, 0, 1.95, .36, 1.95);
      b.part("cylinder", "#8157dd", 0, .76, 0, 1.93, .12, 1.93);
      for (let i = 0; i < 8; i++) b.ball(gold, .929 * Math.sin(i * .7854), .81, .929 * Math.cos(i * .7854), .16);
      eyes(b, .19, 1.33, .479, .17);
      a.part("gem", gold, .84, 1.77, 0, .32, .8, .32);
      a.part("gem", "#fff282", .84, 1.77, 0, .75, .33, .33);
      height = 2.07; orbit = true;
      break;
    case "superserve":
      boots(b, .23, rose);
      b.part("roof", c, 0, .84, -.4, 1.48, 1.12, .62, .25);
      b.part("taper", ivory, 0, .82, 0, .89, .81, .76);
      for (const s of sides) b.ball(c, s * .105, 1.05, .347, .24, .22, .15);
      b.ball(c, 0, 1.51, 0, 1.15, .89, 1.07);
      b.ball(ink, 0, 1.5, .32, .95, .58, .54);
      for (const s of sides) b.ball(cyan, s * .21, 1.5, .55, .13, .19, .11);
      b.ball("#ffbad3", 0, 1.98, 0, .31);
      a.box(iron, .58, .84, .09, .58, .18, .21, 0, 0, -.13);
      a.part("cylinder", gold, .9, .99, .22, .88, .1, .88);
      a.ball(ivory, .9, 1.06, .22, .68, .54, .68);
      a.ball(gold, .9, 1.37, .22, .135);
      height = 2.12;
      break;
    case "orble":
      b.part("gem", "#11767f", 0, .6, 0, .89, 1, .89);
      b.ball(c, 0, 1.12, 0, 1.39);
      b.ball("#bafff8", .16, 1.44, .48, .46);
      a.part("ring", "#95fff0", 0, 1.04, 0, 2, 2, 1.43, 1.08);
      a.part("ring", "#ffe68b", 0, 1.04, 0, 1.95, 1.95, 1.14, 2.22);
      a.part("gem", white, .96, 1.04, 0, .29, .53, .29);
      height = 1.93; orbit = true;
      break;
    case "depot":
      for (const z of [-.53, .5]) wheels(b, .53, z, .54);
      b.box("#cf7626", 0, .41, 0, 1.09, .31, 1.65);
      b.box(iron, 0, .86, .51, 1.02, .78, .63);
      b.box("#85dafa", 0, .98, .55, 1.04, .35, .6);
      b.box(gold, 0, 1.22, .5, 1.14, .15, .77);
      for (const s of sides) b.box(ivory, s * .34, .61, .84, .22, .16, .06);
      a.box(c, 0, 1.03, -.35, 1.16, 1, 1);
      for (let i = 0; i < 5; i++) a.box("#704331", 0, 1.03, -.79 + i * .22, 1.22, 1.05, .06);
      height = 1.56;
      break;
    case "styne":
      b.ball("#f5779a", 0, .69, -.19, 1.36, 1.18, 1.56);
      for (const s of sides) {
        for (const t of sides) b.ball(rose, s * .37, .25, t * .41, .34, .48, .36);
        b.part("spire", rose, s * .42, 1.37, .42, .41, .55, .43, .13, .3, -.27 * s);
      }
      b.ball(c, 0, .94, .445, 1.38, 1.16, 1.17);
      eyes(b, .315, 1.08, .91, .155);
      b.part("cylinder", "#ff678f", 0, .816, 1.018, .66, .215, .44, 1.57);
      for (const s of sides) b.ball("#902447", s * .128, .82, 1.124, .11, .16, .06);
      a.part("ring", c, 0, .9, -1, .41, .41, 1.28, 0, .4);
      height = 1.64;
      break;
  }
  return { body: b.geometry(), moving: a.geometry(), height, orbit };
}
