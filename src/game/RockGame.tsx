import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '../recording/track';
import { SpeedControl, savedSpeed, saveSpeed, stepSpeed } from '../components/SpeedControl';
import { nav, useImmersive } from '../nav';
import { Icon } from '../components/Icon';
import { Results, type GameActions, type RunResult } from './Results';
import { useWakeLock } from '../useWakeLock';
import { getChord, shapeFor } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { BeatClock, cheer, drumStep, getCapo, getCtx, getLatency, playNote, playSlot, setLatency, tick } from '../audio/engine';
import { bandFinale, bandStep, countInStick, loadBand, loadDrums, probeHit, setBandVolume, type BandCtx } from '../audio/band';
import { notePower, useListener } from '../audio/useListener';
import { dayKey, updateProgress } from '../progress';
import { LOOKS, rankChords, strumMatches } from '../audio/chordCheck';
import { LevelMeter } from '../components/Listening';
import { STRING_LABEL } from '../music/riffs';
import { hearsBand, PROBE_LEAD, PROBE_TIMES } from './bleed';
import { practiceChart, type Chart, type ChartNote } from './chart';

export interface GameResult { accuracy: number; passed: boolean }

interface GNote extends ChartNote {
  abs: number;
  state: 'pending' | 'hit' | 'miss';
  offset?: number;
  ok?: boolean;
  at?: number; // when this strum started, on the audio clock
  looks?: number; // how many times its sound has been checked
  votes?: { yes: number; no: number; heard: Record<string, number> };
  pre?: [number, number, number]; // how loud this note (and the notes a half step either side) were just before the pick
  jump?: number;
  heard?: string;
  final?: boolean;
}

const LEAD = 2.0; // seconds a gem takes to travel down the highway
const HIT_WINDOW = 0.2;
const PERFECT = 0.06, GOOD = 0.12;
const INK = '#160b33';
const MAX_MULT = 4;

// ---- perspective: d = 1 at the far end of the highway, d = 0 at the strike line ----
const K = 2.6;
const persp = (d: number) => (1 / (1 + K * d) - 1 / (1 + K)) / (1 - 1 / (1 + K));

function lighten(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number) => Math.round(c + (255 - c) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function darken(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const fmtTime = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

interface Props extends GameActions { chart: Chart; track?: Track; speed?: number; passMark?: number; onFinish?: (r: GameResult) => void; historyId?: string }
export type { GameActions } from './Results';

/** Which chords (or notes) went wrong most often, and what they sounded like. */
function findMixups(notes: GNote[]): RunResult['mixups'] {
  const by = new Map<string, { times: number; of: number; heard: Record<string, number> }>();
  for (const n of notes) {
    const want = n.check.kind === 'pitch' ? noteName(n.check.midi) : n.chord;
    if (!want || n.state !== 'hit') continue;
    const m = by.get(want) ?? { times: 0, of: 0, heard: {} };
    m.of++;
    if (!n.ok) { m.times++; if (n.heard) m.heard[n.heard] = (m.heard[n.heard] ?? 0) + 1; }
    by.set(want, m);
  }
  return [...by].filter(([, m]) => m.times > 0).sort((a, b) => b[1].times - a[1].times)
    .map(([want, m]) => ({ want, times: m.times, of: m.of, heard: Object.entries(m.heard).sort((a, b) => b[1] - a[1])[0]?.[0] }));
}

/** The section the player did worst in (if it's noticeably worse than perfect), for a "practise this" button. */
function weakestSection(sections: Chart['sections'], notes: { beat: number; state: string; ok?: boolean }[]) {
  if (sections.length < 2) return null;
  let worst: null | { idx: number; acc: number } = null;
  sections.forEach((sec, i) => {
    const end = sections[i + 1]?.beat ?? Infinity;
    const ns = notes.filter(n => n.beat >= sec.beat && n.beat < end);
    if (ns.length < 3) return;
    const acc = Math.round(100 * ns.filter(n => n.state === 'hit' && n.ok).length / ns.length);
    if (!worst || acc < worst.acc) worst = { idx: i, acc };
  });
  return worst && (worst as { acc: number }).acc < 90 ? worst : null;
}

// (a recording's tempo isn't a round number, and at 100% it should play untouched)
const tempoAt = (c: Chart, speed: number) => c.music ? c.bpm * speed : Math.round(c.bpm * speed);

/** The chart comes at the record's tempo; `speed` is how fast this step asks for (the player can change it). */
export function RockGame({ chart: fullChart, track, speed: stepAt = 1, passMark = 70, onFinish, historyId, ...actions }: Props) {
  const [part, setPart] = useState<number | null>(null);
  const [loops, setLoops] = useState(3);
  // How fast: remembered for this step of this song. Practising one part has its own speed, which steps up
  // each time you nail it.
  const speedKey = `${historyId ?? fullChart.title}:${stepAt}`;
  const [songSpeed, setSongSpeed] = useState(() => savedSpeed(speedKey, stepAt));
  const [partSpeed, setPartSpeed] = useState(stepAt);
  const [autoUp, setAutoUp] = useState(true);
  const hasMusic = !!track || !!fullChart.band;
  const practicing = part !== null;
  const speed = practicing ? partSpeed : songSpeed;
  const bpmAt = (v: number) => tempoAt(fullChart, v);
  const played = useMemo(() => part === null ? fullChart : practiceChart(fullChart, part, loops), [fullChart, part, loops]);
  const chart = useMemo(() => ({ ...played, bpm: tempoAt(played, speed) }), [played, speed]);
  const speedRef = useRef({ speed, autoUp });
  speedRef.current = { speed, autoUp };
  const slowestRef = useRef(speed); // the slowest this run has been: that's the speed that counts
  const [speedUp, setSpeedUp] = useState<null | { from: number; to: number }>(null);
  const beat = 60 / chart.bpm;
  const beatRef = useRef(beat); // (the tempo can change while the song plays)
  beatRef.current = beat;
  const pluck = chart.mode === 'pluck';
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  useWakeLock(phase === 'playing');
  const [starting, setStarting] = useState(false); // opening the mic / loading the band
  const runRef = useRef(0); // goes up on every start, stop and exit: a start that was overtaken gives up
  const [paused, setPaused] = useState(false); // the app went to the background mid-song
  useImmersive(phase === 'playing');
  const [useMic, setUseMic] = useState(true);
  // Tap mode: no guitar handy? Tap the screen (or press Space) on each note: timing only
  const [tap, setTap] = useState(false);
  const tapRef = useRef(false);
  const [demo, setDemo] = useState(false);
  // The backing band (drums, bass, piano, strings, steel). With the mic on it needs headphones: a band the
  // mic can hear sounds like you playing. If it hears the count-in clicks, the band switches itself off.
  const [bandOn, setBandOnState] = useState(() => localStorage.getItem('gc.band') !== 'off');
  const setBandOn = (v: boolean) => { setBandOnState(v); localStorage.setItem('gc.band', v ? 'on' : 'off'); };
  const [bandVol, setBandVolState] = useState(() => { const v = parseFloat(localStorage.getItem('gc.bandVol') ?? ''); return Number.isFinite(v) ? v : 0.8; });
  const setBandVol = (v: number) => { setBandVolState(v); setBandVolume(v); track?.setVolume(v); localStorage.setItem('gc.bandVol', String(v)); };
  const [bandState, setBandState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [bleed, setBleed] = useState(false); // the mic heard the band: we turned it off for this run
  const bandMutedRef = useRef(false);
  const bandPlayingRef = useRef(false); // the band is playing while the mic is scoring
  const countInOnsets = useRef<number[]>([]);
  const bleedCheck = useRef<null | { probes: number[]; sticks: number[] }>(null);
  // fetch the band's samples while the player reads the screen, so "Rock out!" starts straight away
  useEffect(() => { if (bandOn && fullChart.band) void loadBand(fullChart.band.style); }, [bandOn, fullChart.band]);
  const [prevRuns, setPrevRuns] = useState<{ d: string; a: number }[] | null>(null); // runs before this one
  const [hud, setHud] = useState({ pos: 0, cur: 0 as number, countIn: 0 });
  const [result, setResult] = useState<RunResult | null>(null);
  const sectionsRef = useRef(chart.sections);
  sectionsRef.current = chart.sections;

  const notesRef = useRef<GNote[]>([]);
  const t0Ref = useRef(0);
  const clockRef = useRef<BeatClock | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const S = useRef({ score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 });
  const fx = useRef<{
    feedback: { text: string; color: string; at: number } | null;
    popup: { text: string; at: number } | null;
    sparks: { x: number; y: number; vx: number; vy: number; color: string; at: number }[];
    flash: { lane: number; at: number }[];
  }>({ feedback: null, popup: null, sparks: [], flash: [] });
  const strumTimes = useRef<number[]>([]); // the last few strums heard, on the audio clock
  const pitchRef = useRef<number | null>(null);
  const latencyRef = useRef(getLatency());
  const micOnRef = useRef(useMic);
  const previewRef = useRef(false);
  const listenerRef = useRef<ReturnType<typeof useListener> | null>(null);
  const practicingRef = useRef(practicing);
  practicingRef.current = practicing;
  const geomRef = useRef<{ laneX: (i: number, d: number) => number; yS: number } | null>(null);

  const bandOff = () => {
    bandMutedRef.current = true;
    setBandVolume(0); track?.setVolume(0); // (also what's still ringing; the next start turns it up again)
    setBleed(true);
    fx.current.popup = { text: 'BAND OFF', at: performance.now() };
  };
  // Did the mic hear the drummer's test hits? Then it would hear the whole band as "you". Decided right
  // before the song's first beat is scheduled, so the band never plays a note the mic could mistake for you.
  const checkBleed = () => {
    const bc = bleedCheck.current;
    if (!bc) return;
    bleedCheck.current = null;
    if (hearsBand(bc.probes, bc.sticks, countInOnsets.current)) bandOff();
  };
  // Headphones unplugged (or a speaker connected) mid-song: the mic may hear the band from now on
  useEffect(() => {
    if (phase !== 'playing' || !navigator.mediaDevices?.addEventListener) return;
    const onDevices = () => { if (bandPlayingRef.current && !bandMutedRef.current) bandOff(); };
    navigator.mediaDevices.addEventListener('devicechange', onDevices);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onDevices);
  }, [phase]);

  const onOnset = useCallback((t: number) => {
    if (!t0Ref.current) return;
    strumTimes.current = [...strumTimes.current.slice(-7), t];
    if (bleedCheck.current) countInOnsets.current.push(t);
    if (import.meta.env.DEV) ((window as unknown as { __onsets?: number[] }).__onsets ??= []).push(t);
    const adj = t - latencyRef.current;
    let best: GNote | null = null;
    for (const n of notesRef.current) {
      if (n.state !== 'pending') continue;
      if (n.abs - adj > HIT_WINDOW) break;
      const d = Math.abs(n.abs - adj);
      if (d < HIT_WINDOW && (!best || d < Math.abs(best.abs - adj))) best = n;
    }
    if (!best) return;
    if (best.check.kind === 'pitch') {
      const sp = listenerRef.current?.spectrum.current ?? null, m = best.check.midi;
      // (floored at about -70 dB, so "it was silent before" can't turn a tiny spill into a huge jump)
      best.pre = [notePower(sp, m), notePower(sp, m - 1), notePower(sp, m + 1)].map(x => Math.max(x, 1e-7)) as [number, number, number];
    }
    best.state = 'hit';
    best.at = t;
    best.offset = adj - best.abs;
    const a = Math.abs(best.offset);
    fx.current.feedback = {
      text: a <= PERFECT ? 'PERFECT!' : (a <= GOOD ? 'GOOD' : 'OK') + (best.offset < 0 ? ' · early' : ' · late'),
      color: a <= PERFECT ? '#5cff8a' : a <= GOOD ? '#ffd23f' : '#ff9f1c', at: performance.now(),
    };
    fx.current.flash.push({ lane: best.lane, at: performance.now() });
  }, []);

  const listener = useListener(pluck ? 'pitch' : 'chord', undefined, onOnset);
  listenerRef.current = listener;
  // Tap mode input: a tap counts as a strum at the moment you heard the beat
  useEffect(() => {
    if (phase !== 'playing' || !tapRef.current) return;
    const hit = () => { const ac = getCtx(); onOnset(ac.currentTime - (ac.outputLatency || 0) + latencyRef.current); };
    const onKey = (e: KeyboardEvent) => { if ((e.code === 'Space' || e.key === 'j' || e.key === 'f') && !e.repeat) { e.preventDefault(); hit(); } };
    const el = gameRef.current;
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('button, input, label, select')) hit(); };
    window.addEventListener('keydown', onKey);
    el?.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); el?.removeEventListener('pointerdown', onDown); };
  }, [phase, onOnset]);
  pitchRef.current = listener.pitch;

  const stopAll = useCallback(() => {
    runRef.current++;
    clockRef.current?.stop();
    clockRef.current = null;
    track?.stop();
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    t0Ref.current = 0;
  }, [track]);
  useEffect(() => stopAll, [stopAll]);
  // Leaving the app mid-song (another tab, a call, the lock screen) would count everything you miss as mistakes:
  // stop the run instead, without scoring it. The mic is closed too: iPhones cut it off in the background.
  useEffect(() => {
    if (phase !== 'playing') return;
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      stopAll();
      listenerRef.current?.stop();
      setPhase('ready');
      setPaused(true);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [phase, stopAll]);

  const finish = useCallback(() => {
    stopAll();
    const notes = notesRef.current;
    const judged = micOnRef.current;
    const hits = notes.filter(n => n.state === 'hit');
    const good = hits.filter(n => n.ok);
    const offs = hits.map(n => n.offset ?? 0);
    const acc = judged ? Math.round((good.length / Math.max(1, notes.length)) * 100) : 0;
    const r = {
      total: notes.length, accuracy: acc,
      perfect: hits.filter(n => Math.abs(n.offset!) <= PERFECT).length,
      good: hits.filter(n => Math.abs(n.offset!) > PERFECT && Math.abs(n.offset!) <= GOOD).length,
      ok: hits.filter(n => Math.abs(n.offset!) > GOOD).length,
      miss: notes.filter(n => n.state !== 'hit').length,
      wrong: hits.filter(n => !n.ok).length,
      avgOffset: offs.length ? offs.reduce((a, b) => a + b, 0) / offs.length : 0,
      passed: judged && acc >= passMark, score: Math.round(S.current.score), stars: starsFor(acc), best: S.current.best,
      shift: judged && !pluck && !tapRef.current ? chordShift(hits.filter(n => !n.ok)) : 0,
      weak: judged && !practicingRef.current ? weakestSection(sectionsRef.current, notes) : null,
      mixups: judged && !tapRef.current ? findMixups(notes) : [],
    };
    setResult(r);
    setPhase('done');
    // Below the speed this step asks for? Then a good run means: a little faster next time
    const sp = speedRef.current, at = slowestRef.current, tooSlow = at < stepAt - 0.001;
    if (judged && tooSlow && !tapRef.current && (practicingRef.current ? sp.autoUp && acc >= 90 : r.passed)) {
      const to = Math.min(stepAt, stepSpeed(at, 0.1));
      setSpeedUp({ from: at, to });
      if (practicingRef.current) setPartSpeed(to); else { setSongSpeed(to); saveSpeed(speedKey, to); }
    } else setSpeedUp(null);
    if (r.passed && r.stars >= 3) cheer(0.35);
    if (judged) updateProgress(p => {
      if (tapRef.current) return p; // tapping isn't guitar playing: it only counts as a practice day
      const next = { ...p, bestStreak: Math.max(p.bestStreak ?? 0, r.best) };
      if (practicingRef.current) return next;
      if (r.stars === 5) next.fiveStars = (p.fiveStars ?? 0) + 1;
      if (!historyId || tooSlow) return next;
      const runs = p.history?.[historyId] ?? [];
      setPrevRuns(runs);
      return { ...next, history: { ...p.history, [historyId]: [...runs, { d: dayKey(), a: r.accuracy }].slice(-30) } };
    });
    // Practising one part doesn't count towards passing the step
    if (judged && !practicingRef.current && !tapRef.current && !tooSlow) onFinish?.({ accuracy: r.accuracy, passed: r.passed });
  }, [stopAll, passMark, onFinish, pluck, historyId, stepAt, speedKey]);

  // ---------------- the main loop: judge + draw ----------------
  const draw = useCallback(function frame() {
    const cv = canvasRef.current;
    if (!cv) { rafRef.current = requestAnimationFrame(frame); return; }
    const ac = getCtx(), beat = beatRef.current;
    const now = ac.currentTime - (ac.outputLatency || 0);
    const adjNow = ac.currentTime - latencyRef.current;
    const notes = notesRef.current;
    const t0 = t0Ref.current;
    const s = S.current;
    const P = performance.now();

    // ---- judging ----
    if (micOnRef.current && !previewRef.current) {
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (n.final) continue;
        if (n.abs - adjNow > 0.3) break;
        if (n.state === 'hit' && n.check.kind === 'chord' && !tapRef.current && getChord(n.check.chord)) {
          // Chords: listen to this strum up to the next one. A quick look first; if that isn't a clear yes, a longer one.
          const at = n.at ?? 0, cut = strumTimes.current.find(o => o > at + 0.17) ?? Infinity;
          const done = n.looks ?? 0, due = Math.min(at + (LOOKS[done]?.[1] ?? Infinity), cut);
          if (!n.ok && LOOKS[done] && ac.currentTime >= due + 0.01) {
            const heard = listenerRef.current?.readStrum(at, cut);
            n.looks = cut <= due ? LOOKS.length : done + 1;
            n.ok = !!heard && strumMatches(heard, n.check.chord);
            const last = heard?.looks[heard.looks.length - 1], top = last && rankChords(last)[0];
            n.heard = !n.ok && top && top.score >= 0.5 ? top.name : undefined;
          }
        } else if (n.state === 'hit' && n.check.kind === 'pitch') {
          const onset = n.abs + (n.offset ?? 0);
          const next = notes[i + 1];
          // single notes can be fast, so start soon after the pick
          const from = onset + 0.06, end = Math.min(onset + 0.32, next ? next.abs + 0.03 : Infinity);
          if (adjNow >= from && adjNow <= end) {
            const v = (n.votes ??= { yes: 0, no: 0, heard: {} });
            {
              const hz = pitchRef.current;
              // The target's own frequencies jumped up after the pick: it was played, even if a
              // louder ringing string hides it from the pitch detector.
              // (Compared with the notes a half step either side, so the pick's scratchy attack, which
              // raises everything a bit, doesn't count.)
              const sp = listenerRef.current?.spectrum.current ?? null, m0 = n.check.midi;
              let jumped = false;
              if (n.pre) {
                const now = notePower(sp, m0), lo = notePower(sp, m0 - 1), hi = notePower(sp, m0 + 1);
                const jT = now / n.pre[0];
                const jN = Math.max(lo / n.pre[1], hi / n.pre[2]);
                // ...and a note that's really sounding is louder at its own pitch than a half step either side
                jumped = now > 1e-7 && now > Math.max(lo, hi) && jT > 2 && jT > 2.5 * jN && !(import.meta.env.DEV && (window as unknown as { __noJump?: boolean }).__noJump);
                if (import.meta.env.DEV) n.jump = Math.max(n.jump ?? 0, Math.round(jT * 10) / 10 + Math.round(jN * 10) / 10000);
              }
              if (hz) {
                const m = 69 + 12 * Math.log2(hz / 440);
                const d = m - n.check.midi;
                const d12 = ((d % 12) + 18) % 12 - 6;
                if (Math.abs(d12) < 0.5 || jumped) v.yes++;
                else { v.no++; const name = noteName(m); v.heard[name] = (v.heard[name] ?? 0) + 1; }
              } else if (jumped) v.yes++;
            }
          }
        }
        const lateBy = adjNow - n.abs;
        if (n.state === 'pending' && lateBy > HIT_WINDOW + 0.02) {
          n.state = 'miss'; n.final = true;
          if (s.streak >= 10) fx.current.popup = { text: 'STREAK LOST!', at: P };
          s.streak = 0; s.rock = Math.max(0, s.rock - 0.06); s.judged++;
          fx.current.feedback = { text: 'MISS', color: '#ff4f5e', at: P };
        } else if (n.state === 'hit' && adjNow > n.abs + (n.offset ?? 0) + (n.check.kind === 'chord' ? 0.45 : 0.36)) {
          n.final = true;
          s.judged++;
          if (n.check.kind === 'timing' || tapRef.current || (n.check.kind === 'chord' && !getChord(n.check.chord))) n.ok = true;
          else if (n.check.kind === 'chord') n.ok = !!n.ok; // (decided above, from the sound of the strum)
          else {
            const v = n.votes ?? { yes: 0, no: 0, heard: {} };
            n.ok = v.yes > 0 && v.yes * 2 >= v.no;
            n.heard = Object.entries(v.heard).sort((a, b) => b[1] - a[1])[0]?.[0];
          }
          const a = Math.abs(n.offset ?? 0);
          const pts = a <= PERFECT ? 50 : a <= GOOD ? 40 : 25;
          if (n.ok) {
            s.streak++; s.best = Math.max(s.best, s.streak);
            s.score += pts * mult(s.streak); s.base += pts; s.rock = Math.min(1, s.rock + 0.025);
            if ([10, 25, 50, 75, 100, 150, 200].includes(s.streak)) fx.current.popup = { text: `${s.streak} NOTE STREAK!`, at: P };
            // sparks!
            const geo = geomRef.current;
            if (geo) {
              const x = geo.laneX(n.lane, 0), y = geo.yS;
              const color = chart.lanes[n.lane]?.color ?? '#ffd23f';
              for (let k = 0; k < 14; k++) {
                const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
                const sp = 2 + Math.random() * 5;
                fx.current.sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, color, at: P });
              }
            }
          } else {
            if (s.streak >= 10) fx.current.popup = { text: 'STREAK LOST!', at: P };
            s.streak = 0; s.rock = Math.max(0, s.rock - 0.04); s.base += pts * 0.2;
            const want = n.check.kind === 'chord' ? n.check.chord : n.check.kind === 'pitch' ? `fret ${n.fret} on the ${STRING_LABEL[n.string ?? 1]} string` : '';
            fx.current.feedback = {
              text: n.heard ? `WRONG ${pluck ? 'NOTE' : 'CHORD'}: heard ${n.heard}` : `NOT CLEAR: play ${want}`,
              color: '#ff9f1c', at: P,
            };
          }
        }
      }
    }

    // ---- drawing ----
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = chart.lanes.length;
    const yTop = 30, yS = H - 78;
    const wBot = Math.min(W - 96, Math.max(n * (pluck ? 72 : 110), W * 0.5));
    const wTop = wBot * 0.3;
    const cx = W / 2 + 10;
    const yAt = (d: number) => yTop + (yS - yTop) * persp(d);
    const wAt = (d: number) => wTop + (wBot - wTop) * persp(d);
    const laneX = (i: number, d: number) => cx + (i + 0.5 - n / 2) * (wAt(d) / n);
    geomRef.current = { laneX, yS };

    // stage background with spotlights
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b0f45'); bg.addColorStop(1, '#3a1670');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const beatPulse = t0 ? Math.max(0, 1 - (((now - t0) / beat) % 1 + 1) % 1 * 3) : 0;
    for (const [x, col] of [[W * 0.1, '255,79,154'], [W * 0.9, '62,230,255']] as const) {
      const rg = g.createRadialGradient(x, 0, 10, x, 0, H * 0.9);
      rg.addColorStop(0, `rgba(${col},${0.22 + beatPulse * 0.12})`); rg.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }

    // the highway
    const dBottom = -0.16;
    const trap = () => {
      g.beginPath();
      g.moveTo(cx - wAt(1) / 2, yAt(1)); g.lineTo(cx + wAt(1) / 2, yAt(1));
      g.lineTo(cx + wAt(dBottom) / 2, yAt(dBottom)); g.lineTo(cx - wAt(dBottom) / 2, yAt(dBottom)); g.closePath();
    };
    trap();
    const road = g.createLinearGradient(0, yTop, 0, yS);
    road.addColorStop(0, '#120a2a'); road.addColorStop(1, '#2b1a4f');
    g.fillStyle = road; g.fill();
    g.save(); trap(); g.clip();
    for (let i = 0; i < n; i++) {
      // lane tint
      g.beginPath();
      g.moveTo(cx + (i - n / 2) * wAt(1) / n, yAt(1)); g.lineTo(cx + (i + 1 - n / 2) * wAt(1) / n, yAt(1));
      g.lineTo(cx + (i + 1 - n / 2) * wAt(dBottom) / n, yAt(dBottom)); g.lineTo(cx + (i - n / 2) * wAt(dBottom) / n, yAt(dBottom)); g.closePath();
      g.fillStyle = hexA(chart.lanes[i].color, 0.07 + (i % 2) * 0.03); g.fill();
    }
    // beat & bar lines, section banners, chord-change labels
    const nowBeat = t0 ? (now - t0) / beat : -chart.beatsPerBar;
    for (let b = Math.ceil(nowBeat + dBottom * LEAD / beat); b <= nowBeat + LEAD / beat; b++) {
      if (b < 0 || b > chart.totalBeats) continue;
      const d = (b - nowBeat) * beat / LEAD;
      const y = yAt(d), w = wAt(d);
      const isBar = b % chart.beatsPerBar === 0;
      g.strokeStyle = isBar ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.13)';
      g.lineWidth = (isBar ? 3 : 1.2) * persp(d) + 0.5;
      g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx + w / 2, y); g.stroke();
    }
    g.restore();
    // highway rails (glow brighter with a bigger multiplier)
    const m = mult(s.streak);
    const railCol = m >= 4 ? '#3ee6ff' : m >= 3 ? '#5cff8a' : m >= 2 ? '#ffd23f' : '#ff4f9a';
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(cx + side * wAt(1) / 2, yAt(1)); g.lineTo(cx + side * wAt(dBottom) / 2, yAt(dBottom));
      g.strokeStyle = INK; g.lineWidth = 9; g.stroke();
      g.strokeStyle = railCol; g.lineWidth = 4; g.stroke();
    }
    // section banners & chord labels (outside the clip so they can stick out)
    for (const sec of chart.sections) {
      const d = (sec.beat - nowBeat) * beat / LEAD;
      if (d < -0.05 || d > 1 || sec.beat === 0) continue;
      const y = yAt(d), sc = 0.45 + persp(d) * 0.55;
      bubbleText(g, sec.name.toUpperCase(), cx, y - 4 * sc, 15 * sc, '#ff4f9a');
    }
    {
      let prev = '';
      for (const note of notes) {
        if (note.chord && note.chord !== prev) {
          const d = (note.abs - now) / LEAD;
          if (d >= -0.05 && d <= 1) {
            const sc = 0.45 + persp(d) * 0.65;
            g.font = `700 ${Math.round(22 * sc)}px "Fredoka Variable", system-ui`;
            g.textAlign = 'right';
            g.lineWidth = 5 * sc; g.strokeStyle = INK; g.lineJoin = 'round';
            g.strokeText(note.chord!, cx - wAt(d) / 2 - 8, yAt(d) + 7 * sc);
            g.fillStyle = '#ffd23f'; g.fillText(note.chord!, cx - wAt(d) / 2 - 8, yAt(d) + 7 * sc);
          }
          prev = note.chord!;
        }
      }
    }

    // strikers
    const laneW0 = wAt(0) / n;
    const rS = Math.min(W > 600 ? 44 : 30, laneW0 * 0.36);
    fx.current.flash = fx.current.flash.filter(f => P - f.at < 220);
    chart.lanes.forEach((lane, i) => {
      const x = laneX(i, 0);
      const lit = fx.current.flash.some(f => f.lane === i);
      g.beginPath(); g.ellipse(x, yS + 4, rS + 3, (rS + 3) * 0.62, 0, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
      g.beginPath(); g.ellipse(x, yS, rS, rS * 0.6, 0, 0, Math.PI * 2);
      g.fillStyle = lit ? lighten(lane.color, 0.5) : darken(lane.color, 0.55); g.fill();
      g.lineWidth = 4; g.strokeStyle = lane.color; g.stroke();
      g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      g.font = `700 ${pluck ? 15 : 11}px "Fredoka Variable", system-ui`;
      g.textAlign = 'center'; g.fillStyle = lane.color;
      g.fillText(lane.label, x, yS + rS + 24);
    });

    // gems, far to near
    for (let i = notes.length - 1; i >= 0; i--) {
      const note = notes[i];
      const d = (note.abs - now) / LEAD;
      if (d > 1.05 || d < dBottom) continue;
      if (note.state === 'hit') continue; // smashed!
      const col = note.state === 'miss' ? '#6b6390' : chart.lanes[note.lane].color;
      const x = laneX(note.lane, d), y = yAt(d);
      const r = rS * (wAt(d) / wAt(0)); // same size as the target circle when it arrives
      // sustain tail for long notes
      if (pluck && note.beats >= 1) {
        const d2 = Math.min(1.05, (note.abs + note.beats * beat * 0.9 - now) / LEAD);
        g.strokeStyle = INK; g.lineWidth = r * 0.55;
        g.beginPath(); g.moveTo(x, y); g.lineTo(laneX(note.lane, d2), yAt(d2)); g.stroke();
        g.strokeStyle = hexA(chart.lanes[note.lane].color, 0.85); g.lineWidth = r * 0.3; g.stroke();
      }
      drawGem(g, x, y, r, col, note.label);
    }

    // sparks
    fx.current.sparks = fx.current.sparks.filter(p => P - p.at < 450);
    for (const p of fx.current.sparks) {
      const age = (P - p.at) / 16.7;
      const px = p.x + p.vx * age, py = p.y + p.vy * age + 0.12 * age * age;
      g.globalAlpha = 1 - (P - p.at) / 450;
      g.fillStyle = p.color;
      g.beginPath(); g.arc(px, py, 3.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }

    // crowd (rock) meter on the left
    const mx = 16, mTop = 70, mH = yS - mTop - 10;
    roundRect(g, mx - 3, mTop - 3, 20, mH + 6, 10, INK);
    const grad = g.createLinearGradient(0, mTop, 0, mTop + mH);
    grad.addColorStop(0, '#5cff8a'); grad.addColorStop(0.5, '#ffd23f'); grad.addColorStop(1, '#ff4f5e');
    roundRect(g, mx, mTop, 14, mH, 7, grad);
    const ny = mTop + mH * (1 - s.rock);
    g.beginPath(); g.moveTo(mx + 18, ny); g.lineTo(mx + 30, ny - 8); g.lineTo(mx + 30, ny + 8); g.closePath();
    g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
    g.save(); g.translate(mx + 7, mTop - 12); g.font = '700 10px "Fredoka Variable", system-ui'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('CROWD', 0, 0); g.restore();

    // score, stars & multiplier
    g.textAlign = 'right';
    outlined(g, Math.round(s.score).toLocaleString(), W - 14, 34, 26, '#fff');
    const liveStars = s.judged ? starsFor((s.base / (s.judged * 50)) * 100) : 0;
    g.font = '20px system-ui';
    for (let k = 0; k < 5; k++) outlined(g, '★', W - 14 - (4 - k) * 20, 60, 20, k < liveStars ? '#ffd23f' : '#4b3d78');
    const bx = W - 40, by = 100;
    g.beginPath(); g.arc(bx, by, 26, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(bx, by, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (m >= MAX_MULT ? 1 : (s.streak % 10) / 10));
    g.strokeStyle = railCol; g.lineWidth = 6; g.stroke();
    g.textAlign = 'center';
    outlined(g, `×${m}`, bx, by + 8, 22, railCol);

    // feedback near the strike line
    const fb = fx.current.feedback;
    if (fb && P - fb.at < 650) {
      g.globalAlpha = 1 - (P - fb.at) / 650;
      g.textAlign = 'center';
      outlined(g, fb.text, cx, yS - 52 - (P - fb.at) / 30, fb.text.length > 14 ? 17 : 26, fb.color);
      g.globalAlpha = 1;
    }
    const pop = fx.current.popup;
    if (pop && P - pop.at < 1300) {
      const a = (P - pop.at) / 1300;
      const sc = a < 0.15 ? 0.6 + a / 0.15 * 0.5 : 1.1 - Math.min(0.1, (a - 0.15));
      g.globalAlpha = a > 0.8 ? (1 - a) / 0.2 : 1;
      g.textAlign = 'center';
      outlined(g, pop.text, cx, H * 0.38, 30 * sc, pop.text.includes('LOST') ? '#ff4f5e' : '#ffd23f');
      g.globalAlpha = 1;
    }
    // count-in
    const toStart = t0 - now;
    if (toStart > 0) {
      g.textAlign = 'center';
      outlined(g, String(Math.min(chart.beatsPerBar, Math.ceil(toStart / beat))), cx, H * 0.42, 84, '#ffd23f');
    }

    if (previewRef.current) return; // a still picture of the start of the song
    // ---- React HUD (position in the track, current chord / note) ----
    let cur = 0;
    for (let i = 0; i < notes.length; i++) { if (notes[i].abs - 0.08 <= now) cur = i; else break; }
    const pos = Math.max(0, nowBeat);
    setHud(h => (Math.floor(h.pos * 4) === Math.floor(pos * 4) && h.cur === cur && h.countIn === Math.ceil(Math.max(0, toStart) / beat))
      ? h : { pos, cur, countIn: Math.ceil(Math.max(0, toStart) / beat) });

    const last = notes[notes.length - 1];
    // the end: the last note has rung, and the song's last bar (with the band's big final chord) has played
    if (!last || now > Math.max(last.abs + Math.max(1.2, last.beats * beat), t0 + chart.totalBeats * beat + 1)) { finish(); return; }
    rafRef.current = requestAnimationFrame(frame);
  }, [chart, pluck, finish]);
  // Before starting, show the highway with the first notes waiting at the top
  useEffect(() => {
    if (phase !== 'ready') return;
    const preview = () => {
      const now = getCtx().currentTime - (getCtx().outputLatency || 0);
      t0Ref.current = 0;
      notesRef.current = chart.notes.map(n => ({ ...n, abs: now + (n.beat + chart.beatsPerBar) * beat, state: 'pending' as const }));
      S.current = { score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 };
      fx.current = { feedback: null, popup: null, sparks: [], flash: [] };
      previewRef.current = true;
      draw();
      previewRef.current = false;
    };
    let id = requestAnimationFrame(preview);
    // turning the phone or tablet changes the canvas size: draw it again
    const ro = new ResizeObserver(() => { cancelAnimationFrame(id); id = requestAnimationFrame(preview); });
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => { ro.disconnect(); cancelAnimationFrame(id); };
  }, [phase, chart, beat, draw]);

  const start = async () => {
    const ac = getCtx();
    stopAll();
    const my = runRef.current;
    setPaused(false);
    setStarting(true);
    micOnRef.current = useMic || tap;
    tapRef.current = tap;
    latencyRef.current = getLatency();
    if (useMic && !tap) {
      const ok = await listener.start();
      if (my !== runRef.current) return; // left the page, or started again
      if (!ok) { setStarting(false); setPhase('ready'); return; }
    }
    if (!useMic || tap) listener.stop();
    let band = bandOn && hasMusic, sticks = true;
    if (band && track) { setBandVolume(bandVol); sticks = await loadDrums(); if (my !== runRef.current) return; } // (the drummer still counts you in)
    else if (band) {
      setBandState('loading');
      setBandVolume(bandVol);
      band = await loadBand(chart.band!.style);
      if (my !== runRef.current) return;
      setBandState(band ? 'idle' : 'failed');
    }
    bandMutedRef.current = false;
    setBleed(false);
    countInOnsets.current = [];
    const testBleed = band && hasMusic && useMic && !tap;
    bandPlayingRef.current = testBleed;
    const startAt = ac.currentTime + 0.4 + (testBleed ? PROBE_LEAD : 0);
    const t0 = startAt + chart.beatsPerBar * beat;
    notesRef.current = chart.notes.map(n => ({ ...n, abs: t0 + n.beat * beat, state: 'pending' as const }));
    S.current = { score: 0, streak: 0, best: 0, rock: 0.5, base: 0, judged: 0 };
    fx.current = { feedback: null, popup: null, sparks: [], flash: [] };
    setResult(null);
    const playAlong = !useMic || demo || tap;
    let ptr = 0;
    slowestRef.current = speed;
    const bandCtx: BandCtx | null = band && chart.band ? {
      beatsPerBar: chart.beatsPerBar, totalBeats: chart.totalBeats, beatSec: beat, sections: chart.sections, part: chart.band, guitarAlso: playAlong,
    } : null;
    // the drummer's test hits: do they come back through the mic? (only matters when the mic is scoring you)
    const probes = PROBE_TIMES.map(t => startAt - PROBE_LEAD + t);
    if (testBleed) probes.forEach(probeHit);
    bleedCheck.current = testBleed ? { probes, sticks: Array.from({ length: chart.beatsPerBar }, (_, i) => startAt + i * beat) } : null;
    const clock = new BeatClock({
      bpm: chart.bpm, subdivisions: 4,
      onTick: (k, time) => {
        const countIn = chart.beatsPerBar * 4;
        const lastBeat = chart.totalBeats * 4 + countIn;
        if (k >= countIn) checkBleed();
        if (bandCtx) bandCtx.beatSec = beatRef.current;
        const on = !bandMutedRef.current, bandNow = bandCtx && on, trackNow = track && band && on;
        if ((bandNow || trackNow) && sticks && k < countIn) { if (k % 4 === 0) countInStick(time); }
        else if (trackNow && chart.music && k >= countIn && k < lastBeat) {
          const at = (k - countIn) / 4, seg = [...chart.music].reverse().find(m => m.beat <= at) ?? chart.music[0], from = seg.from + at - seg.beat;
          track.play(from, from + 0.25, time, beatRef.current / 4);
        }
        else if (bandNow && k < lastBeat) bandStep(bandCtx, k - countIn, time);
        else if (bandNow && k === lastBeat) bandFinale(bandCtx, time);
        else if (bandOn && !bandCtx && !track && k >= countIn && k < lastBeat) drumStep(k - countIn, chart.beatsPerBar, time, useMic ? 0.25 : 0.4); // samples didn't load: plain drums
        else if (k % 4 === 0 && k < lastBeat) tick(time, ((k - countIn) / 4) % chart.beatsPerBar === 0, useMic ? 0.12 : 0.2);
        if (!playAlong) return;
        const ns = notesRef.current;
        while (ptr < ns.length && ns[ptr].abs < time + beatRef.current / 4 - 0.001) {
          const note = ns[ptr++];
          if (note.abs < time - 0.05) continue;
          if (note.play.kind === 'note') playNote(note.play.midi, note.abs, 0.5);
          else { const ch = getChord(note.play.chord); if (ch) playSlot(ch, note.play.c, note.play.slot, note.abs, 0.22); }
        }
      },
      onVisual: () => {},
    });
    clockRef.current = clock;
    t0Ref.current = t0;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__game = { t0, notes: notesRef.current }; // for automated tests
    clock.start(startAt - ac.currentTime);
    setStarting(false);
    setPhase('playing');
    rafRef.current = requestAnimationFrame(draw);
    window.setTimeout(() => gameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // Slower or faster, also in the middle of the song: everything not yet scheduled moves to the new tempo
  const changeSpeed = (v: number) => {
    if (practicing) setPartSpeed(v); else { setSongSpeed(v); saveSpeed(speedKey, v); }
    const clock = clockRef.current;
    if (phase !== 'playing' || !clock || !t0Ref.current) return;
    slowestRef.current = Math.min(slowestRef.current, v);
    const { tick: k, time } = clock.retime(bpmAt(v));
    const nb = 60 / bpmAt(v), at = k / 4 - chart.beatsPerBar;
    t0Ref.current = time - at * nb;
    beatRef.current = nb;
    for (const n of notesRef.current) if (n.beat >= at - 1e-6) n.abs = t0Ref.current + n.beat * nb;
  };
  const speedNote = !onFinish || Math.abs(speed - stepAt) < 0.001 ? 'speed' : speed < stepAt ? `goal: ${Math.round(stepAt * 100)}%` : 'speed';
  const slower = speed > 0.45 ? () => { changeSpeed(stepSpeed(speed, -0.1)); setPhase('ready'); } : actions.onSlower;

  const curNote = chart.notes[hud.cur];
  const nextNote = chart.notes[hud.cur + 1];
  const songChords = useMemo(() => fullChart.notes.map(n => n.chord ?? ''), [fullChart]);
  const curChord = !pluck ? shapeFor(curNote?.chord ?? '', songChords) : undefined;
  const heldChord = pluck ? getChord((phase === 'playing' ? curNote : chart.notes[0])?.chord ?? '') : undefined;
  const nextChordName = !pluck ? chart.notes.slice(hud.cur).find(x => x.chord !== curNote?.chord)?.chord : undefined;
  const nextChord = nextChordName ? shapeFor(nextChordName, songChords) : undefined;

  const quit = () => { stopAll(); listener.stop(); setPhase('ready'); };
  const hint = pluck ? (
    <>
      <NoteNeck string={(phase === 'playing' ? curNote : chart.notes[0])?.string ?? 1} fret={(phase === 'playing' ? curNote : chart.notes[0])?.fret ?? 0}
        next={phase === 'playing' && nextNote ? { string: nextNote.string!, fret: nextNote.fret! } : undefined} />
      {heldChord && <div className="hint-chord hold"><span className="label">Hold</span><ChordDiagram chord={heldChord} width={70} showStringNames={false} /></div>}
    </>
  ) : (
    <>
      <div className="hint-chord"><span className="label">Now</span>{curChord ? <ChordDiagram chord={curChord} width={86} showStringNames={false} /> : <b>{curNote?.chord}</b>}</div>
      <div className="hint-chord next"><span className="label">Next</span>{nextChord ? <ChordDiagram chord={nextChord} width={66} showStringNames={false} /> : <b>{nextChordName ?? '–'}</b>}</div>
    </>
  );

  return (
    <div className={'game ' + phase} ref={gameRef}>
      {phase === 'playing' && (
        <div className="game-top">
          <TrackBar chart={chart} pos={hud.pos} />
          <button className="icon-btn game-stop" aria-label="Stop" onClick={quit}><Icon name="close" /></button>
        </div>
      )}
      {practicing && phase === 'ready' && <p className="tip">Practising "{partLabel(fullChart, part!)}", {loops} {loops === 1 ? 'time' : 'times'}. <button className="link-btn inline" onClick={() => setPart(null)}>Whole song instead</button></p>}
      {phase !== 'done' && (
        <div className="game-main">
          <div className="game-hint">{hint}</div>
          <div className="highway-box">
            <canvas ref={canvasRef} className={'highway' + (pluck ? ' pluck' : '')} role="img" aria-label={pluck ? 'Notes to pick, coming towards you' : 'Strums to play, coming towards you'} />
            {phase === 'ready' && (
              <div className="game-start">
                <button className="btn btn-primary btn-big" onClick={() => void start()} disabled={starting}><Icon name="play" /> {starting ? 'Getting ready…' : 'Start'}</button>
                <SpeedControl value={speed} onChange={changeSpeed} note={speedNote} />
                {bandOn && hasMusic && useMic && !tap && <p>Headphones on? Then the {track ? 'recording' : 'band'} plays with you.</p>}
              </div>
            )}
          </div>
        </div>
      )}
      {phase === 'playing' && (
        <div className="small muted game-foot">
          {micOnRef.current && !tapRef.current && (
            <div className="game-hearing">
              <LevelMeter level={listener.level} />
              {pluck ? (listener.pitch ? `Hearing ${noteName(69 + 12 * Math.log2(listener.pitch / 440))}` : 'Listening…')
                : (listener.scores[0] ? `Hearing ${listener.scores[0].name}` : 'Listening…')}
            </div>
          )}
          <SpeedControl value={speed} onChange={changeSpeed} note={speedNote} />
        </div>
      )}
      {listener.error && phase !== 'playing' && <p className="error" role="alert">{listener.error}</p>}
      {paused && phase === 'ready' && <p className="tip">Paused, because you left the app. That run doesn't count: start again when you're ready.</p>}
      {bleed && <p className="tip">I could hear the {track ? 'music' : 'band'} through your microphone, so I turned it off to keep your score fair. Put headphones on to play with {track ? 'it' : 'the band'}.</p>}
      {bandState === 'failed' && <p className="tip">The band couldn't load, so you've got plain drums. Are you offline?</p>}

      {phase === 'done' && result && (
        <Results {...actions} onSlower={slower} r={result} pluck={pluck} tap={tapRef.current} judged={micOnRef.current} practising={practicing} passMark={passMark}
          weakName={result.weak ? partLabel(fullChart, result.weak.idx) : undefined} sped={speedUp} goal={stepAt}
          history={prevRuns && !practicing ? <RunHistory prev={prevRuns} now={result.accuracy} /> : null}
          capoHint={result.shift !== 0 ? <CapoHint shift={result.shift} /> : null}
          again={() => void start()} wholeSong={() => { setPart(null); setPhase('ready'); }} checkMic={() => nav('settings')}
          fixChord={name => nav('chord', getChord(name)?.name ?? name)}
          practiseWeak={() => { setPart(result.weak!.idx); setLoops(3); setPartSpeed(Math.min(stepAt, stepSpeed(speed * 0.8, 0))); setAutoUp(true); setPhase('ready'); }} />
      )}

      {phase === 'ready' && (
        <>
          <p className="muted small how">{pluck
            ? 'Each lane is a string, thickest on the left. The number is the fret (0 = open). Pick it when the gem reaches its circle.'
            : <>Strum when a gem reaches the circle: <b>↓</b> down, <b>↑</b> up, <b>●</b> just the bass string. I check your timing and the chord.</>}</p>
          <details className="card game-options">
            <summary>Options</summary>
            {hasMusic && <label className="check"><input type="checkbox" checked={bandOn} onChange={e => setBandOn(e.target.checked)} /> Play with the {track ? 'recording' : 'band'} <span className="muted">(needs headphones)</span></label>}
            {hasMusic && bandOn && <label className="band-vol">{track ? 'Recording' : 'Band'} volume <input type="range" min={0.2} max={1} step={0.05} value={bandVol} onChange={e => setBandVol(+e.target.value)} /></label>}
            <label className="check"><input type="checkbox" checked={!useMic} onChange={e => setUseMic(!e.target.checked)} /> Just show me: the app plays it, no scoring</label>
            <label className="check"><input type="checkbox" checked={tap} onChange={e => setTap(e.target.checked)} /> No guitar here: I'll tap the screen or press Space</label>
            {useMic && !tap && <label className="check"><input type="checkbox" checked={demo} onChange={e => setDemo(e.target.checked)} /> A guitar plays along with me <span className="muted">(needs headphones)</span></label>}
            {fullChart.sections.length > 1 && (
              <>
                <label className="slider">Practise one part
                  <select value={part ?? ''} onChange={e => setPart(e.target.value === '' ? null : +e.target.value)}>
                    <option value="">The whole song</option>
                    {fullChart.sections.map((_, i) => <option key={i} value={i}>{partLabel(fullChart, i)}</option>)}
                  </select>
                </label>
                {practicing && <>
                  <label className="slider">How many times
                    <select value={loops} onChange={e => setLoops(+e.target.value)}>{[1, 2, 3, 5, 10].map(n => <option key={n} value={n}>{n}</option>)}</select>
                  </label>
                  <label className="check"><input type="checkbox" checked={autoUp} onChange={e => setAutoUp(e.target.checked)} /> Speed up when I nail it</label>
                </>}
              </>
            )}
            <button className="link-btn" onClick={() => nav('settings')}>Always early or late? Fix the timing</button>
          </details>
        </>
      )}
    </div>
  );
}

/** Personal best banner + a little bar chart of your recent runs on this song. */
function RunHistory({ prev, now }: { prev: { d: string; a: number }[]; now: number }) {
  const best = prev.reduce((m, r) => Math.max(m, r.a), 0);
  const runs = [...prev.slice(-9).map(r => r.a), now];
  return (
    <div className="run-history">
      {prev.length > 0 && now > best && <div className="pb-banner">New personal best! <small>(was {best}%)</small></div>}
      {prev.length > 0 && now <= best && <div className="muted small">Your best: {best}%</div>}
      {runs.length > 1 && (
        <div className="run-bars" title="Your last runs on this song">
          {runs.map((a, i) => <div key={i} className={'run-bar' + (i === runs.length - 1 ? ' latest' : '')} style={{ height: `${Math.max(6, a)}%` }}><span>{a}</span></div>)}
        </div>
      )}
    </div>
  );
}

const ROOTS: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function rootOf(name: string) { const m = name.match(/^([A-G][#b]?)(m(?!aj))?/); return m ? { root: ROOTS[m[1]], minor: !!m[2] } : null; }

/**
 * When lots of chords come out "wrong" by the same number of frets (you played G, we heard A, every time),
 * the guitar probably has a capo on, or is tuned differently. Returns that shift in semitones (0 = no pattern).
 */
function chordShift(wrong: GNote[]): number {
  const counts: Record<number, number> = {};
  let n = 0;
  for (const w of wrong) {
    const a = w.chord && rootOf(w.chord), b = w.heard && rootOf(w.heard);
    if (!a || !b || a.minor !== b.minor) continue;
    const k = (b.root - a.root + 12) % 12;
    if (k) { counts[k] = (counts[k] ?? 0) + 1; n++; }
  }
  const best = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
  return best && n >= 5 && best[1] >= Math.max(5, wrong.length * 0.6) ? +best[0] : 0;
}

function CapoHint({ shift }: { shift: number }) {
  const fret = (getCapo() + shift) % 12;
  if (shift === 11 || shift === 10) {
    return (
      <p className="tip">Your chords sounded {shift === 11 ? 'a half step' : 'a whole step'} <b>lower</b> than expected every time. Is your guitar tuned down? Tune up with the Tuner
        {shift === 11 && getCapo() === 0 && <>, or if it's on purpose: <button className="chip-btn" onClick={() => window.dispatchEvent(new CustomEvent('gc-set-capo', { detail: -1 }))}>I'm tuned ½ step down</button></>}.</p>
    );
  }
  if (fret < 1 || fret > 9) return null;
  return (
    <p className="tip">
      Your chord shapes looked right but sounded <b>{shift} fret{shift > 1 ? 's' : ''} higher</b> every time. Do you have a capo on fret {fret}?{' '}
      <button className="chip-btn" onClick={() => window.dispatchEvent(new CustomEvent('gc-set-capo', { detail: fret }))}>Yes, set capo {fret}</button>
    </p>
  );
}

/** "Verse", or "Verse 2" when the name repeats. */
function partLabel(c: Chart, i: number) {
  const name = c.sections[i].name;
  const same = c.sections.filter(x => x.name === name).length;
  return same > 1 ? `${name} ${c.sections.slice(0, i + 1).filter(x => x.name === name).length}` : name;
}

function mult(streak: number) { return Math.min(MAX_MULT, 1 + Math.floor(streak / 10)); }
function starsFor(acc: number) { return acc >= 95 ? 5 : acc >= 85 ? 4 : acc >= 70 ? 3 : acc >= 50 ? 2 : acc >= 25 ? 1 : 0; }
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function noteName(m: number) { return NAMES[((Math.round(m) % 12) + 12) % 12]; }
function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  g.font = `700 ${Math.round(size)}px "Fredoka Variable", system-ui`;
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, size / 4.5); g.strokeStyle = INK; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y);
}
function bubbleText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string) {
  g.font = `700 ${Math.round(size)}px "Fredoka Variable", system-ui`;
  const w = g.measureText(text).width + size * 1.2, h = size * 1.5;
  roundRect(g, x - w / 2 + 2, y - h / 2 + 3, w, h, h / 2, INK);
  roundRect(g, x - w / 2, y - h / 2, w, h, h / 2, color);
  g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(text, x, y + size * 0.36);
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
}
function drawGem(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, label: string) {
  const ry = r * 0.62;
  g.beginPath(); g.ellipse(x, y + r * 0.22, r + 2, ry + 2, 0, 0, Math.PI * 2); g.fillStyle = INK; g.fill(); // shadow / outline
  g.beginPath(); g.ellipse(x, y + r * 0.12, r, ry, 0, 0, Math.PI * 2); g.fillStyle = darken(color, 0.35); g.fill(); // side
  g.beginPath(); g.ellipse(x, y - r * 0.05, r * 0.92, ry * 0.86, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill(); // top
  g.lineWidth = Math.max(1.5, r * 0.09); g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.28, r * 0.32, ry * 0.22, -0.2, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.65)'; g.fill(); // shine
  if (r > 7) {
    g.font = `700 ${Math.round(r * 0.95)}px "Fredoka Variable", system-ui`;
    g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = Math.max(2, r * 0.22); g.strokeStyle = INK; g.strokeText(label, x, y + r * 0.28);
    g.fillStyle = '#fff'; g.fillText(label, x, y + r * 0.28);
  }
}

/** Where you are in the song: coloured section blocks with a moving playhead. */
function TrackBar({ chart, pos }: { chart: Chart; pos: number }) {
  const total = Math.max(1, chart.totalBeats);
  const beat = 60 / chart.bpm;
  const COLORS = ['#ff4f9a', '#3ee6ff', '#ffd23f', '#5cff8a', '#c084fc', '#ff9f1c'];
  const names = [...new Set(chart.sections.map(s => s.name))];
  let curIdx = 0;
  chart.sections.forEach((s, i) => { if (s.beat <= pos) curIdx = i; });
  const bar = Math.min(Math.floor(pos / chart.beatsPerBar) + 1, Math.ceil(total / chart.beatsPerBar));
  return (
    <div className="trackbar">
      <div className="trackbar-info">
        <b>{chart.sections[curIdx]?.name ?? ''}{getCapo() !== 0 && <span className="capo-tag">{getCapo() > 0 ? `Capo ${getCapo()}` : '½ step down'}</span>}</b>
        <span>Bar {bar}/{Math.ceil(total / chart.beatsPerBar)} · {fmtTime(pos * beat)} / {fmtTime(total * beat)}</span>
      </div>
      <div className="trackbar-track">
        {chart.sections.map((s, i) => {
          const end = chart.sections[i + 1]?.beat ?? total;
          return (
            <div key={i} className={'tb-seg' + (i === curIdx ? ' cur' : '')}
              style={{ left: `${(s.beat / total) * 100}%`, width: `${((end - s.beat) / total) * 100}%`, background: COLORS[names.indexOf(s.name) % COLORS.length] }}
              title={s.name}>
              <span>{s.name}</span>
            </div>
          );
        })}
        <div className="tb-head" style={{ left: `${Math.min(100, (pos / total) * 100)}%` }} />
      </div>
    </div>
  );
}

/** A little fretboard showing where the current (and next) note is. */
export function NoteNeck({ string, fret, next }: { string: number; fret: number; next?: { string: number; fret: number } }) {
  const maxF = Math.max(fret, next?.fret ?? 0);
  const start = maxF > 5 ? Math.max(1, Math.min(fret, next?.fret ?? fret) - 1) : 1;
  const frets = 5;
  const W = 250, H = 92, left = 30, top = 10, fw = (W - left - 10) / frets, sh = (H - top - 18) / 5;
  const yOf = (s: number) => top + (s - 1) * sh; // string 1 (high e) on top, like tab
  const xOf = (f: number) => f === 0 ? left - 12 : left + (f - start + 0.5) * fw;
  return (
    <div className="note-neck">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 280 }}>
        <rect x={left} y={top - 4} width={W - left - 10} height={sh * 5 + 8} rx={6} fill="#6b3f1f" stroke={INK} strokeWidth={3} />
        {Array.from({ length: frets + 1 }, (_, i) => (
          <line key={i} x1={left + i * fw} x2={left + i * fw} y1={top - 4} y2={top + sh * 5 + 4} stroke={i === 0 && start === 1 ? '#f5ede3' : '#c9a36b'} strokeWidth={i === 0 && start === 1 ? 5 : 2} />
        ))}
        {[1, 2, 3, 4, 5, 6].map(s => (
          <g key={s}>
            <line x1={left} x2={W - 10} y1={yOf(s)} y2={yOf(s)} stroke="#e8e0d0" strokeWidth={0.8 + s * 0.35} />
            <text x={6} y={yOf(s) + 4} className="neck-label">{STRING_LABEL[s]}</text>
          </g>
        ))}
        {Array.from({ length: frets }, (_, i) => (
          <text key={i} x={left + (i + 0.5) * fw} y={H - 2} textAnchor="middle" className="neck-fret">{start + i}</text>
        ))}
        {next && !(next.string === string && next.fret === fret) && (
          <circle cx={xOf(next.fret)} cy={yOf(next.string)} r={8} fill="none" stroke="#fff" strokeWidth={2.5} strokeDasharray="3 3" />
        )}
        <circle cx={xOf(fret)} cy={yOf(string)} r={10} fill="#ffd23f" stroke={INK} strokeWidth={3} />
        <text x={xOf(fret)} y={yOf(string) + 4} textAnchor="middle" className="neck-dot">{fret}</text>
      </svg>
      <div className="small"><b>{STRING_LABEL[string]} string</b> ({stringOrdinal(string)}), {fret === 0 ? 'open' : `fret ${fret}`}{next ? <span className="muted"> · next: {STRING_LABEL[next.string]} {next.fret === 0 ? 'open' : next.fret}</span> : null}</div>
    </div>
  );
}
function stringOrdinal(s: number) { return ['', '1st', '2nd', '3rd', '4th', '5th', '6th'][s]; }


/** Measures the delay between the beat you hear and the strum the microphone picks up. */
export function Calibration({ onDone }: { onDone: (v: number) => void }) {
  const [latency, setLat] = useState(getLatency());
  const [status, setStatus] = useState('');
  const [running, setRunning] = useState(false);
  const ticks = useRef<number[]>([]);
  const onsets = useRef<number[]>([]);
  const listener = useListener('chord', undefined, (t) => { onsets.current.push(t); });
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = async () => {
    const ac = getCtx();
    if (!await listener.start()) { setStatus(''); return; }
    onsets.current = [];
    ticks.current = [];
    setRunning(true);
    const bpm = 80, n = 12, b = 60 / bpm;
    const st = ac.currentTime + 0.5;
    for (let i = 0; i < n; i++) {
      const t = st + i * b;
      tick(t, i % 4 === 0, 0.35);
      if (i >= 4) ticks.current.push(t);
    }
    setStatus('Listen to the first 4 ticks, then strum on every tick…');
    timer.current = window.setTimeout(() => {
      const offs: number[] = [];
      for (const tk of ticks.current) {
        const near = onsets.current.filter(o => Math.abs(o - tk) < 0.35).sort((a, c) => Math.abs(a - tk) - Math.abs(c - tk))[0];
        if (near !== undefined) offs.push(near - tk);
      }
      setRunning(false);
      listener.stop();
      if (offs.length < 5) { setStatus(`Only heard ${offs.length} of 8 strums. Strum louder or move closer to the mic, then try again.`); return; }
      offs.sort((a, c) => a - c);
      const v = Math.max(-0.1, Math.min(0.4, offs[Math.floor(offs.length / 2)]));
      setLat(v); setLatency(v); onDone(v);
      setStatus(`Done: measured ${Math.round(v * 1000)} ms. Saved.`);
    }, (n * b + 1) * 1000);
  };

  return (
    <div className="card">
      <h3>Timing calibration</h3>
      <p className="muted small">
        Phones and computers add a small delay to the sound. Strum muted strings (or any chord) exactly on 8 ticks so the game can
        line up its timing with your playing. Do this once per device, with the setup you'll play with (speakers or headphones).
      </p>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={running} onClick={run}>{running ? 'Strum on the ticks…' : '▶ Calibrate'}</button>
      </div>
      {status && <p className="small">{status}</p>}
      {listener.error && <p className="error">{listener.error}</p>}
      <label className="slider">Delay: {Math.round(latency * 1000)} ms
        <input type="range" min={-100} max={400} step={5} value={Math.round(latency * 1000)}
          onChange={e => { const v = +e.target.value / 1000; setLat(v); setLatency(v); onDone(v); }} />
      </label>
    </div>
  );
}
