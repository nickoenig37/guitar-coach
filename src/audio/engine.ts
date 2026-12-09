// Shared audio: synthesized guitar sounds, metronome clicks and the microphone.
import { chordMidiNotes, midiToFreq, type Chord } from '../music/chords';

let ctx: AudioContext | null = null;

export function getCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gcCtx = ctx; // for automated tests
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// ---- Plucked string (Karplus-Strong), rendered once per note and cached ----
const pluckCache = new Map<number, AudioBuffer>();

function pluckBuffer(freq: number): AudioBuffer {
  const key = Math.round(freq * 100);
  const cached = pluckCache.get(key);
  if (cached) return cached;
  const ac = getCtx();
  const sr = ac.sampleRate;
  const len = Math.floor(sr * 2.5);
  const buf = ac.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const period = Math.max(2, Math.round(sr / freq));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
  // Soften the initial noise burst a little (like a pick rather than a click)
  for (let i = 1; i < period; i++) ring[i] = 0.5 * (ring[i] + ring[i - 1]);
  let idx = 0;
  const decay = 0.996;
  for (let n = 0; n < len; n++) {
    const next = (idx + 1) % period;
    const v = ring[idx];
    out[n] = v;
    ring[idx] = decay * 0.5 * (v + ring[next]);
    idx = next;
  }
  pluckCache.set(key, buf);
  return buf;
}

let master: GainNode | null = null;
function getMaster(): GainNode {
  const ac = getCtx();
  if (!master) {
    master = ac.createGain();
    master.gain.value = 0.6;
    master.connect(ac.destination);
  }
  return master;
}

export function playNote(midi: number, when = 0, volume = 0.5) {
  const ac = getCtx();
  const src = ac.createBufferSource();
  src.buffer = pluckBuffer(midiToFreq(midi));
  const g = ac.createGain();
  g.gain.value = volume;
  src.connect(g).connect(getMaster());
  src.start(when || ac.currentTime);
}

/** Strum a chord. direction 'down' goes thick string → thin string. */
export function strumChord(chord: Chord, direction: 'down' | 'up' = 'down', when = 0, volume = 0.35, spread = 0.025) {
  const ac = getCtx();
  const start = when || ac.currentTime;
  let notes = chordMidiNotes(chord);
  if (direction === 'up') notes = notes.slice().reverse().slice(0, 4); // up-strums usually hit the thin strings
  notes.forEach((m, i) => playNote(m, start + i * spread, direction === 'up' ? volume * 0.7 : volume));
}

/** Play one slot of a strum pattern (D, U or B). Bass notes alternate between the two lowest strings. */
export function playSlot(chord: Chord, c: string, slotIndex: number, when: number, volume = 0.3) {
  if (c === 'D') strumChord(chord, 'down', when, volume);
  else if (c === 'U') strumChord(chord, 'up', when, volume * 0.8);
  else if (c === 'B') {
    const notes = chordMidiNotes(chord);
    const alt = Math.floor(slotIndex / 4) % 2 === 1 && notes.length > 1;
    playNote(alt ? notes[1] : notes[0], when, volume * 1.6);
  }
}

/** A very short, high tick. The onset detector filters out high frequencies, so it won't mistake this for a strum. */
export function tick(when: number, accent: boolean, volume = 0.25) {
  const ac = getCtx();
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.frequency.value = accent ? 4200 : 3400;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(volume, when + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.025);
  osc.connect(g).connect(getMaster());
  osc.start(when);
  osc.stop(when + 0.03);
}

export function click(when: number, accent: boolean) {
  const ac = getCtx();
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  osc.connect(g).connect(getMaster());
  osc.start(when);
  osc.stop(when + 0.06);
}

// ---- Beat clock: schedules ticks ahead of time on the audio clock ----
export interface ClockOptions {
  bpm: number;
  subdivisions: number; // ticks per beat (1 = quarter notes, 2 = eighth notes)
  onTick: (tick: number, time: number) => void; // called slightly before the tick sounds; schedule audio at `time`
  onVisual: (tick: number) => void; // called right when the tick sounds
}

export class BeatClock {
  private timer: number | null = null;
  private nextTime = 0;
  private tick = 0;
  private visualTimers: number[] = [];
  opts: ClockOptions;
  constructor(opts: ClockOptions) { this.opts = opts; }

  start(startDelay = 0.1) {
    const ac = getCtx();
    this.stop();
    this.tick = 0;
    this.nextTime = ac.currentTime + startDelay;
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  private schedule() {
    const ac = getCtx();
    while (this.nextTime < ac.currentTime + 0.12) {
      const t = this.tick;
      const time = this.nextTime;
      this.opts.onTick(t, time);
      const delay = Math.max(0, (time - ac.currentTime) * 1000);
      this.visualTimers.push(window.setTimeout(() => this.opts.onVisual(t), delay));
      this.nextTime += 60 / this.opts.bpm / this.opts.subdivisions;
      this.tick++;
    }
    if (this.visualTimers.length > 64) this.visualTimers = this.visualTimers.slice(-16);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.visualTimers.forEach(id => window.clearTimeout(id));
    this.visualTimers = [];
  }
}

// ---- Microphone ----
export interface MicHandle {
  analyser: AnalyserNode;
  stop: () => void;
}

/**
 * Opens the microphone. If onOnset is given, a strum detector runs alongside and reports the
 * exact audio-clock time of every strum or pluck it hears.
 */
export async function openMic(fftSize = 8192, onOnset?: (time: number, energy: number) => void): Promise<MicHandle> {
  const ac = getCtx();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const src = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  let detach = () => {};
  if (onOnset) detach = await attachOnsetDetector(src, onOnset);
  return {
    analyser,
    stop: () => {
      detach();
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
    },
  };
}

// ---- Strum (onset) detector: runs on the audio thread for precise timing ----
const ONSET_WORKLET = `
class OnsetDetector extends AudioWorkletProcessor {
  constructor() {
    super();
    this.hist = []; this.acc = 0; this.n = 0; this.last = -1; this.sens = 1;
    this.port.onmessage = (e) => { if (e.data && e.data.sens) this.sens = e.data.sens; };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i] * ch[i];
      if (++this.n === 128) {
        this.block(this.acc / 128, (currentFrame + i) / sampleRate);
        this.acc = 0; this.n = 0;
      }
    }
    return true;
  }
  block(e, t) {
    // e = energy of a 128-sample block. Blocks are shorter than one vibration of a low string,
    // so we smooth over ~8 blocks (~21 ms) before comparing.
    const h = this.hist;
    h.push({ e, t }); if (h.length > 48) h.shift();
    const n = h.length;
    if (n < 40) return;
    let short = 0;
    for (let k = n - 8; k < n; k++) short += h[k].e;
    short /= 8;
    let ref = 0;
    for (let k = n - 40; k < n - 12; k++) ref += h[k].e;
    ref /= 28;
    const minEnergy = 1.5e-5 / this.sens;
    if (short > minEnergy && short > ref * 1.7 && t - this.last > 0.12) {
      // date the strum from the first block in the window that jumped up
      let start = h[n - 1].t;
      for (let k = n - 8; k < n; k++) { if (h[k].e > ref * 1.7 && h[k].e > minEnergy) { start = h[k].t; break; } }
      this.last = t;
      this.port.postMessage({ t: start - 128 / sampleRate, e: short });
    }
  }
}
registerProcessor('onset-detector', OnsetDetector);
`;

let workletReady: Promise<void> | null = null;

async function attachOnsetDetector(src: AudioNode, onOnset: (time: number, energy: number) => void): Promise<() => void> {
  const ac = getCtx();
  if (!workletReady) {
    const url = URL.createObjectURL(new Blob([ONSET_WORKLET], { type: 'application/javascript' }));
    workletReady = ac.audioWorklet.addModule(url);
  }
  await workletReady;
  // Keep only the guitar's main range, so metronome ticks and hiss don't count as strums
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1500;
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 70;
  const node = new AudioWorkletNode(ac, 'onset-detector');
  const sink = ac.createGain();
  sink.gain.value = 0;
  src.connect(hp).connect(lp).connect(node).connect(sink).connect(ac.destination);
  node.port.onmessage = (e: MessageEvent<{ t: number; e: number }>) => onOnset(e.data.t, e.data.e);
  return () => { node.port.onmessage = null; src.disconnect(hp); node.disconnect(); };
}

// ---- Timing calibration (how late the speaker → ear → hand → mic chain is) ----
const LATENCY_KEY = 'gc.latency';
export function getLatency(): number {
  const v = parseFloat(localStorage.getItem(LATENCY_KEY) ?? '');
  return Number.isFinite(v) ? v : 0.06;
}
export function setLatency(v: number) { localStorage.setItem(LATENCY_KEY, String(v)); }
