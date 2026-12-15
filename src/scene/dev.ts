import { createBattlefield } from "./Battlefield";
import { DemoFleet } from "../demo";
import type { Unit, UnitState } from "../types";
import { tier } from "./layout";

const params = new URLSearchParams(location.search);
const sample = new DemoFleet(37, Number(params.get("per") || 11)).snapshot();
const active = sample.filter(u => u.state !== "stopped");
const units: Unit[] = [];
let counter = 0;
function populate(count: number, awake = count) {
  units.length = 0;
  for (let i = 0; i < count; i++) {
    const u = active[i % active.length];
    const copy = { ...u, id: `${u.provider}:lab-${i}` };
    if (i >= awake) { copy.state = "stopped"; copy.command = undefined; }
    units.push(copy);
  }
}
populate(Number(params.get("count") || active.length), Number(params.get("active") || 800));
const states: UnitState[] = ["running", "deploying", "error", "sleeping", "stopping", "stopped"];
const output = document.querySelector("output")!;
let chosen = units.find(u => u.provider === "styne" && u.state === "running" && tier(u) > 1) || units[0] || active[0];
const field = createBattlefield({
  container: document.getElementById("world")!,
  onUnitClick() {},
  onSelect(u) { if (u) chosen = u; update(); },
});
function update() { output.textContent = units.length ? `${units.length} units · ${chosen.provider} / ${chosen.state}` : "Empty sector"; }
function sync() { field.setUnits(units); update(); }
function inspect() { if (units.length) { field.select(chosen.id); field.focus(chosen.id); update(); } }
function button(id: string, click: () => void) { document.getElementById(id)!.onclick = click; }
button("home", () => { field.select(null); field.focus(""); });
button("focus", inspect);
button("station", () => { field.select(null); field.focus(chosen.project || "Unassigned"); });
button("stopped", () => {
  for (let i = 0; i < 600; i++) {
    const u = sample[i % sample.length];
    units.push({ ...u, id: `${u.provider}:cold-${++counter}`, state: "stopped", command: undefined });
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
button("move", () => {
  chosen.project = chosen.project ? undefined : units.find(u => u.project)?.project;
  sync();
});
sync();
if (params.has("clean")) document.querySelector("nav")!.hidden = true;
Object.assign(window, { lab: {
  field, units, inspect, choose(i: number) { chosen = units[i]; inspect(); },
  reset(total: number, awake?: number) { populate(total, awake); chosen = units[0] || active[0]; sync(); field.focus(""); },
  get stats() { return Reflect.get(document.querySelector(".rts-field")!, "stats"); },
} });
