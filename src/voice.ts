import type { Unit, ProviderId } from "./types";

interface Flavor { pitch: number; rate: number; ready: string[]; work: string[]; sleep: string[]; build: string[]; error: string[]; annoyed: string[] }

const generic: Flavor = {
  pitch: 1, rate: 1,
  ready: ["Ready to work!", "What do you want?", "Yes?", "Orders?"],
  work: ["Job's done!", "Work, work.", "Compiling, boss.", "Hmm?"],
  sleep: ["Zzz... five more minutes.", "Huh? I was resting.", "I'm cold-starting..."],
  build: ["Under construction!", "Hammering away!", "Almost ready!"],
  error: ["Something's burning!", "We have a problem!", "I don't feel so good."],
  annoyed: ["Stop poking me!", "I'm billing by the second, you know.", "That tickles!"],
};

export const FLAVORS: Record<ProviderId, Partial<Flavor>> = {
  boat: { pitch: 0.7, rate: 0.9, ready: ["Aye aye, captain!", "Ready to sail!", "Anchors aweigh!"], work: ["Smooth sailing!", "Cargo delivered!"], sleep: ["Dropped anchor, zzz..."], build: ["Laying the keel!", "Caulking the hull!"], error: ["We're taking on water!"], annoyed: ["Man overboard! ...oh, it's you."] },
  munito: { pitch: 0.6, rate: 1.05, ready: ["Locked and loaded!", "Fire when ready!"], work: ["Boom! Job's done!", "Target destroyed!"], sleep: ["Powder's wet, zzz..."], build: ["Packing the powder!"], error: ["Misfire!"], annoyed: ["Mind the fuse!"] },
  briq: { pitch: 1.3, rate: 1.1, ready: ["Click! Ready to build!", "Snapping into place!"], work: ["Another brick in the wall!", "Build complete!"], sleep: ["Powering down... click."], build: ["Stacking bricks!"], error: ["A piece fell off!"], annoyed: ["Don't step on me!"] },
  instabox: { pitch: 1.5, rate: 1.2, ready: ["Delivery in an instant!", "Instant! Box! Ready!"], work: ["Delivered!", "Say cheese!"], sleep: ["Shipping paused, zzz..."], build: ["Unboxing!", "Taping it up!"], error: ["Package damaged!"], annoyed: ["Fragile! Handle with care!"] },
  luxor: { pitch: 0.5, rate: 0.8, ready: ["The sands await.", "As the pharaoh commands.", "I am ready."], work: ["It is written. It is done.", "The pyramid stands."], sleep: ["Resting in the dunes..."], build: ["Raising the monument."], error: ["A curse upon this build!"], annoyed: ["Do not disturb the tomb!"] },
  agents37: { pitch: 0.55, rate: 0.95, ready: ["Agent thirty-seven, reporting.", "Mission accepted.", "Eyes only."], work: ["Mission accomplished.", "Operation complete."], sleep: ["Deep cover... zzz."], build: ["Establishing safehouse."], error: ["Cover blown!"], annoyed: ["You'll blow my cover!"] },
  runcloud: { pitch: 1.6, rate: 1.0, ready: ["Floating along!", "Head in the clouds, ready!", "Cloud nine!"], work: ["Rain check complete!", "Forecast: done!"], sleep: ["Drifting off... zzz."], build: ["Condensing!"], error: ["Thunderstorm incoming!"], annoyed: ["You're making me rain!"] },
  lizard: { pitch: 0.9, rate: 1.25, ready: ["Sssure thing!", "Ssssup?"], work: ["Ssssucceeded!", "Tail wagging, done!"], sleep: ["Sssunbathing... zzz."], build: ["Sssshedding skin!"], error: ["Lost my tail!"], annoyed: ["Sssstop that!"] },
  celesto: { pitch: 1.2, rate: 0.85, ready: ["Reaching for the stars!", "Cosmic and ready!"], work: ["Stellar work!", "Orbit complete!"], sleep: ["Drifting in orbit... zzz."], build: ["Forming a nebula!"], error: ["Houston, we have a problem."], annoyed: ["I'm light years from patient!"] },
  superserve: { pitch: 1.1, rate: 1.15, ready: ["Table for compute?", "Service with a smile!", "Right away!"], work: ["Order up!", "Served hot!"], sleep: ["Kitchen's closed, zzz."], build: ["Plating up!"], error: ["I dropped the tray!"], annoyed: ["Please don't ring the bell again!"] },
  orble: { pitch: 1.4, rate: 0.9, ready: ["Orb at your service.", "The orb sees all.", "Channeling..."], work: ["The prophecy is fulfilled.", "Magic complete!"], sleep: ["The glow dims... zzz."], build: ["Conjuring!"], error: ["The orb has cracked!"], annoyed: ["Do not shake the orb!"] },
  depot: { pitch: 0.65, rate: 1.0, ready: ["Forklift ready!", "Loading dock open!", "Where to, boss?"], work: ["Container delivered!", "Shipment complete!"], sleep: ["Clocked out, zzz."], build: ["Stacking containers!"], error: ["Crate fell off the truck!"], annoyed: ["Beep beep, backing up!"] },
  styne: { pitch: 1.7, rate: 1.1, ready: ["Oink! Ready to work!", "Oink oink?", "Snort! Yes?"], work: ["Oink! Job's done!", "Squeal of success!"], sleep: ["Snoring in the mud, zzz."], build: ["Building the sty!"], error: ["Oink! Oink! Trouble!"], annoyed: ["Oink off!"] },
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
export let muted = localStorage.getItem("sandbox-rts:muted") === "1";
export function setMuted(m: boolean) { muted = m; localStorage.setItem("sandbox-rts:muted", m ? "1" : "0"); if (m) speechSynthesis?.cancel(); }

export function lineFor(unit: Unit): string {
  const f = { ...generic, ...FLAVORS[unit.provider] } as Flavor;
  if (unit.id === lastUnit) clicks++; else { clicks = 1; lastUnit = unit.id; }
  if (clicks >= 5) return pick(f.annoyed);
  const pool = unit.state === "sleeping" ? f.sleep : unit.state === "deploying" ? f.build
    : unit.state === "error" ? f.error : clicks === 1 ? f.ready : f.work;
  return pick(pool);
}

/** Speaks a flavour line for the unit, returns the text (also exposed on window.__lastVoice). */
export function speakFor(unit: Unit, onLine?: (s: Spoken) => void): string {
  const text = lineFor(unit);
  const f = { ...generic, ...FLAVORS[unit.provider] } as Flavor;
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
    if (voices.length) u.voice = voices[hash(unit.provider) % voices.length];
    speechSynthesis.speak(u);
  } catch { /* speech unavailable */ }
  return text;
}

function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
