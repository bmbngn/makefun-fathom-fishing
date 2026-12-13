// FATHOM audio: every sound is synthesized with WebAudio — no audio files,
// no network. A soft ocean bed (filtered noise swells), sonar pings that
// drop in pitch with depth, a bite pluck, reel clicks whose rate follows
// tension, and a low leviathan groan for boss phases. Mute with M.

let ctx = null;
let master = null;
let muted = false;
let ambienceNodes = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startAmbience();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = filterFreq; filter.Q.value = 0.8;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  cast() { noiseBurst(0.35, 0.12, 900); tone(520, 0.25, 'sine', 0.05, 240); },
  splash() { noiseBurst(0.3, 0.2, 1400); noiseBurst(0.18, 0.12, 2400, 0.05); },
  // Sonar ping: deeper water, lower ping — you can hear the strata change.
  sonar(depthM) {
    const f = 1400 - Math.min(1000, depthM * 0.22);
    tone(f, 0.7, 'sine', 0.14, f * 0.92);
    tone(f * 2, 0.35, 'sine', 0.04, f * 1.8, 0.02);
  },
  bite() { tone(880, 0.12, 'triangle', 0.22, 1320); tone(1320, 0.18, 'triangle', 0.18, 1760, 0.07); },
  strike() { noiseBurst(0.15, 0.22, 700); tone(220, 0.2, 'square', 0.08, 140); },
  reelClick(tensionRatio) { noiseBurst(0.03, 0.05 + tensionRatio * 0.08, 2600); },
  creak() { tone(90, 0.4, 'sawtooth', 0.05, 60); },
  snap() { noiseBurst(0.12, 0.3, 3200); tone(1800, 0.3, 'sine', 0.12, 300, 0.02); },
  escape() { tone(600, 0.4, 'sine', 0.1, 220); },
  caught(big = false) {
    const base = big ? 392 : 523;
    [0, 4, 7, 12].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.35, 'triangle', 0.16, null, i * 0.09));
    noiseBurst(0.4, 0.14, 1600, 0.05);
  },
  coin() { tone(1568, 0.12, 'square', 0.06); tone(2093, 0.22, 'square', 0.06, null, 0.07); },
  buy() { sfx.coin(); tone(1047, 0.2, 'triangle', 0.12, null, 0.14); },
  quest() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, null, i * 0.1)); },
  sting() { tone(1400, 0.2, 'sawtooth', 0.08, 500); },
  steal() { tone(900, 0.25, 'sine', 0.12, 1500); },
  // The leviathan groan: two detuned low sines beating against each other.
  groan() {
    tone(55, 1.6, 'sine', 0.3, 42);
    tone(58.5, 1.6, 'sine', 0.22, 45);
    noiseBurst(1.2, 0.05, 180);
  },
  telegraph() { tone(196, 0.5, 'square', 0.1, 196); tone(196, 0.5, 'square', 0.1, 196, 0.55); },
};

// Ocean bed: looped brown-ish noise through a slow-breathing lowpass, plus
// occasional distant whale-ish sine swells. Depth darkens the filter, so
// sinking into the trench literally sounds deeper.
function startAmbience() {
  if (!ctx || ambienceNodes) return;
  const len = ctx.sampleRate * 4;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 520;
  const gain = ctx.createGain(); gain.gain.value = 0.16;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start(); lfo.start();
  ambienceNodes = { filter, gain };
}

export function setAmbienceDepth(depthM) {
  if (!ambienceNodes || !ctx) return;
  const f = Math.max(90, 560 - depthM * 0.11);
  ambienceNodes.filter.frequency.setTargetAtTime(f, ctx.currentTime, 0.6);
}

// A soft musical motif for the title screen: slow plucked notes over the
// ocean bed, pentatonic so it never clashes with the sonar pings.
export function titleMotif() {
  const notes = [262, 330, 392, 494, 587, 494, 392, 330];
  notes.forEach((f, i) => tone(f, 1.1, 'triangle', 0.07, null, i * 0.55));
}
