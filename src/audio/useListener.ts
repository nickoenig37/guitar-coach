import { useCallback, useEffect, useRef, useState } from 'react';
import { useWakeLock } from '../useWakeLock';
import { getCapo, getCtx, openMic, type MicHandle } from './engine';
import { detectPitch } from './detect';
import { stringPitch } from './tuner';
import { LOOKS, rankChords, readChord, type ChordScore, type Strum } from './chordCheck';
import { NOTE_LO } from './noteFeatures';
import { readNotes } from './noteModel';

/** A strum that has been listened to for long enough to judge. Pass it to `strumMatches` or `diagnose` (chordCheck.ts). */
export interface HeardStrum extends Strum {
  id: number; // counts up: a new number is a new strum
  at: number; // when it started, on the audio clock
}

export interface ListenState {
  level: number; // 0..1 loudness
  chroma: number[]; // how much of each note name is sounding (0 = C), for drawing
  scores: ChordScore[]; // best first; empty when quiet, or when it's not a chord (one sung note, a noise)
  notes: number[]; // the separate notes sounding (MIDI, shape names: the capo is taken off)
  pitch: number | null;
  strum: HeardStrum | null; // the last strum, ready about 0.4 s after it started
}

const EMPTY: ListenState = { level: 0, chroma: new Array(12).fill(0), scores: [], notes: [], pitch: null, strum: null };

const LAST_LOOK = Math.max(...LOOKS.map(l => l[1]));
const LIVE_EVERY = 0.1; // seconds between looks at a ringing chord

/**
 * Opens the microphone and listens. mode 'pitch' runs the tuner ~30 times a second. mode 'chord' finds each strum and
 * works out which notes it had: once properly per strum (`strum`), and about 10 times a second while it rings (`scores`).
 */
export function useListener(mode: 'chord' | 'pitch', candidates?: string[], onOnset?: (time: number) => void, tuneTo?: number) {
  const [listening, setListening] = useState(false);
  useWakeLock(listening); // keep the screen on while the mic is listening
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<ListenState>(EMPTY);
  const micRef = useRef<MicHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  // Latest spectrum (dB per FFT bin), for checking whether a particular note just got louder
  const spectrum = useRef<{ db: Float32Array; sampleRate: number; fftSize: number } | null>(null);
  const tuneRef = useRef(tuneTo); // (pitch mode) the string being tuned, in Hz: listen for that one
  tuneRef.current = tuneTo;
  const candRef = useRef(candidates);
  candRef.current = candidates;
  const onsetRef = useRef(onOnset);
  onsetRef.current = onOnset;
  const wantsOnsets = !!onOnset || mode === 'chord';
  const readRef = useRef<((at: number, until: number) => Strum) | null>(null);
  const run = useRef(0); // goes up on every stop: a mic that finishes opening after that is closed again
  const opening = useRef<Promise<boolean> | null>(null);

  const stop = useCallback(() => {
    run.current++;
    opening.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    readRef.current = null;
    setListening(false);
    setState(EMPTY);
  }, []);

  const open = useCallback(async (): Promise<boolean> => {
    const my = run.current;
    setError(null);
    try {
      // The strum being listened to: when it started, and when its last string (so far) was heard
      let now: { start: number; last: number } | null = null, lastOnset = -1, ids = 0;
      let finish: (until: number) => void = () => {};
      const heardOnset = (t: number) => {
        if (mode === 'chord') {
          if (now && t - now.last < 0.2 && t - now.start < 0.35) now.last = t; // a slow strum, string after string
          else { if (now) finish(t); now = { start: t, last: t }; }
          lastOnset = t;
        }
        onsetRef.current?.(t);
      };
      const mic = await openMic(mode === 'chord' ? 32768 : 8192, wantsOnsets ? heardOnset : undefined);
      if (my !== run.current) { mic.stop(); return false; }
      micRef.current = mic;
      setListening(true);
      const an = mic.analyser;
      const sr = getCtx().sampleRate;
      const time = new Float32Array(an.fftSize);
      const freq = new Float32Array(mode === 'pitch' ? an.frequencyBinCount : 0);
      const setPart = (p: Partial<ListenState>) => setState(s => ({ ...s, ...p }));
      /** The sound between two moments of the last half second or so (audio clock). */
      const between = (from: number, to: number) => {
        const end = getCtx().currentTime, at = (t: number) => Math.max(0, Math.min(time.length, Math.round(time.length - (end - t) * sr)));
        return time.subarray(at(from), at(to));
      };
      const loudness = (x: Float32Array) => { let s = 0; for (const v of x) s += v * v; return Math.sqrt(s / (x.length || 1)); };
      /** Listen to a strum that started at `at` and ended (or was cut off by the next one) at `until`. */
      const read = (at: number, until: number, from = at): Strum => {
        an.getFloatTimeDomainData(time);
        const stop = Math.min(until, getCtx().currentTime), looks = [];
        let last = 0;
        for (const [a, b] of LOOKS) {
          const end = Math.min(from + b, stop);
          if (end - from - a < 0.09 || end - last < 0.02) continue;
          looks.push(readChord(readNotes(between(from + a, end), sr), getCapo()));
          last = end;
        }
        const late = Math.min(from + 0.3, stop);
        return { looks, fade: late - at < 0.2 ? 1 : loudness(between(late - 0.08, late)) / (loudness(between(at, at + 0.08)) || 1) };
      };
      readRef.current = read;
      finish = until => {
        if (!now) return;
        const { start, last } = now;
        now = null;
        const s = read(start, until, last);
        if (s.looks.length) setPart({ strum: { ...s, id: ++ids, at: start } });
      };
      let frame = 0, lastLook = 0, wasQuiet = true;
      const loop = () => {
        rafRef.current = requestAnimationFrame(loop);
        if (frame++ % 2) return; // ~30 fps is plenty
        an.getFloatTimeDomainData(time);
        const rms = loudness(time.subarray(time.length - 2048)), level = Math.min(1, rms * 12);
        if (mode === 'pitch') {
          if (wantsOnsets) { an.getFloatFrequencyData(freq); spectrum.current = { db: freq, sampleRate: sr, fftSize: an.fftSize }; }
          setPart({ level, pitch: tuneRef.current ? stringPitch(time, sr, tuneRef.current) : detectPitch(time, sr) });
          return;
        }
        const t = getCtx().currentTime;
        if (now && t >= now.last + LAST_LOOK + 0.01) { finish(t); wasQuiet = false; }
        if (rms < 0.006) {
          wasQuiet = true;
          setState(s => ({ ...s, level, chroma: s.chroma.map(x => x * 0.8), scores: [], notes: [] }));
          return;
        }
        const from = Math.max(lastOnset + LOOKS[0][0], t - 0.4);
        if (t - from < 0.16 || t - lastLook < LIVE_EVERY) { setPart({ level }); return; }
        lastLook = t;
        const r = readChord(readNotes(between(from, t), sr), getCapo()), scores = rankChords(r, candRef.current);
        const notes = Array.from(r.p, (p, i) => (p >= 0.5 ? NOTE_LO + i - r.capo : -1)).filter(m => m >= 0);
        setPart({ level, chroma: Array.from(r.pcs), scores, notes });
        // A strum so soft (or so early) that its start went unnoticed
        if (wasQuiet && !now && t - lastOnset > 0.6 && scores[0]?.score >= 0.5) { wasQuiet = false; setPart({ strum: { looks: [r], fade: 1, id: ++ids, at: t - 0.4 } }); }
      };
      loop();
      return true;
    } catch (e) {
      if (my !== run.current) return false;
      setError(
        e instanceof Error && e.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow it in your browser settings and try again.'
          : 'Could not open the microphone. ' + (e instanceof Error ? e.message : ''),
      );
      setListening(false);
      return false;
    } finally {
      if (my === run.current) opening.current = null;
    }
  }, [mode, wantsOnsets]);
  /** Resolves to true once the mic is on; false if it couldn't be opened, or was stopped (or the page left) meanwhile. */
  const start = useCallback((): Promise<boolean> => {
    if (micRef.current) return Promise.resolve(true);
    return (opening.current ??= open()); // tapped twice: share the first one
  }, [open]);

  useEffect(() => stop, [stop]);

  /** Listen again to the sound since `at` (audio clock, at most ~0.6 s ago), up to `until`: for the game, which times strums itself. */
  const readStrum = useCallback((at: number, until: number): Strum | null => readRef.current?.(at, until) ?? null, []);

  return { listening, start, stop, error, spectrum, readStrum, ...state };
}

/**
 * How strongly a note is sounding right now: power at its fundamental and first few overtones.
 * Comparing this just before and just after a pick tells us whether *that* note was played,
 * even while other strings keep ringing.
 */
export function notePower(spec: { db: Float32Array; sampleRate: number; fftSize: number } | null, midi: number): number {
  if (!spec) return 0;
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const binHz = spec.sampleRate / spec.fftSize;
  let sum = 0;
  for (let k = 1; k <= 4; k++) {
    const f = f0 * k;
    const lo = Math.max(1, Math.floor((f * 0.985) / binHz)), hi = Math.min(spec.db.length - 1, Math.ceil((f * 1.015) / binHz));
    let best = -Infinity;
    for (let b = lo; b <= hi; b++) if (spec.db[b] > best) best = spec.db[b];
    sum += Math.pow(10, best / 10) / k;
  }
  return sum;
}

/** Becomes true once `cond` has held continuously for `ms` milliseconds. */
export function useHeld(cond: boolean, ms: number): boolean {
  const since = useRef<number | null>(null);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!cond) { since.current = null; setHeld(false); return; }
    if (since.current === null) since.current = performance.now();
    const remaining = ms - (performance.now() - since.current);
    if (remaining <= 0) { setHeld(true); return; }
    const id = window.setTimeout(() => setHeld(true), remaining);
    return () => window.clearTimeout(id);
  }, [cond, ms]);
  return cond && held; // (held is one render behind: never say yes once cond is over)
}
