import { Color } from "three";
import type { Combat, CombatHooks } from "../factions";
import type { ProviderId, Unit } from "../types";
import type { Actor, createArmy } from "./army";
import { brands } from "./brand";
import { clamp, random, tau } from "./layout";
import { reach } from "./station";

type Effects = ReturnType<typeof createArmy>["fx"];
const orange = new Color("#ff721f"), hot = new Color("#fff2c0"), soot = new Color("#180e12");
const metal = new Color("#605256"), cinder = new Color("#392e32"), tint = new Color();
const impactTime = 3.72;

function smooth(t: number) {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
}

function explosion(fx: Effects, rng: () => number, victim: Actor) {
  const shards = Array.from({ length: 40 }, (_, i) => {
    const angle = (i + rng()) * tau / 40, speed = 2.3 + rng() * 5.8;
    return { dx: Math.cos(angle) * speed, dz: Math.sin(angle) * speed, vy: 1.2 + rng() * 5.1,
      spin: 2 + rng() * 6, size: .11 + rng() * .24, life: 3 + rng() * 1.16, angle };
  });
  let x = 0, y = 0, z = 0, s = 1;
  return {
    ignite() { x = victim.x; y = victim.center; z = victim.z; s = victim.size; },
    draw(t: number) {
      const burn = Math.max(0, 1 - t / 1.05), fade = Math.max(0, 1 - t / 4.1);
      fx.scorch.add(soot, x, .084, z, s * 5.4 * Math.sqrt(fade));
      if (burn) {
        const wave = s * (1.2 + Math.sqrt(t) * 12);
        fx.portal.add(tint.copy(orange).multiplyScalar(burn * 3), x, .19, z, wave);
        fx.halo.add(tint.copy(orange).multiplyScalar(burn * 5), x, y, z, s * (6 + t * 5));
        fx.halo.add(tint.copy(hot).multiplyScalar(burn ** 5 * 9), x, y + s, z, s * 12, 1, s * 1.4);
        fx.spark.add(tint.copy(hot).multiplyScalar(6 * burn), x, y + s * .56, z, s * burn * 2.96);
      }
      for (let i = 0; i < shards.length; i++) {
        const v = shards[i];
        if (i < 9 && t < 2.8) {
          const r = s * (.62 + t * .68) * (1 - smooth((t - 1.1) / 1.7));
          const px = x + s * v.dx * .14, pz = z + s * v.dz * .14, py = y + s * (.29 + t * v.vy * .46);
          fx.smoke.add(i % 2 ? metal : cinder, px, py, pz, r, r, r, t, v.angle, t);
          if (burn) {
            fx.halo.add(tint.copy(orange).multiplyScalar(3 * burn), px, py + r * .39, pz, r * 4.3);
            fx.spark.add(tint.copy(orange).lerp(hot, burn * .71).multiplyScalar(2 * burn),
              px, py, pz, r * 1.74 * burn, r * 2 * burn, r * 1.74 * burn, t, v.angle, -t);
          }
        }
        if (i % 2) {
          if (!burn) continue;
          const r = s * t * 1.43, w = s * burn * .12;
          fx.spark.add(tint.copy(orange).lerp(hot, burn).multiplyScalar(4), x + v.dx * r,
            y + s * t * (v.vy - 3 * t), z + v.dz * r, w, w, w * 10, -.3, Math.PI / 2 - v.angle);
        } else if (t < v.life) {
          const fly = Math.min(t, (v.vy + Math.sqrt(v.vy * v.vy + 12 * y / s)) / 6);
          const r = s * (1 - Math.exp(-1.83 * fly)) * .82, w = s * v.size * Math.min(1, v.life - t);
          fx.debris.add(tint.copy(i % 4 ? cinder : metal).lerp(orange, burn ** 4),
            x + v.dx * r, Math.max(w * .55, y + s * fly * (v.vy - 3 * fly)), z + v.dz * r,
            w * 1.64, w, w * .67, v.spin * fly, v.angle, -v.spin * fly);
        }
      }
    },
  };
}

function volley(fx: Effects, from: Actor, to: Actor, color: Color, age: number) {
  const dx = to.x - from.x, dy = to.center - from.center, dz = to.z - from.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < .1) return;
  const rx = Math.acos(dy / d), ry = Math.atan2(dx, dz);
  const power = clamp(1 - age / .29, 0, 1);
  const x = from.x + dx / 2, y = from.center + dy / 2, z = from.z + dz / 2;
  const width = .08 + .1 * power;
  fx.laser.add(tint.copy(color).multiplyScalar(2 * power), x, y, z, width, d, width, rx, ry);
  fx.laser.add(tint.copy(color).multiplyScalar(.23 * power), x, y, z, width * 3.6, d, width * 3.6, rx, ry);
  fx.halo.add(tint.copy(color).multiplyScalar(2 * power), to.x, to.center + .36, to.z, 2.65);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + to.phase, r = .44 + age * (3 + i * .78);
    fx.spark.add(tint.copy(color).multiplyScalar(3 * power), to.x + Math.sin(a) * r,
      to.center + age * (i - 1), to.z + Math.cos(a) * r, .1 * power, .1 * power, .89 * power, -.46, a);
  }
}

export function createCombat(actors: Map<string, Actor>, shown: (u: Unit) => boolean, fx: Effects) {
  const active = new Set<ReturnType<typeof battle>>();
  let cooldown = 0, disposed = false;
  const available = (a: Actor) => !a.death && shown(a.unit) && a.unit.state !== "stopped";

  function squad(id: ProviderId, n: number, kill: boolean, rng: () => number) {
    const list: { actor: Actor; rank: number }[] = [];
    for (const a of actors.values()) {
      if (a.unit.provider !== id || a.flight || !available(a) || !kill && a.unit.state === "sleeping") continue;
      const rank = a.unit.state !== "running" ? 2 : a.slot.spin ? 0 : 1;
      list.push({ actor: a, rank: rank + rng() });
    }
    return list.sort((a, b) => a.rank - b.rank).slice(0, n).map(x => x.actor);
  }

  function battle(left: Actor[], right: Actor[], kill: boolean, hooks: CombatHooks, rng: () => number) {
    const all = [...left, ...right], target = right[0];
    const blast = kill ? explosion(fx, rng, target) : undefined;
    const duration = kill ? 7.89 : 8.5 + rng() * 1.47;
    const phase = rng() * tau, direction = rng() > .5 ? 1 : -1;
    const aColor = new Color(brands[left[0].unit.provider].glow);
    const bColor = new Color(brands[target.unit.provider].glow);
    let elapsed = 0, impacted = false, shot = -1, shotAge = 1;
    for (const a of all) {
      a.flight = { x: a.x, z: a.z, y: a.slot.spin ? 1.48 : .24, mix: a === target && kill ? 1 : 0,
        heading: a.angle, flash: 0, returning: false };
    }
    function release(a: Actor) {
      a.flight = undefined;
      a.slot = a.port.slots.get(a.unit.id) ?? a.slot;
    }
    function impact() {
      if (!blast || impacted) return;
      impacted = true;
      blast.ignite();
      hooks.onImpact?.();
    }
    function valid() {
      for (const a of all) {
        if (a === target && impacted && !a.death && shown(a.unit)) continue;
        if (!available(a) || !kill && a.unit.state === "sleeping") return false;
      }
      return true;
    }
    function formation(wing: Actor[], other: Actor[], side: number, cx: number, cz: number, angle: number) {
      for (let i = 0; i < wing.length; i++) {
        const a = wing[i], f = a.flight!, opponent = other[i % other.length];
        const k = elapsed - i * .13, returning = elapsed > duration - (kill ? 3.86 : 2.63);
        const mix = smooth(k / 2.13) * smooth((duration - elapsed - .36) / (kill ? 3.5 : 2.27));
        const arc = angle + (i - (wing.length - 1) / 2) * .59;
        const r = side * (kill ? 6.9 : 5.8 + Math.sin(phase + i + k) * .72);
        f.returning = returning;
        f.mix = mix;
        f.x = cx + Math.sin(arc) * r;
        f.z = cz + Math.cos(arc) * r;
        f.y = 4.4 + Math.sin(phase + k * 2 + i) * .83 + (i % 2) * 1.25 + 3.6 * Math.sin(mix * Math.PI);
        f.heading = returning ? Math.atan2(a.port.x + a.slot.x - a.x, a.port.z + a.slot.z - a.z)
          : Math.atan2(opponent.x - a.x, opponent.z - a.z);
        f.flash = 0;
      }
    }
    function update(dt: number) {
      elapsed += dt;
      if (elapsed >= duration || !valid()) return false;
      const a = left[0].port, b = target.port;
      const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz) || 1;
      const heading = Math.atan2(dx, dz);
      if (kill) {
        const angle = heading + direction * (.55 * Math.sin(phase + elapsed * 1.2));
        formation(left, right, -1, target.x, target.z, angle);
        if (elapsed >= impactTime) {
          const f = target.flight!;
          f.flash = 0; f.returning = true;
          f.mix = 1 - smooth((elapsed - impactTime - .79) / .96);
          f.y = Math.max(.23 * target.size, f.y - dt * 3);
          impact();
        }
      } else {
        const border = (distance + reach(a, dx / distance, dz / distance) - reach(b, dx / distance, dz / distance)) / 2;
        const cx = a.x + dx * border / distance, cz = a.z + dz * border / distance;
        const angle = heading + direction * smooth((elapsed - 1.8) / (duration - 4)) * tau;
        formation(left, right, -1, cx, cz, angle);
        formation(right, left, 1, cx, cz, angle);
      }
      const fire = elapsed - 2.23;
      shotAge = 1;
      if (fire >= 0 && elapsed < (kill ? impactTime : duration - 2.62)) {
        const next = Math.floor(fire / .35);
        shotAge = fire - next * .35;
        if (next !== shot) {
          shot = next;
          if (cooldown <= 0) { cooldown = 1 / 6; hooks.onShot?.(); }
        }
        const targets = kill || shot % 2 === 0 ? right : left;
        for (const a of targets) if (a.flight) a.flight.flash = Math.max(0, 1 - shotAge * 6);
      }
      return true;
    }
    return {
      valid, update,
      finish() {
        for (const a of all) release(a);
        try { impact(); } finally { hooks.done(); }
      },
      draw() {
        if (impacted) blast!.draw(elapsed - impactTime);
        if (shotAge >= .29) return;
        const forward = kill || shot % 2 === 0;
        const senders = forward ? left : right, targets = forward ? right : left;
        for (let i = 0; i < senders.length; i++) {
          volley(fx, senders[i], targets[(i + shot) % targets.length], forward ? aColor : bColor, shotAge);
        }
      },
    };
  }
  function check(abort = false) {
    for (const fight of active) if (abort || !fight.valid()) { active.delete(fight); fight.finish(); }
  }
  return {
    play(event: Combat, hooks: CombatHooks) {
      const rng = random(event.seed), kill = event.kind === "kill";
      if (!disposed && !document.hidden) {
        const n = kill ? 1 : clamp(event.ships, 1, 4);
        const left = squad(event.attacker, n, kill, rng);
        const target = kill && actors.get(event.unitId);
        const right = kill ? target && available(target) && !target.flight ? [target] : []
          : squad(event.defender, n, false, rng);
        if (left.length && right.length && left[0].port !== right[0].port) {
          active.add(battle(left, right, kill, hooks, rng));
          return;
        }
      }
      try { if (kill) hooks.onImpact?.(); } finally { hooks.done(); }
    },
    check,
    update(dt: number) {
      cooldown -= dt;
      for (const fight of active) if (!fight.update(dt) && active.delete(fight)) fight.finish();
    },
    draw() { for (const fight of active) fight.draw(); },
    dispose() { disposed = true; check(true); },
  };
}
