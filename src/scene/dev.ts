import { createBattlefield } from "./Battlefield";
import { FACTION_EVENT, FACTIONS, neighbours, type SoundPoint } from "../factions";
import type { ProviderId, Unit, UnitState } from "../types";
import { layout, tier } from "./layout";
import { reach } from "./station";

const params = new URLSearchParams(location.search);
const units: Unit[] = [];
const levels = [9, 3, 25, 1, 8, 8, 0, 60, 12, 5, 1, 3, 9, 0, 23, 6];
let counter = 0;
function sample(provider: ProviderId, i: number, state: UnitState = "running"): Unit {
  const name = "lab-" + i;
  return { id: provider + ":" + name, provider, providerId: name, name, state, vcpu: [1, 2, 4, 8][i % 4],
    command: state === "running" && i % 3 === 0 ? "npm test" : undefined };
}
function populate(count: number, awake = count) {
  units.length = 0;
  for (let i = 0; i < count; i++) {
    units.push(sample(FACTIONS[i % FACTIONS.length], i, i < awake ? "running" : "stopped"));
  }
}
if (params.has("count")) populate(Number(params.get("count")), Number(params.get("active") ?? 800));
else FACTIONS.forEach((id, i) => {
  for (let j = 0; j < levels[i]; j++) units.push(sample(id, j));
  if (levels[i] && i % 2 === 0) units.push(sample(id, 101, "sleeping"), sample(id, 102, "stopped"));
});
const states: UnitState[] = ["running", "deploying", "error", "sleeping", "stopping", "stopped"];
const output = document.querySelector("output")!;
let chosen = units.find(u => u.provider === "styne" && u.state === "running" && tier(u) > 1) || units[0] || sample("boat", 0);
const field = createBattlefield({
  container: document.getElementById("world")!,
  onUnitClick() {},
  onSelect(u) { if (u) chosen = u; update(); },
});
function update() { output.textContent = units.length ? `${units.length} units · ${chosen.provider} / ${chosen.state}` : `${FACTIONS.length} outposts`; }
function sync() { field.setUnits(units); update(); }
function inspect() { if (units.length) { field.select(chosen.id); field.focus(chosen.id); update(); } }
function button(id: string, click: () => void) { document.getElementById(id)!.onclick = click; }
button("home", () => { field.select(null); field.focus(""); });
button("focus", inspect);
button("station", () => { field.select(null); field.focus(chosen.provider); });
button("stopped", () => {
  for (let i = 0; i < 600; i++) {
    units.push(sample(FACTIONS[i % FACTIONS.length], 1000 + ++counter, "stopped"));
  }
  sync(); field.focus("");
});
button("add", () => {
  chosen = { ...chosen, id: `extra:${++counter}`, state: "running", command: "npm test" };
  units.push(chosen); sync(); field.select(chosen.id);
});
button("remove", () => {
  if (units.length < 2) return;
  units.splice(units.indexOf(chosen), 1); chosen = units[0]; sync();
});
button("flip", () => {
  chosen.state = states[(states.indexOf(chosen.state) + 1) % states.length];
  chosen.command = chosen.state === "running" ? "pnpm typecheck" : undefined;
  field.select(chosen.id); sync();
});
const playback = { shots: 0, impacts: 0, finished: 0, pan: 0, near: 0 };
const onShot = (at?: SoundPoint) => { playback.shots++; if (at) Object.assign(playback, at); };
const done = () => { playback.finished++; };
function watch(attacker: ProviderId = "boat", defender: ProviderId = "instabox", distance = 74) {
  const { bases } = layout(units, innerWidth < innerHeight);
  const a = bases.find(b => b.provider === attacker)!, b = bases.find(b => b.provider === defender)!;
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
  const border = (d + reach(a, dx, dz) - reach(b, dx, dz)) / 2;
  const moveTo = Reflect.get(document.querySelector(".rts-field")!, "moveTo");
  moveTo?.({ x: a.x + dx * border, z: a.z + dz * border - 4 }, distance);
}
function skirmish(attacker: ProviderId = "boat", defender: ProviderId = "instabox") {
  field.playCombat({ kind: "skirmish", id: ++counter, attacker, defender, ships: 4, seed: 71 + counter }, { onShot, done });
}
function kill(unitId = chosen.id) {
  const target = units.find(u => u.id === unitId);
  if (!target) return;
  const attacker = neighbours(target.provider).find(p => units.some(u => u.provider === p && u.state === "running"));
  if (!attacker) return;
  field.playCombat({ kind: "kill", id: ++counter, attacker, unitId, seed: counter + 7 }, {
    onShot, done,
    onImpact(at) {
      playback.impacts++;
      if (at) Object.assign(playback, at);
      target.state = "stopped"; target.command = undefined; sync();
    },
  });
}
button("skirmish", () => { watch(); skirmish(); });
button("kill", () => kill());
window.addEventListener("keydown", e => {
  if (e.repeat) return;
  if (e.code === "KeyB") { watch(); skirmish(); }
  if (e.code === "KeyK") kill();
});
window.addEventListener(FACTION_EVENT, e => field.focus((e as CustomEvent).detail.key));
sync();
if (params.has("clean")) document.querySelector("nav")!.hidden = true;
Object.assign(window, { lab: {
  field, units, inspect, watch, skirmish, kill, playback, choose(i: number) { chosen = units[i]; inspect(); },
  reset(total: number, awake?: number) { populate(total, awake); chosen = units[0] || sample("boat", 0); sync(); field.focus(""); },
  get stats() { return Reflect.get(document.querySelector(".rts-field")!, "stats"); },
} });
