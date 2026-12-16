import type { SoundPoint } from "./factions";

type Kind = "laser" | "boom";
const MASTER = .5;

interface Bus { input: AudioNode; reverb: AudioNode; noise: AudioBuffer }

/** Layered sci-fi combat sounds, synthesised. Silent while muted, and until the browser lets audio start after a click or key press. */
export function createSfx(options: { muted: () => boolean; context?: () => AudioContext | undefined; now?: () => number; random?: () => number }) {
  let ctx: AudioContext | undefined, bus: Bus | undefined, last = -Infinity;
  const now = options.now ?? (() => performance.now());
  const rand = options.random ?? Math.random;
  const make = options.context ?? (() => {
    const Audio = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Audio ? new Audio() : undefined;
  });

  function build(c: AudioContext): Bus {
    const master = c.createGain();
    master.gain.value = MASTER;
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -16; squash.ratio.value = 5; squash.attack.value = .004; squash.release.value = .2;
    master.connect(squash); squash.connect(c.destination);
    const reverb = c.createConvolver(), length = Math.floor(c.sampleRate * 1.1);
    const impulse = c.createBuffer(2, length, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (rand() * 2 - 1) * (1 - i / length) ** 3;
    }
    reverb.buffer = impulse;
    const wet = c.createGain();
    wet.gain.value = .55;
    reverb.connect(wet); wet.connect(master);
    const size = Math.floor(c.sampleRate * 1.6), noise = c.createBuffer(1, size, c.sampleRate), white = noise.getChannelData(0);
    for (let i = 0; i < size; i++) white[i] = rand() * 2 - 1;
    return { input: master, reverb, noise };
  }

  function path(c: AudioContext, b: Bus, volume: number, pan: number, send: number) {
    const out = c.createGain();
    out.gain.value = volume;
    let end: AudioNode = out;
    if (c.createStereoPanner) {
      const panner = c.createStereoPanner();
      panner.pan.value = pan;
      out.connect(panner); end = panner;
    }
    end.connect(b.input);
    const wet = c.createGain();
    wet.gain.value = send;
    end.connect(wet); wet.connect(b.reverb);
    return out;
  }

  function tone(c: AudioContext, to: AudioNode, type: OscillatorType, from: number, low: number, t: number, drop: number, peak: number, decay: number, cutoff?: [number, number]) {
    const osc = c.createOscillator(), gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, low), t + drop);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + .003);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .003 + decay);
    let tail: AudioNode = osc;
    if (cutoff) {
      const filter = c.createBiquadFilter();
      filter.type = "lowpass"; filter.Q.value = 4;
      filter.frequency.setValueAtTime(cutoff[0], t);
      filter.frequency.exponentialRampToValueAtTime(cutoff[1], t + drop);
      osc.connect(filter); tail = filter;
    }
    tail.connect(gain); gain.connect(to);
    osc.start(t); osc.stop(t + decay + .05);
  }

  function burst(c: AudioContext, b: Bus, to: AudioNode, t: number, type: BiquadFilterType, from: number, low: number, sweep: number, peak: number, decay: number, offset = rand() * .4) {
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = b.noise;
    filter.type = type; filter.Q.value = .8;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, low), t + sweep);
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + .003);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .003 + decay);
    source.connect(filter); filter.connect(gain); gain.connect(to);
    source.start(t, offset, decay + .05);
  }

  function laser(c: AudioContext, b: Bus, at: SoundPoint | undefined) {
    const near = at?.near ?? .7, pan = Math.max(-1, Math.min(1, at?.pan ?? 0)) * .8;
    const t = c.currentTime, r = 1 + (rand() - .5) * .2;
    const out = path(c, b, .3 + .7 * near, pan, .2);
    tone(c, out, "sawtooth", 2300 * r, 230 * r, t, .22, .5, .22, [7500, 650]);
    tone(c, out, "square", 1150 * r, 130 * r, t, .17, .2, .16, [4200, 500]);
    tone(c, out, "sine", 210 * r, 52, t, .1, .55, .12);
    burst(c, b, out, t, "highpass", 3200, 1400, .05, .4, .06);
  }

  function boom(c: AudioContext, b: Bus, at: SoundPoint | undefined) {
    const near = at?.near ?? .7, pan = Math.max(-1, Math.min(1, at?.pan ?? 0)) * .7;
    const t = c.currentTime, r = 1 + (rand() - .5) * .16;
    const out = path(c, b, .4 + .6 * near, pan, .45);
    tone(c, out, "sine", 100 * r, 28, t, 1, 1, 1.25);
    tone(c, out, "triangle", 230 * r, 55, t, .5, .4, .55);
    burst(c, b, out, t, "lowpass", 3200 * (.3 + .7 * near), 60, 1.3, .9, 1.35);
    burst(c, b, out, t, "bandpass", 900, 200, .4, .3, .45);
    for (let i = 0; i < 11; i++) {
      const when = t + .1 + rand() * 1.4, fade = 1 - (when - t) / 1.7;
      burst(c, b, out, when, "highpass", 1500 + rand() * 2500, 900, .03, .22 * fade, .035 + rand() * .03);
    }
  }

  function play(kind: Kind, at?: SoundPoint) {
    if (options.muted()) return false;
    const t = now();
    if (kind === "laser" && t - last < 110) return false;
    if (kind === "laser") last = t;
    try {
      ctx ??= make();
      if (!ctx || ctx.state === "closed") return false;
      if (ctx.state === "suspended") { void ctx.resume(); return false; }
      bus ??= build(ctx);
      (kind === "laser" ? laser : boom)(ctx, bus, at);
      return true;
    } catch { return false; }
  }
  /** Call from a click or key press so the browser allows sound later. */
  function unlock() {
    try { ctx ??= make(); if (ctx?.state === "suspended") void ctx.resume(); } catch {}
  }
  return { play, unlock };
}
