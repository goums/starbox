import type { Unit, ProviderId } from "./types";

/** `brand` riffs on the provider's real slogans and claims; `voice` prefers the first installed voice whose name matches. */
export interface Flavor { pitch: number; rate: number; voice?: RegExp; brand: string[]; ready: string[]; work: string[]; sleep: string[]; build: string[]; error: string[]; stopped: string[]; annoyed: string[] }

const generic: Flavor = {
  pitch: 1, rate: 1, brand: [],
  ready: ["Ready for orders, commander!", "Systems online!", "Standing by.", "Orders?"],
  work: ["Mission complete!", "Burning bright!", "On course, commander.", "Thrusters nominal."],
  sleep: ["Docked. Lights low...", "Power saving. Five more minutes.", "Zzz... drifting."],
  build: ["Assembling hull!", "Under construction!", "Welding in zero-g!"],
  error: ["Hull breach! Red alert!", "Warning! Warning!", "Systems failing!"],
  stopped: ["...powered down.", "Reactor cold.", "No signal."],
  annoyed: ["Stop poking the hull!", "I'm billing by the second, you know.", "Mind the paint!"],
};

/** Per-provider flavour: pitch/rate plus lines in each brand's tone (taglines and tone from the brand research). */
export const FLAVORS: Record<ProviderId, Partial<Flavor>> = {
  groundbox: { brand: ["Seventy percent less fuel than GitHub runners.", "Same orbit, about twice as fast.", "Change one line. We'll take the payload.", "Billed by the second. Make this one count.", "One agent, one VM, no bunkmates.", "Fork, pause, resume. Now there are two of us!"], pitch: .78, rate: 1.06, ready: ["Ground crew standing by.", "Fresh runner on the pad."], work: ["Clearing the merge queue.", "Another green landing!"], sleep: ["Parked. Memory intact."], build: ["Pouring the launchpad!"], error: ["Red build! Hold the launch!"], stopped: ["Engine cold. Disk secure."], annoyed: ["That's a horn, not a launch button!"] },
  boat: { brand: ["Spawning thousands of cloud computers!", "A real dev machine, out here in orbit.", "Billed by the second, flown by the star.", "Docker, systemd, cron: all aboard."], pitch: 0.7, rate: 0.9, ready: ["All aboard, sandbox ready.", "Your agent has the helm.", "Anchors aweigh, commander!"], work: ["Smooth sailing among the stars.", "Cargo delivered!"], sleep: ["Drifting at zero idle cost.", "Dropped anchor in orbit. Zzz."], build: ["Laying the keel!", "Caulking the hull!"], error: ["We're taking on vacuum!"], annoyed: ["Man overboard! ...oh, it's you."] },
  munito: { brand: ["Open models, hosted in the EU, clear for launch.", "A cloud computer for every agent.", "Inference and storage inside the EU.", "A model, a machine, and the tools to finish."], pitch: 0.55, rate: 1.0, ready: ["Your data stays in this orbit.", "Open models, private trajectory.", "EU cloud, clear for launch."], work: ["Zero retention, mission complete.", "Sealed core, secure."], sleep: ["Cube dormant. Data safe."], build: ["Compiling the cube!"], error: ["Pixel integrity failing!"], annoyed: ["Keep your hands off the cube!"] },
  briq: { brand: ["Three hundred milliseconds to startup. Click.", "A sandbox, a database, a whole app. One command.", "Firecracker isolation, stacked tight.", "First command in one hundred milliseconds."], pitch: 0.82, rate: 1.04, voice: /\b(Fred|Ralph|Daniel|Alex|David|Mark|Google UK English Male)\b/i, ready: ["Bricks locked, studs aligned.", "Stack online. Click.", "Robot head, reporting for building."], work: ["Another brick in the wall. Click.", "Stack complete. Snap!", "Built. Next brick."], sleep: ["Bricks stacked. Powering down.", "Sleeping in a neat pile."], build: ["Snapping bricks together.", "Click, click, click. Building.", "Studs up, hull going up."], error: ["A brick came loose!", "Stack unstable, stack unstable."], stopped: ["Wall down. Sorry, bricks.", "Powered down. Mind the studs."], annoyed: ["Do not step on the studs!", "Stop knocking over the wall!", "Click. Click. Please stop."] },
  instabox: { brand: ["A Linux machine of its own, for every agent.", "Start, stop, suspend, resume, fork.", "Snapshots keep the whole machine state.", "Every body is JSON."], pitch: 1.4, rate: 1.15, ready: ["Machine online, what's next?", "One command, full send.", "Snapshot secured in orbit."], work: ["Delivered, instantly!", "Say cheese, commander!"], sleep: ["Snapshot saved. Zzz."], build: ["Unboxing, instantly!"], error: ["Package damaged in transit!"], annoyed: ["Fragile! Handle with care!"] },
  luxor: { brand: ["Under one second to boot. No cold starts.", "A real VM, not a container.", "From agent to merge, one platform.", "A paused sandbox only pays for storage."], pitch: 0.55, rate: 0.9, ready: ["Your sandbox is ready.", "Fast lane, engaged.", "Review passed, merge away."], work: ["Half the price, thrice the speed.", "Gold standard delivered."], sleep: ["Resting in the dunes of space."], build: ["Raising the monument."], error: ["A curse upon this build!"], annoyed: ["Do not disturb the pharaoh!"] },
  agents37: { brand: ["Ninety-four percent cheaper, captain.", "The most compute per dollar.", "Each customer in a separate sandbox.", "Bring your own harness."], pitch: 0.6, rate: 1.05, ready: ["Maximum compute, minimum drag.", "Sandbox online, costs contained.", "Ready to launch your workload."], work: ["Mission accomplished, cheaply.", "Ninety-four percent saved."], sleep: ["Idle costs: zero. Zzz."], build: ["Spinning up on a budget."], error: ["Cost overrun! Red alert!"], annoyed: ["Every ping costs fuel!"] },
  runcloud: { brand: ["Infrastructure that agents love.", "Real iOS simulators, real Android emulators.", "Two cents per active minute. Xcode builds are free.", "Simulators, emulators, Linux. Pick your world."], pitch: 1.5, rate: 1.0, ready: ["Simulators online, pick your orbit.", "One API, many worlds.", "Build without a launchpad."], work: ["Forecast: all green.", "Infrastructure that agents love."], sleep: ["Drifting off like a cloud."], build: ["Condensing a new world!"], error: ["Thunderstorm on the bridge!"], annoyed: ["You're making me rain!"] },
  lizard: { brand: ["The fastest cloud VMs for AI-generated code.", "Thousands of agents in parallel, no infrastructure thinking.", "Built for agents. Ready for your product.", "Done in minutes, not days."], pitch: 0.95, rate: 1.25, ready: ["Fast entry, clean exit.", "MicroVM secured, captain.", "Your code can roam safely."], work: ["Ssssucceeded!", "Tail wagging, job done."], sleep: ["Basking in starlight. Zzz."], build: ["Sssshedding old skin!"], error: ["Lost my tail!"], annoyed: ["Sssstop that!"] },
  celesto: { brand: ["Change the runs-on label. That is the whole jump.", "Ninety percent less than GitHub.", "Each job gets a fresh microVM.", "Cache restored, runner discarded."], pitch: 1.15, rate: 0.95, ready: ["Machine online, disk retained.", "One job, one starship.", "Cache restored. Let's launch."], work: ["One job, one machine, done.", "$ agents need their own machine."], sleep: ["Paused, disk retained. Zzz."], build: ["Booting pixel by pixel."], error: ["Segfault in orbit!"], annoyed: ["Command not found: patience!"] },
  superserve: { brand: ["Machines that remember.", "Pause, resume, fork. Nothing forgotten.", "Zero point four one seconds to start.", "Built for long-running agents."], pitch: 1.05, rate: 1.05, ready: ["Sandbox stable, ready when you are.", "Resuming your work now.", "Persistent and ready."], work: ["Long-running task, still running.", "Stable as granite."], sleep: ["Paused, not forgotten."], build: ["Provisioning the pod."], error: ["Pod integrity lost!"], annoyed: ["Please stop knocking on the hull!"] },
  orble: { brand: ["Resume in milliseconds.", "Never pay for idle CPU.", "Suspend, fork, snapshot. Programs intact.", "Root access, SSH, a whole box of tools."], pitch: 1.35, rate: 0.9, ready: ["Box online, state preserved.", "Forking a new trajectory.", "Resuming in milliseconds."], work: ["Never pay for idle CPU.", "Snapshot taken, all good."], sleep: ["Suspended. Resume in milliseconds."], build: ["Booting the box."], error: ["The box has cracked!"], annoyed: ["Do not shake the box!"] },
  depot: { brand: ["Software delivery at machine scale.", "Builds, runners, caches: all on Depot.", "Trusted by thousands of crews.", "Shipping at AI speed."], pitch: 0.65, rate: 1.0, ready: ["Builds cleared, onward.", "Cache is warm, captain.", "Shipping at machine scale."], work: ["Container delivered!", "Pipeline green, shipping."], sleep: ["Runner idle. Cache warm."], build: ["Stacking layers!"], error: ["Build failed! Cache miss!"], annoyed: ["Beep beep, backing up!"] },
  styne: { brand: ["Every line cites its evidence.", "A program grades the result. No model.", "The books match the truth.", "Nothing immaterial was touched."], pitch: 0.8, rate: 0.95, ready: ["Records secured, evaluation underway.", "Signal clean, grader is ready.", "Mapping the next orbit."], work: ["Evaluation complete.", "Dataset sealed."], sleep: ["Environment paused, records safe."], build: ["Assembling the environment."], error: ["Grader reports anomaly!"], annoyed: ["Please stop probing the probe!"] },
  avrea: { brand: ["CI runs twice as fast.", "From code to production, faster.", "Shared caches, shorter builds.", "ISO 27001 and SOC 2, cleared for launch."], pitch: 1.2, rate: 1.17, ready: ["Runner at the gate.", "Cache warm. Clear to ship.", "All checks green, lifting off."], work: ["Next stop, production!", "Delivery on the double."], sleep: ["Wake me on push."], build: ["Warming the cache."], error: ["Check failed. Holding launch."], stopped: ["Runner off duty."], annoyed: ["That's enough reruns!"] },
  archil: { brand: ["The serverless runtime for intelligence.", "Sandboxes and durable disks for AI.", "Files stay between calls.", "Powering millions of agents each week."], pitch: .72, rate: .86, ready: ["Disk mounted, captain.", "Your workspace survived the jump.", "Ready to fork a new orbit."], work: ["Writing the flight log.", "Files in formation."], sleep: ["Resting with memory intact."], build: ["Mounting the archive."], error: ["Lost the disk signal."], stopped: ["Offline. Archive intact."], annoyed: ["I remember every click."] },
};

let lastUnit = "";
let clicks = 0;
let voices: SpeechSynthesisVoice[] = [];

function loadVoices() {
  if (typeof speechSynthesis === "undefined") return;
  voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
}
if (typeof speechSynthesis !== "undefined") {
  loadVoices();
  speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
}

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }

export interface Spoken { text: string; provider: ProviderId }
export let muted = typeof localStorage !== "undefined" && localStorage.getItem("sandbox-rts:muted") === "1";
export function setMuted(m: boolean) { muted = m; try { localStorage.setItem("sandbox-rts:muted", m ? "1" : "0"); } catch {} if (m) speechSynthesis?.cancel(); }

export const flavorOf = (provider: ProviderId): Flavor => ({ ...generic, ...FLAVORS[provider] });

/** Share of ready/work lines taken from the provider's own slogans and claims. */
export const BRAND_SHARE = .4;

export function lineFor(unit: Unit, random: () => number = Math.random): string {
  const f = flavorOf(unit.provider);
  if (unit.id === lastUnit) clicks++; else { clicks = 1; lastUnit = unit.id; }
  if (clicks >= 5) return pick(f.annoyed);
  const speaking = unit.state === "running" || unit.state === "sleeping" || unit.state === "deploying";
  if (speaking && f.brand.length && random() < BRAND_SHARE) return f.brand[Math.floor(random() * f.brand.length)];
  const pool = unit.state === "sleeping" ? f.sleep : unit.state === "deploying" ? f.build
    : unit.state === "error" ? f.error : unit.state === "stopped" || unit.state === "stopping" ? f.stopped : clicks === 1 ? f.ready : f.work;
  return pick(pool);
}

/** Speaks a flavour line for the unit, returns the text (also exposed on window.__lastVoice). */
export function speakFor(unit: Unit, onLine?: (s: Spoken) => void): string {
  const text = lineFor(unit);
  const f = flavorOf(unit.provider);
  const s: Spoken = { text, provider: unit.provider };
  (window as any).__lastVoice = { ...s, at: Date.now(), pitch: f.pitch, rate: f.rate, muted };
  onLine?.(s);
  if (muted || typeof speechSynthesis === "undefined") return text;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = Math.min(2, Math.max(0.1, f.pitch));
    u.rate = Math.min(2, Math.max(0.5, f.rate));
    u.volume = 0.9;
    const chosen = f.voice && voices.find(v => f.voice!.test(v.name));
    if (chosen) u.voice = chosen;
    else if (voices.length) u.voice = voices[hash(unit.provider) % voices.length];
    speechSynthesis.speak(u);
  } catch { /* speech unavailable */ }
  return text;
}

function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
