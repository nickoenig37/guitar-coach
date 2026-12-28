import { useCallback, useEffect, useRef, useState } from 'react';
import { useWakeLock } from '../useWakeLock';
import { getCapo, getCtx, openMic, type MicHandle } from './engine';
import { computeChroma, detectPitch, isChordLike, scoreChords, soundingNotes, type ChordScore } from './detect';

export interface ListenState {
  level: number; // 0..1 loudness
  chroma: number[];
  scores: ChordScore[]; // best first; empty when quiet, or when it's not a chord (one sung note, a noise)
  notes: number[]; // the separate notes sounding (MIDI, shape names: the capo is taken off)
  pitch: number | null;
}

const EMPTY: ListenState = { level: 0, chroma: new Array(12).fill(0), scores: [], notes: [], pitch: null };

/**
 * Opens the microphone and analyses what it hears ~30 times a second.
 * mode 'chord' runs chord recognition, 'pitch' runs the tuner.
 */
export function useListener(mode: 'chord' | 'pitch', candidates?: string[], onOnset?: (time: number) => void) {
  const [listening, setListening] = useState(false);
  useWakeLock(listening); // keep the screen on while the mic is listening
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<ListenState>(EMPTY);
  const micRef = useRef<MicHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const smooth = useRef<number[]>(new Array(12).fill(0));
  // Latest spectrum (dB per FFT bin), for checking whether a particular note just got louder
  const spectrum = useRef<{ db: Float32Array; sampleRate: number; fftSize: number } | null>(null);
  const candRef = useRef(candidates);
  candRef.current = candidates;
  const onsetRef = useRef(onOnset);
  onsetRef.current = onOnset;
  const wantsOnsets = !!onOnset;
  const run = useRef(0); // goes up on every stop: a mic that finishes opening after that is closed again
  const opening = useRef<Promise<boolean> | null>(null);

  const stop = useCallback(() => {
    run.current++;
    opening.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    setListening(false);
    setState(EMPTY);
  }, []);

  const open = useCallback(async (): Promise<boolean> => {
    const my = run.current;
    setError(null);
    try {
      const mic = await openMic(8192, wantsOnsets ? (t) => onsetRef.current?.(t) : undefined);
      if (my !== run.current) { mic.stop(); return false; }
      micRef.current = mic;
      setListening(true);
      const an = mic.analyser;
      const sr = getCtx().sampleRate;
      const time = new Float32Array(an.fftSize);
      const freq = new Float32Array(an.frequencyBinCount);
      let frame = 0;
      const loop = () => {
        rafRef.current = requestAnimationFrame(loop);
        if (frame++ % 2) return; // ~30 fps is plenty
        an.getFloatTimeDomainData(time);
        let rms = 0;
        for (let i = time.length - 2048; i < time.length; i++) rms += time[i] * time[i];
        rms = Math.sqrt(rms / 2048);
        const level = Math.min(1, rms * 12);
        if (mode === 'pitch') {
          if (wantsOnsets) { an.getFloatFrequencyData(freq); spectrum.current = { db: freq, sampleRate: sr, fftSize: an.fftSize }; }
          setState({ level, chroma: EMPTY.chroma, scores: [], notes: [], pitch: detectPitch(time, sr) });
          return;
        }
        if (rms < 0.006) {
          smooth.current = smooth.current.map(x => x * 0.8);
          setState({ level, chroma: smooth.current, scores: [], notes: [], pitch: null });
          return;
        }
        an.getFloatFrequencyData(freq);
        const raw = computeChroma(freq, sr, an.fftSize);
        // With a capo, a G shape sounds like A: shift what we hear back down so it matches the shape names
        const k = getCapo();
        const c = k ? raw.map((_, i) => raw[(i + k + 12) % 12]) : raw;
        smooth.current = smooth.current.map((x, i) => x * 0.55 + c[i] * 0.45);
        // Several separate notes, or it isn't a chord (a voice, a hum, one string, a noise)
        const notes = soundingNotes(freq, sr, an.fftSize).map(m => m - k);
        const chordLike = isChordLike(notes);
        setState({ level, chroma: smooth.current, scores: chordLike ? scoreChords(smooth.current, candRef.current) : [], notes, pitch: null });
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

  return { listening, start, stop, error, spectrum, ...state };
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
  return held;
}
