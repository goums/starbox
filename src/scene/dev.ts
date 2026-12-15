import { createBattlefield } from "./Battlefield";
import { DemoFleet } from "../demo";
import type { UnitState } from "../types";
import { tier } from "./layout";

const params = new URLSearchParams(location.search);
const units = new DemoFleet(37, Number(params.get("per") || 7)).snapshot();
const states: UnitState[] = ["running", "deploying", "error", "sleeping", "stopping", "stopped"];
const output = document.querySelector("output")!;
let chosen = units.find(u => u.provider === "styne" && u.state === "running" && tier(u) > 1) || units[0];
let counter = 0;
const field = createBattlefield({
  container: document.getElementById("world")!,
  onUnitClick() {},
  onSelect(u) { if (u) chosen = u; update(); },
});
function update() { output.textContent = `${units.length} units · ${chosen.provider} / ${chosen.state}`; }
function sync() { field.setUnits(units); update(); }
function inspect() { field.select(chosen.id); field.focus(chosen.id); update(); }
function button(id: string, click: () => void) { document.getElementById(id)!.onclick = click; }
button("home", () => { field.select(null); field.focus(""); });
button("focus", inspect);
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
Object.assign(window, { lab: { field, units, inspect, choose(i: number) { chosen = units[i]; inspect(); } } });
