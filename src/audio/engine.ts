// Shared audio: synthesized guitar sounds, metronome clicks and the microphone.
import { chordMidiNotes, midiToFreq, type Chord } from '../music/chords';

let ctx: AudioContext | null = null;

// iPhone/iPad (Safari 17+): ask for "playback" audio so sound still plays with the silent switch on.
// While the mic is open it must be "play-and-record".
type SessionNav = Navigator & { audioSession?: { type: string } };
let micsOpen = 0;
function setAudioSession(type: 'playback' | 'play-and-record') {
  const n = navigator as SessionNav;
  try { if (n.audioSession && n.audioSession.type !== type) n.audioSession.type = type; } catch { /* not supported */ }
}

/** For other mic users (the recorder): switch the audio session while the mic is open. */
export function micSessionOpen() { micsOpen++; setAudioSession('play-and-record'); }
export function micSessionClose() { if (micsOpen > 0 && --micsOpen === 0) setAudioSession('playback'); }

export function getCtx(): AudioContext {
  if (!ctx) {
    if (!micsOpen) setAudioSession('playback');
    ctx = new AudioContext();
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gcCtx = ctx; // for automated tests
  }
  // 'suspended', or 'interrupted' on iPhone/iPad (a call, Siri, another app took the sound)
  if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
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
export function getMaster(): GainNode {
  const ac = getCtx();
  if (!master) {
    master = ac.createGain();
    master.gain.value = 0.6;
    master.connect(ac.destination);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gcMaster = master; // tests: "play through a speaker"
  }
  return master;
}

/** Pluck a note. Returns a function that silences it, also when it's still waiting to sound. */
export function playNote(midi: number, when = 0, volume = 0.5): () => void {
  const ac = getCtx();
  const src = ac.createBufferSource();
  src.buffer = pluckBuffer(midiToFreq(midi));
  const g = ac.createGain();
  g.gain.value = volume;
  src.connect(g).connect(getMaster());
  src.start(when || ac.currentTime);
  return () => {
    g.gain.setTargetAtTime(0, ac.currentTime, 0.01); // (a quick fade: cutting it dead would click)
    src.stop(ac.currentTime + 0.08);
  };
}

// ---- Capo: shapes stay the same, everything sounds N frets (semitones) higher ----
let capoFrets = 0;
export const getCapo = () => capoFrets;
export function setCapo(frets: number) { capoFrets = Math.max(-2, Math.min(9, Math.round(frets))); } // negative = tuned down
const sounding = (chord: Chord) => chordMidiNotes(chord).map(m => m + capoFrets);

/** Strum a chord. direction 'down' goes thick string → thin string. */
export function strumChord(chord: Chord, direction: 'down' | 'up' = 'down', when = 0, volume = 0.35, spread = 0.025) {
  const ac = getCtx();
  const start = when || ac.currentTime;
  let notes = sounding(chord);
  if (direction === 'up') notes = notes.slice().reverse().slice(0, 4); // up-strums usually hit the thin strings
  notes.forEach((m, i) => playNote(m, start + i * spread, direction === 'up' ? volume * 0.7 : volume));
}

/** Play one slot of a strum pattern (D, U or B). Bass notes alternate between the two lowest strings. */
export function playSlot(chord: Chord, c: string, slotIndex: number, when: number, volume = 0.3) {
  if (c === 'D') strumChord(chord, 'down', when, volume);
  else if (c === 'U') strumChord(chord, 'up', when, volume * 0.8);
  else if (c === 'B') {
    const notes = sounding(chord);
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

// ---- Drum kit (synthesised, no samples needed) ----
let noiseBuf: AudioBuffer | null = null;
function noise(ac: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
export function drum(kind: 'kick' | 'snare' | 'hat', when: number, volume = 0.5) {
  const ac = getCtx();
  const out = ac.createGain();
  out.connect(getMaster());
  if (kind === 'kick') {
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(140, when);
    o.frequency.exponentialRampToValueAtTime(42, when + 0.13);
    out.gain.setValueAtTime(volume * 1.6, when);
    out.gain.exponentialRampToValueAtTime(0.001, when + 0.32);
    o.connect(out); o.start(when); o.stop(when + 0.34);
    return;
  }
  const src = ac.createBufferSource();
  src.buffer = noise(ac);
  const f = ac.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = kind === 'hat' ? 7000 : 1200;
  const len = kind === 'hat' ? 0.045 : 0.16;
  out.gain.setValueAtTime(kind === 'hat' ? volume * 0.35 : volume * 0.9, when);
  out.gain.exponentialRampToValueAtTime(0.001, when + len);
  src.connect(f).connect(out);
  src.start(when, Math.random() * 0.5); src.stop(when + len + 0.01);
  if (kind === 'snare') { // the drum's body
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 190;
    g.gain.setValueAtTime(volume * 0.6, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
    o.connect(g).connect(getMaster()); o.start(when); o.stop(when + 0.1);
  }
}

/** One 16th-note step of a simple beat. 4/4: rock beat; 3/4: boom-chick-chick. */
export function drumStep(sixteenth: number, beatsPerBar: number, when: number, volume = 0.5) {
  const pos = sixteenth % (beatsPerBar * 4);
  if (pos % 2) return; // eighth notes only
  const beat = pos / 4;
  if (pos % 4 === 0) {
    if (beatsPerBar === 3) { if (beat === 0) drum('kick', when, volume); else drum('snare', when, volume * 0.55); }
    else if (beat % 2 === 0) drum('kick', when, volume); else drum('snare', when, volume);
  }
  drum('hat', when, volume * (pos % 4 === 0 ? 1 : 0.6));
}

/** A crowd cheering (for a great score). */
export function cheer(volume = 0.4) {
  const ac = getCtx();
  const t = ac.currentTime + 0.05;
  for (let layer = 0; layer < 3; layer++) {
    const src = ac.createBufferSource();
    src.buffer = noise(ac); src.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(700 + layer * 500, t);
    bp.frequency.linearRampToValueAtTime(1100 + layer * 600, t + 1.2);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume / 3, t + 0.35 + layer * 0.1);
    g.gain.setValueAtTime(volume / 3, t + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
    // wobble so it sounds like many voices
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 5 + layer * 2.3; lg.gain.value = volume / 10;
    lfo.connect(lg).connect(g.gain);
    src.connect(bp).connect(g).connect(getMaster());
    src.start(t); src.stop(t + 3.1); lfo.start(t); lfo.stop(t + 3.1);
  }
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

  /** Change the tempo from the next tick on. Returns that tick and its time (everything before it is already scheduled). */
  retime(bpm: number): { tick: number; time: number } {
    this.opts.bpm = bpm;
    return { tick: this.tick, time: this.nextTime };
  }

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
      // The page was frozen or in the background: skip what we missed instead of playing it all at once
      if (time > ac.currentTime - 0.1) {
        this.opts.onTick(t, time);
        if (this.timer === null) return; // (stopped from inside onTick)
        const delay = Math.max(0, (time - ac.currentTime) * 1000);
        this.visualTimers.push(window.setTimeout(() => this.opts.onVisual(t), delay));
      }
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
  micsOpen++;
  setAudioSession('play-and-record');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    if (--micsOpen === 0) setAudioSession('playback');
    throw e;
  }
  const src = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = fftSize;
  analyser.smoothingTimeConstant = 0;
  src.connect(analyser);
  let detach = () => {};
  let closed = false;
  if (onOnset) {
    try { detach = await attachOnsetDetector(src, onOnset); } catch (e) {
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
      if (--micsOpen === 0) setAudioSession('playback');
      throw e;
    }
  }
  return {
    analyser,
    stop: () => {
      if (closed) return;
      closed = true;
      detach();
      src.disconnect();
      stream.getTracks().forEach(t => t.stop());
      if (--micsOpen === 0) setAudioSession('playback');
    },
  };
}

// ---- Strum (onset) detector: runs on the audio thread for precise timing ----
const ONSET_WORKLET = `
// Two detectors share one refractory period:
//  1. energy jump (a strum or pick after quiet or ringing strings)
//  2. spectral flux: the sound's frequency content changes (a new note at the same loudness)
const N = 1024, HOP = 256;
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
class OnsetDetector extends AudioWorkletProcessor {
  constructor() {
    super();
    // fixed-size ring buffers: no memory is allocated while audio runs (that would cause glitches)
    this.hE = new Float64Array(48); this.hT = new Float64Array(48); this.hN = 0; this.hPos = 0;
    this.acc = 0; this.n = 0; this.last = -1; this.sens = 1;
    this.buf = new Float32Array(N); this.pos = 0; this.sinceHop = 0;
    this.win = new Float32Array(N); for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
    this.re = new Float32Array(N); this.im = new Float32Array(N);
    this.L = [new Float32Array(N / 2), new Float32Array(N / 2), new Float32Array(N / 2)]; this.lIdx = 0; this.frames = 0;
    this.fH = new Float64Array(40); this.fN = 0; this.fPos = 0; this.lastE = 0;
    const w0 = 2 * Math.PI * 1500 / sampleRate, al = Math.sin(w0) / (2 * 0.707), c = Math.cos(w0), a0 = 1 + al;
    this.lp = { b0: (1 - c) / 2 / a0, b1: (1 - c) / a0, b2: (1 - c) / 2 / a0, a1: -2 * c / a0, a2: (1 - al) / a0 };
    this.z = new Float64Array(8); // filter state: two stages × (x1, x2, y1, y2)
    this.port.onmessage = (e) => { if (e.data && e.data.sens) this.sens = e.data.sens; };
  }
  lowpass(x) {
    const f = this.lp, z = this.z;
    for (let st = 0; st < 2; st++) {
      const o = st * 4;
      const y = f.b0 * x + f.b1 * z[o] + f.b2 * z[o + 1] - f.a1 * z[o + 2] - f.a2 * z[o + 3];
      z[o + 1] = z[o]; z[o] = x; z[o + 3] = z[o + 2]; z[o + 2] = y;
      x = y;
    }
    return x;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      const lx = this.lowpass(x); // the energy detector only looks at the guitar's main range
      this.acc += lx * lx;
      this.buf[this.pos] = x; this.pos = (this.pos + 1) % N;
      if (++this.n === 128) { this.block(this.acc / 128, (currentFrame + i) / sampleRate); this.acc = 0; this.n = 0; }
      if (++this.sinceHop === HOP) { this.sinceHop = 0; this.spectral((currentFrame + i) / sampleRate); }
    }
    return true;
  }
  fire(t, kind) {
    if (t - this.last < 0.09) return;
    this.last = t;
    this.port.postMessage({ t, kind });
  }
  block(e, t) {
    // ring of the last 48 block energies; index k counts back from the newest (0 = newest)
    this.hE[this.hPos] = e; this.hT[this.hPos] = t; this.hPos = (this.hPos + 1) % 48; if (this.hN < 48) this.hN++;
    if (this.hN < 40) return;
    const at = (k) => (this.hPos - 1 - k + 96) % 48;
    let short = 0;
    for (let k = 0; k < 8; k++) short += this.hE[at(k)];
    short /= 8;
    this.lastE = short;
    let ref = 0;
    for (let k = 12; k < 40; k++) ref += this.hE[at(k)];
    ref /= 28;
    const minEnergy = 1.5e-5 / this.sens;
    if (short > minEnergy && short > ref * 1.7) {
      let start = t;
      for (let k = 7; k >= 0; k--) { const j = at(k); if (this.hE[j] > ref * 1.7 && this.hE[j] > minEnergy) { start = this.hT[j]; break; } }
      this.fire(start - 128 / sampleRate, 'energy');
    }
  }
  spectral(t) {
    const re = this.re, im = this.im;
    for (let i = 0; i < N; i++) { re[i] = this.buf[(this.pos + i) % N] * this.win[i]; im[i] = 0; }
    fft(re, im);
    const binHz = sampleRate / N;
    const hi = Math.min(N / 2, Math.ceil(7000 / binHz));
    const tickLo = Math.floor(3100 / binHz), tickHi = Math.ceil(4500 / binHz); // the game's metronome tick lives here
    const L = this.L[this.lIdx];
    const prev = this.L[(this.lIdx + 1) % 3]; // the frame 2 hops back (~10 ms)
    for (let k = 2; k < hi; k++) L[k] = Math.log(1 + 200 * Math.sqrt(re[k] * re[k] + im[k] * im[k]) / N);
    this.lIdx = (this.lIdx + 1) % 3;
    if (++this.frames < 3) return;
    let flux = 0;
    for (let k = 2; k < hi; k++) { if (k >= tickLo && k <= tickHi) continue; const d = L[k] - prev[k]; if (d > 0) flux += d; }
    let mean = 0;
    for (let k = 0; k < this.fN; k++) mean += this.fH[k];
    mean = this.fN ? mean / this.fN : flux;
    this.fH[this.fPos] = flux; this.fPos = (this.fPos + 1) % 40; if (this.fN < 40) this.fN++;
    const minEnergy = 1.5e-5 / this.sens;
    if (this.fN >= 20 && this.lastE > minEnergy && flux > mean * 2.2 + 0.4) this.fire(t - (N * 0.6) / sampleRate, 'flux');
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
    workletReady.catch(() => { workletReady = null; }); // try again next time
  }
  await workletReady;
  // Remove low rumble; the detector itself handles the rest (and ignores the metronome tick's frequencies)
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 70;
  const node = new AudioWorkletNode(ac, 'onset-detector');
  const sink = ac.createGain();
  sink.gain.value = 0;
  src.connect(hp).connect(node).connect(sink).connect(ac.destination);
  node.port.onmessage = (e: MessageEvent<{ t: number; kind: string }>) => onOnset(e.data.t, e.data.kind === 'flux' ? 1 : 0);
  return () => { node.port.onmessage = null; src.disconnect(hp); node.disconnect(); };
}

// ---- Timing calibration (how late the speaker → ear → hand → mic chain is) ----
const LATENCY_KEY = 'gc.latency';
export function getLatency(): number {
  const v = parseFloat(localStorage.getItem(LATENCY_KEY) ?? '');
  return Number.isFinite(v) ? v : 0.06;
}
export function setLatency(v: number) { localStorage.setItem(LATENCY_KEY, String(v)); }
