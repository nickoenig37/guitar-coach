// Shared audio: synthesized guitar sounds, metronome clicks and the microphone.
import { chordMidiNotes, midiToFreq, type Chord } from '../music/chords';

let ctx: AudioContext | null = null;

export function getCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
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

export async function openMic(fftSize = 8192): Promise<MicHandle> {
  const ac = getCtx();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const src = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  return {
    analyser,
    stop: () => {
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
    },
  };
}
