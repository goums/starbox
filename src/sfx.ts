type Kind = "laser" | "boom";

/** Short synthesised combat sounds. Silent while muted, and until the browser lets audio start after a click or key press. */
export function createSfx(options: { muted: () => boolean; context?: () => AudioContext | undefined; now?: () => number }) {
  let ctx: AudioContext | undefined, last = -Infinity;
  const now = options.now ?? (() => performance.now());
  const make = options.context ?? (() => {
    const Audio = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Audio ? new Audio() : undefined;
  });
  function play(kind: Kind) {
    if (options.muted()) return false;
    const t = now();
    if (kind === "laser" && t - last < 110) return false;
    if (kind === "laser") last = t;
    try {
      ctx ??= make();
      if (!ctx || ctx.state === "closed") return false;
      if (ctx.state === "suspended") { void ctx.resume(); return false; }
      const start = ctx.currentTime, gain = ctx.createGain();
      gain.connect(ctx.destination);
      if (kind === "laser") {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(1300, start);
        osc.frequency.exponentialRampToValueAtTime(260, start + .16);
        gain.gain.setValueAtTime(.035, start);
        gain.gain.exponentialRampToValueAtTime(.0001, start + .17);
        osc.connect(gain); osc.start(start); osc.stop(start + .18);
      } else {
        const length = Math.floor(ctx.sampleRate * .9), buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
        const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1400, start);
        filter.frequency.exponentialRampToValueAtTime(90, start + .8);
        noise.buffer = buffer;
        gain.gain.setValueAtTime(.16, start);
        gain.gain.exponentialRampToValueAtTime(.0001, start + .9);
        noise.connect(filter); filter.connect(gain); noise.start(start);
      }
      return true;
    } catch { return false; }
  }
  /** Call from a click or key press so the browser allows sound later. */
  function unlock() {
    try { ctx ??= make(); if (ctx?.state === "suspended") void ctx.resume(); } catch {}
  }
  return { play, unlock };
}
