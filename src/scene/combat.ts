import { Color, type PerspectiveCamera, Vector3 } from "three";
import type { Combat, CombatHooks, SoundPoint } from "../factions";
import { MAX_CONCURRENT } from "../combat";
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

type Knot = { time: number; x: number; y: number; z: number; vx: number; vy: number; vz: number };

function course(ship: Actor, originX: number, originZ: number, dx: number, dz: number, side: number,
                index: number, kill: boolean, duration: number, rng: () => number) {
  const flight = ship.flight!;
  const wing = index % 2, flank = index > 1;
  const delay = wing * .17 + (flank ? .34 : 0);
  const lane = flank ? -6.8 - wing * 2.75 : 1.7 + wing * 2.75;
  const height = 4.9 + wing * 1.25 + (flank ? 1.46 : 0) + rng() * .45;
  const roll = kill || (flank ? !wing : rng() < .33);
  const knots: Knot[] = [];
  function gate(time: number, forward: number, across: number, y: number, speed: number, drift: number, climb: number) {
    knots.push({ time, x: originX + dx * forward - dz * across * side, y, z: originZ + dz * forward + dx * across * side,
      vx: dx * speed - dz * drift * side, vy: climb, vz: dz * speed + dx * drift * side });
  }
  knots.push({ time: 0, x: ship.x, y: flight.y, z: ship.z, vx: 0, vy: 5, vz: 0 });
  if (kill) {
    gate(1.57, -23, 0, 7.8, 8.4, 0, -.8);
    gate(3.78, -3.9, 0, 3.42, 10.2, 0, -.45);
    gate(4.53, 5.6, .32, 5.6, 13, 2.7, 6);
    gate(5.48, 11.4, 6.9, 10.7, -3, 8, .3);
    gate(6.35, 2.6, 9.6, 8.4, -14, -3, -3);
    gate(duration, -18, 3.8, 5.8, -10, -2, 0);
  } else {
    const spread = flank ? -1 : 1;
    gate(1.46, -11.6, lane + (flank ? -2.4 : 0), height + 1, 10, flank ? 2.7 : 0, -.7);
    gate(3.42, 9.5, lane + (flank ? 2.4 : 0), height, 11.6, flank ? 2.6 : 0, .8);
    gate(4.08, 14.1, lane + (flank ? .6 : 3.8), height + 2.7, -.2, 8.9 * spread, 2);
    gate(4.91, 8.2, lane + (flank ? -1.7 : 5.6), height + 1.25, -11.8, -4.5 * spread, -2.6);
    gate(6.75, -11.6, lane - 2.46 * spread, height - .38, -10.4, -4.6 * spread, .25);
    gate(7.62, -15.8, lane - 6 * spread, height + 1.7, -3.2, -.2, 1.5);
    gate(8.52, -18.7, 1.3 + wing * 2.68 - (flank ? 5.3 : 0), 6.1 + wing, -6, 3 * spread, -1.9);
    gate(duration, -24, 1 + wing * 2.68 - (flank ? 5.3 : 0), 4.8, -5, 0, 0);
  }
  const jink = rng() < .5 ? -1 : 1;
  let segment = 0;
  return (elapsed: number) => {
    const t = Math.max(0, elapsed - delay);
    while (segment < knots.length - 2 && t > knots[segment + 1].time) segment++;
    const a = knots[segment], b = knots[segment + 1], span = b.time - a.time;
    const u = clamp((t - a.time) / span, 0, 1);
    const blend = u * u * (3 - 2 * u), out = u * (1 - u) ** 2 * span, into = u * u * (u - 1) * span;
    const dodge = kill ? 0 : jink * (Math.sin(Math.PI * clamp((t - 2.42) / .76, 0, 1)) -
      Math.sin(Math.PI * clamp((t - 5.31) / .71, 0, 1)));
    flight.x = a.x + (b.x - a.x) * blend + a.vx * out + b.vx * into - dz * dodge;
    flight.z = a.z + (b.z - a.z) * blend + a.vz * out + b.vz * into + dx * dodge;
    flight.y = a.y + (b.y - a.y) * blend + a.vy * out + b.vy * into + dodge * .74;
    const turn = smooth((t - (kill ? 4.74 : 3.48)) / 1.06);
    flight.roll = roll ? side * tau * turn : 0;
    flight.mix = smooth((duration - elapsed - .15) / (kill ? 1.76 : 1.46));
    flight.returning = flight.mix < 1;
  };
}

function knock(ship: Actor, dx: number, dz: number, strength: number, shock = 1) {
  const force = strength / (Math.hypot(dx, dz) || 1);
  ship.pushX = dx * force;
  ship.pushZ = dz * force;
  ship.recoil = shock;
}

function contrail(ship: Actor, color: Color, fx: Effects) {
  const samples = new Float32Array(12 * 4);
  let head = 0, count = 0, last = -1;
  return (t: number) => {
    const flight = ship.flight!;
    const length = 1.45 * ship.size;
    let x = ship.x - Math.sin(ship.angle) * length, z = ship.z - Math.cos(ship.angle) * length;
    let y = ship.center + Math.sin(flight.pitch) * length;
    if (t - last > .04) {
      last = t;
      samples[head] = x; samples[head + 1] = y; samples[head + 2] = z; samples[head + 3] = t;
      head = (head + 4) % samples.length;
      count = Math.min(count + 1, samples.length / 4);
    }
    for (let i = 1; i <= count; i++) {
      const j = (head + samples.length - 4 * i) % samples.length;
      const fade = (1 - (t - samples[j + 3]) / .52) * flight.mix;
      if (fade <= 0) break;
      const dx = samples[j] - x, dy = samples[j + 1] - y, dz = samples[j + 2] - z;
      const d = Math.hypot(dx, dy, dz), w = .14 * fade * ship.size;
      if (d > .015) fx.laser.add(tint.copy(color).multiplyScalar(.46 * fade),
        x + dx / 2, y + dy / 2, z + dz / 2, w, d + .026, w, Math.acos(dy / d), Math.atan2(dx, dz));
      x += dx; y += dy; z += dz;
    }
  };
}

function shot(time: number, from: Actor, to: Actor, color: Color, miss: number) {
  return { time, from, to, color, miss, fired: -1, x: 0, y: 0, z: 0 };
}

function volley(fx: Effects, ray: ReturnType<typeof shot>, age: number) {
  const { from, to, color, miss } = ray;
  if (!age) {
    ray.x = from.x;
    ray.y = from.center;
    ray.z = from.z;
  }
  const x = to.x + miss * Math.cos(from.angle), y = to.center + (miss ? .55 : .16), z = to.z - miss * Math.sin(from.angle);
  const dx = x - ray.x, dy = y - ray.y, dz = z - ray.z, d = Math.hypot(dx, dy, dz);
  if (d < .1) return;
  const rx = Math.acos(dy / d), ry = Math.atan2(dx, dz);
  const power = clamp(1 - age / .26, 0, 1);
  if (power) {
    const length = d * Math.min(1, 1.6 * power), k = .5 * length / d;
    const width = .079 + .108 * power;
    fx.laser.add(tint.copy(color).multiplyScalar(2.2 * power), x - k * dx, y - k * dy, z - k * dz, width, length, width, rx, ry);
    fx.laser.add(tint.copy(color).multiplyScalar(.24 * power), x - k * dx, y - k * dy, z - k * dz, width * 3.4, length, width * 3.4, rx, ry);
    fx.halo.add(tint.copy(color).multiplyScalar(2 * power), x, y + .4, z, miss ? 1.48 : 3.12);
  }
  const fade = Math.max(0, 1 - age / .43);
  for (let i = 0; i < (miss ? 3 : 9); i++) {
    const a = i * 2.4 + to.phase, r = .71 + age * (3 + i * .78);
    fx.spark.add(tint.copy(color).multiplyScalar(3 * fade), x + Math.sin(a) * r, y + age * (i - 1),
      z + Math.cos(a) * r, .105 * fade, .105 * fade, .97 * fade, -.46, a);
  }
}

export function createCombat(actors: Map<string, Actor>, shown: (u: Unit) => boolean, fx: Effects, camera: PerspectiveCamera) {
  const source = new Vector3(), point: SoundPoint = { pan: 0, near: 0 };
  function soundPoint(a: Actor) {
    source.set(a.x, a.center, a.z);
    const distance = camera.position.distanceTo(source);
    source.project(camera);
    point.pan = source.x;
    point.near = source.z > 1 || source.z < -1 ? 0 :
      Math.min(1, 32 / Math.max(1, distance)) / (1 + 1.8 * (source.x ** 2 + source.y ** 2));
    return point;
  }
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
    const duration = kill ? 8.12 : 10.18 + rng() * .46;
    const direction = rng() > .5 ? 1 : -1;
    const aColor = new Color(brands[left[0].unit.provider].glow);
    const bColor = new Color(brands[target.unit.provider].glow);
    let elapsed = 0, impacted = false, nextShot = 0, lastShot = -1;
    for (const a of all) {
      const y = a.slot.spin ? 1.48 : .24;
      a.flight = { x: a.x, z: a.z, y, lastY: y, mix: 1, pilot: a !== target || !kill,
        roll: 0, bank: 0, pitch: 0, returning: false };
    }
    const home = left[0].port, end = kill ? target : target.port;
    const distance = Math.hypot(end.x - home.x, end.z - home.z) || 1;
    const dx = (end.x - home.x) / distance, dz = (end.z - home.z) / distance;
    const border = (distance + reach(home, dx, dz) - reach(target.port, dx, dz)) / 2;
    const cx = kill ? end.x : home.x + dx * border, cz = kill ? end.z : home.z + dz * border;
    const paths = left.map((a, i) => course(a, cx, cz, dx, dz, direction, i, kill, duration, rng));
    const trails = left.map(a => contrail(a, aColor, fx));
    const queue: ReturnType<typeof shot>[] = [];
    if (kill) {
      for (const time of [2.11, 2.59, 3.08, 3.57]) queue.push(shot(time, left[0], target, aColor, 0));
    } else {
      right.forEach((a, i) => paths.push(course(a, cx, cz, -dx, -dz, direction, i, false, duration, rng)));
      right.forEach(a => trails.push(contrail(a, bColor, fx)));
      const count = Math.max(3, left.length, right.length);
      for (let run = 0; run < 2; run++) {
        for (let j = 0; j < count * 2; j++) {
          const forward = j % 2 === run, senders = forward ? left : right, targets = forward ? right : left;
          const pair = Math.floor(j / 2);
          const miss = (j === 2 + run || rng() < .1) ? direction * (2.6 + rng()) : 0;
          queue.push(shot((run ? 4.49 : 1.31) + .193 * j, senders[pair % senders.length],
            targets[(pair + 2 * run) % targets.length], forward ? aColor : bColor, miss));
        }
      }
    }
    function valid() {
      for (const a of all) {
        if (a === target && impacted && !a.death && shown(a.unit)) continue;
        if (!available(a) || !kill && a.unit.state === "sleeping") return false;
      }
      return true;
    }
    function impact() {
      if (!blast || impacted) return;
      impacted = true;
      blast.ignite();
      for (const a of actors.values()) {
        if (a === target || !a.visible || a.unit.state === "stopped") continue;
        const dx = a.x - target.x, dz = a.z - target.z, range = 7.4 * target.size;
        const d = Math.hypot(dx, dz, a.center - target.center);
        if (d < range) knock(a, dx, dz, 1.64, .73 * (1 - d / range));
      }
      hooks.onImpact?.(soundPoint(target));
    }
    return {
      valid,
      update(dt: number) {
        elapsed += dt;
        if (elapsed >= duration || !valid()) return false;
        for (const move of paths) move(elapsed);
        if (kill && elapsed >= impactTime) {
          const f = target.flight!;
          f.returning = true;
          f.mix = 1 - smooth((elapsed - impactTime - .79) / .96);
          f.y = Math.max(.23 * target.size, f.y - dt * 3);
        }
        while (nextShot + 1 < queue.length && elapsed >= queue[nextShot + 1].time) nextShot++;
        return true;
      },
      get priority() {
        const due = queue[nextShot];
        if (!due || elapsed < due.time || impacted) return -1;
        const lag = elapsed - due.time;
        if (kill && nextShot === queue.length - 1) return 2 + lag;
        return lag < .36 ? Math.min(1, elapsed - lastShot) + lag * .2 : -1;
      },
      fire() {
        const ray = queue[nextShot++];
        lastShot = ray.fired = elapsed;
        const { from, to } = ray;
        if (!ray.miss) knock(to, to.x - from.x, to.z - from.z, kill ? .91 : .72);
        hooks.onShot?.(soundPoint(from));
      },
      finish() {
        for (const a of all) {
          a.flight = undefined;
          a.slot = a.port.slots.get(a.unit.id) ?? a.slot;
        }
        try { if (kill && !impacted) hooks.onImpact?.(); } finally { hooks.done(); }
      },
      draw() {
        for (const trail of trails) trail(elapsed);
        if (kill && elapsed >= impactTime && (nextShot === queue.length || elapsed >= impactTime + .34)) impact();
        if (impacted) blast!.draw(elapsed - impactTime);
        else if (kill && nextShot > 0) {
          for (let i = 0; i < 7; i++) {
            const k = (elapsed * 2.7 + i / 7) % 1, angle = target.phase + i * 2.4;
            fx.spark.add(i % 2 ? orange : hot, target.x + Math.sin(angle) * k * 1.9,
              target.center + k * 1.75, target.z + Math.cos(angle) * k * 1.9, .11, .12, .48, -.76, angle);
          }
        }
        for (const ray of queue) if (ray.fired >= 0 && elapsed - ray.fired < .43) volley(fx, ray, elapsed - ray.fired);
      },
    };
  }
  function check(abort = false) {
    for (const fight of active) if (abort || !fight.valid()) { active.delete(fight); fight.finish(); }
  }
  return {
    play(event: Combat, hooks: CombatHooks) {
      const rng = random(event.seed), kill = event.kind === "kill";
      if (!disposed && !document.hidden && active.size < MAX_CONCURRENT) {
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
    draw() {
      if (cooldown <= 0) {
        let next: ReturnType<typeof battle> | undefined;
        for (const fight of active) if (fight.priority > (next?.priority ?? -1)) next = fight;
        if (next) { cooldown = 1 / 6; next.fire(); }
      }
      for (const fight of active) fight.draw();
    },
    dispose() { disposed = true; check(true); },
  };
}
