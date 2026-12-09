import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from '../music/songs';
import { STRUM_MAP, STRUMS } from '../music/strums';
import { getChord } from '../music/chords';
import { ChordDiagram } from '../components/ChordDiagram';
import { BeatClock, getCtx, getLatency, playSlot, setLatency, tick } from '../audio/engine';
import { useListener } from '../audio/useListener';
import { matchesTarget, type ChordScore } from '../audio/detect';
import { LevelMeter } from '../components/Listening';

export type Density = 'bar' | 'beat' | 'pattern';
export const DENSITY_LABEL: Record<Density, string> = {
  bar: 'Easy: one strum per bar',
  beat: 'Medium: one strum per beat',
  pattern: 'Full: the real strum pattern',
};

type Kind = 'D' | 'U' | 'B';
interface GNote {
  t: number; // seconds after the count-in
  kind: Kind;
  chord: string;
  slot: number;
  abs: number; // audio-clock time, set at start
  state: 'pending' | 'hit' | 'miss';
  offset?: number;
  chordOk?: boolean;
  votes?: { yes: number; no: number; heard: Record<string, number> };
  heard?: string;
  final?: boolean;
  finalAt?: number;
}

export interface GameResult { accuracy: number; passed: boolean }

const LEAD = 2.2; // seconds a note takes to fall to the line
const HIT_WINDOW = 0.2;
const PERFECT = 0.06, GOOD = 0.12;
const KIND_COLOR: Record<Kind, string> = { D: '#f59e0b', U: '#3b82f6', B: '#a855f7' };
const KIND_LABEL: Record<Kind, string> = { D: '↓', U: '↑', B: '●' };

function patternFor(song: Song) {
  const p = STRUM_MAP[song.strum];
  if (p && p.beatsPerBar === song.beatsPerBar) return p;
  return STRUMS.find(s => s.beatsPerBar === song.beatsPerBar) ?? STRUMS[0];
}

function buildNotes(song: Song, density: Density, bpm: number): GNote[] {
  const eighth = 30 / bpm;
  const pattern = patternFor(song);
  const notes: GNote[] = [];
  let slot = 0;
  for (const step of song.steps) {
    for (let bar = 0; bar < step.bars; bar++) {
      for (let s = 0; s < song.beatsPerBar * 2; s++, slot++) {
        let c = '-';
        if (density === 'bar') c = s === 0 ? 'D' : '-';
        else if (density === 'beat') c = s % 2 === 0 ? 'D' : '-';
        else c = pattern.slots[s % pattern.slots.length];
        if (c === 'D' || c === 'U' || c === 'B') {
          notes.push({ t: slot * eighth, kind: c, chord: step.chord, slot: s, abs: 0, state: 'pending' });
        }
      }
    }
  }
  return notes;
}

interface Props {
  song: Song;
  density: Density;
  speed: number;
  passMark?: number; // % needed to pass (build-up mode)
  onFinish?: (r: GameResult) => void;
}

export function RhythmGame({ song, density, speed, passMark = 70, onFinish }: Props) {
  const bpm = Math.round(song.bpm * speed);
  const beat = 60 / bpm;
  const notesTemplate = useMemo(() => buildNotes(song, density, bpm), [song, density, bpm]);
  const lanes = useMemo<Kind[]>(() => {
    const kinds = new Set(notesTemplate.map(n => n.kind));
    return (['B', 'D', 'U'] as Kind[]).filter(k => kinds.has(k));
  }, [notesTemplate]);

  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [useMic, setUseMic] = useState(true);
  const [demoGuitar, setDemoGuitar] = useState(false);
  const [hud, setHud] = useState({ score: 0, combo: 0, hits: 0, judged: 0, chord: notesTemplate[0]?.chord ?? '', next: '' as string, countIn: 0 });
  const [result, setResult] = useState<null | {
    accuracy: number; perfect: number; good: number; ok: number; miss: number; wrongChord: number; avgOffset: number; total: number; passed: boolean;
  }>(null);
  const [showCal, setShowCal] = useState(false);

  const notesRef = useRef<GNote[]>([]);
  const t0Ref = useRef(0);
  const clockRef = useRef<BeatClock | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef({ score: 0, combo: 0, best: 0 });
  const feedbackRef = useRef<{ text: string; color: string; at: number } | null>(null);
  const scoresRef = useRef<ChordScore[]>([]);
  const latencyRef = useRef(getLatency());
  const flashRef = useRef<{ lane: number; at: number; color: string }[]>([]);
  const micOnRef = useRef(useMic);
  const gameRef = useRef<HTMLDivElement>(null);

  const onOnset = useCallback((t: number) => {
    if (!t0Ref.current) return;
    if (import.meta.env.DEV) ((window as unknown as { __onsets?: number[] }).__onsets ??= []).push(t);
    const adj = t - latencyRef.current;
    let best: GNote | null = null;
    for (const n of notesRef.current) {
      if (n.state !== 'pending') continue;
      const d = Math.abs(n.abs - adj);
      if (d < HIT_WINDOW && (!best || d < Math.abs(best.abs - adj))) best = n;
      if (n.abs - adj > HIT_WINDOW) break;
    }
    if (!best) return;
    best.state = 'hit';
    best.offset = adj - best.abs;
    const off = best.offset;
    const lane = lanes.indexOf(best.kind);
    const a = Math.abs(off);
    const text = a <= PERFECT ? 'PERFECT' : (a <= GOOD ? 'GOOD' : 'OK') + (off < 0 ? ' · early' : ' · late');
    feedbackRef.current = { text, color: a <= PERFECT ? '#22c55e' : a <= GOOD ? '#fbbf24' : '#fb923c', at: performance.now() };
    flashRef.current.push({ lane, at: performance.now(), color: '#fbbf24' });
  }, [lanes]);

  const listener = useListener('chord', undefined, onOnset);
  scoresRef.current = listener.scores;

  const stopAll = useCallback(() => {
    clockRef.current?.stop();
    clockRef.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    t0Ref.current = 0;
  }, []);
  useEffect(() => stopAll, [stopAll]);

  const finish = useCallback(() => {
    stopAll();
    const notes = notesRef.current;
    const judged = micOnRef.current;
    const hits = notes.filter(n => n.state === 'hit');
    const good = hits.filter(n => n.chordOk);
    const offsets = hits.map(n => n.offset ?? 0);
    const r = {
      total: notes.length,
      accuracy: judged ? Math.round((good.length / Math.max(1, notes.length)) * 100) : 0,
      perfect: hits.filter(n => Math.abs(n.offset!) <= PERFECT).length,
      good: hits.filter(n => Math.abs(n.offset!) > PERFECT && Math.abs(n.offset!) <= GOOD).length,
      ok: hits.filter(n => Math.abs(n.offset!) > GOOD).length,
      miss: notes.filter(n => n.state !== 'hit').length,
      wrongChord: hits.filter(n => !n.chordOk).length,
      avgOffset: offsets.length ? offsets.reduce((a, b) => a + b, 0) / offsets.length : 0,
      passed: false,
    };
    r.passed = judged && r.accuracy >= passMark;
    setResult(r);
    setPhase('done');
    if (judged) onFinish?.({ accuracy: r.accuracy, passed: r.passed });
  }, [stopAll, passMark, onFinish]);

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) { rafRef.current = requestAnimationFrame(draw); return; }
    const ac = getCtx();
    const now = ac.currentTime - (ac.outputLatency || 0);
    const adjNow = ac.currentTime - latencyRef.current;
    const notes = notesRef.current;
    const t0 = t0Ref.current;

    // ---- judging ----
    if (micOnRef.current) {
      for (const n of notes) {
        if (n.final) continue;
        if (n.abs - adjNow > 0.1) break;
        // Chord check: vote over the ~1/3 s right after *this* strum (so the previous chord ringing doesn't count)
        if (n.state === 'hit' && n.kind !== 'B') {
          const onset = n.abs + (n.offset ?? 0);
          if (adjNow >= onset + 0.1 && adjNow <= onset + 0.42) {
            const sc = scoresRef.current;
            const v = (n.votes ??= { yes: 0, no: 0, heard: {} });
            if (matchesTarget(sc, n.chord)) v.yes++;
            else { v.no++; if (sc[0]) v.heard[sc[0].name] = (v.heard[sc[0].name] ?? 0) + 1; }
          }
        }
        if (n.state === 'pending' && adjNow > n.abs + HIT_WINDOW + 0.02) {
          n.state = 'miss'; n.final = true; n.finalAt = performance.now();
          scoreRef.current.combo = 0;
          feedbackRef.current = { text: 'MISS', color: '#ef4444', at: performance.now() };
        } else if (n.state === 'hit' && adjNow > n.abs + (n.offset ?? 0) + 0.45) {
          if (n.kind === 'B' || !getChord(n.chord)) n.chordOk = true; // bass notes & unknown chords: timing only
          else {
            const v = n.votes ?? { yes: 0, no: 0, heard: {} };
            n.chordOk = v.yes > 0 && v.yes >= v.no;
            n.heard = Object.entries(v.heard).sort((a, b) => b[1] - a[1])[0]?.[0];
          }
          n.final = true; n.finalAt = performance.now();
          const a = Math.abs(n.offset ?? 0);
          const pts = a <= PERFECT ? 100 : a <= GOOD ? 70 : 40;
          const s = scoreRef.current;
          if (n.chordOk) { s.combo++; s.best = Math.max(s.best, s.combo); s.score += pts * (1 + Math.min(s.combo, 30) / 30); }
          else {
            s.combo = 0; s.score += pts * 0.3;
            feedbackRef.current = { text: n.heard ? `WRONG CHORD: heard ${n.heard}` : `CHORD UNCLEAR: play ${n.chord}`, color: '#fb923c', at: performance.now() };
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
    g.clearRect(0, 0, W, H);
    const hitY = H - 64;
    const pps = hitY / LEAD;
    const laneW = Math.min(110, (W - 70) / lanes.length);
    const left = 60 + (W - 60 - laneW * lanes.length) / 2;
    const laneX = (i: number) => left + laneW * (i + 0.5);

    // lanes
    lanes.forEach((k, i) => {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.05)';
      g.fillRect(left + laneW * i, 0, laneW, H);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.font = '600 12px system-ui';
      g.textAlign = 'center';
      g.fillText(k === 'B' ? 'BASS' : k === 'D' ? 'DOWN' : 'UP', laneX(i), H - 10);
    });

    // beat & bar lines with chord names
    const beatsPerBar = song.beatsPerBar;
    const totalBeats = Math.round((notesTemplate.length ? song.steps.reduce((a, s) => a + s.bars, 0) : 0) * beatsPerBar);
    const firstBeat = Math.floor((now - t0 - 0.6) / beat);
    let barChordIdx = -1;
    const barChords: string[] = [];
    song.steps.forEach(s => { for (let b = 0; b < s.bars; b++) barChords.push(s.chord); });
    for (let b = Math.max(-beatsPerBar, firstBeat); b <= totalBeats; b++) {
      const bt = t0 + b * beat;
      const y = hitY - (bt - now) * pps;
      if (y < -20) break;
      const isBar = b % beatsPerBar === 0;
      g.strokeStyle = isBar ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.09)';
      g.lineWidth = isBar ? 2 : 1;
      g.beginPath(); g.moveTo(left, y); g.lineTo(left + laneW * lanes.length, y); g.stroke();
      if (isBar && b >= 0 && b < totalBeats) {
        const bi = b / beatsPerBar;
        const chord = barChords[bi];
        const change = chord !== barChords[bi - 1] || bi === 0;
        barChordIdx = bi;
        g.fillStyle = change ? '#fbbf24' : 'rgba(251,191,36,0.4)';
        g.font = change ? '800 20px system-ui' : '700 14px system-ui';
        g.textAlign = 'right';
        g.fillText(chord, left - 8, y + (change ? 7 : 5));
        if (change && bi > 0) {
          g.strokeStyle = 'rgba(251,191,36,0.6)';
          g.lineWidth = 2;
          g.beginPath(); g.moveTo(left, y); g.lineTo(left + laneW * lanes.length, y); g.stroke();
        }
      }
    }
    void barChordIdx;

    // hit line
    g.strokeStyle = '#fbbf24';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(left - 4, hitY); g.lineTo(left + laneW * lanes.length + 4, hitY); g.stroke();
    // pulse on each beat
    const beatPhase = ((now - t0) / beat) % 1;
    const pulse = now >= t0 - beatsPerBar * beat ? Math.max(0, 1 - (beatPhase < 0 ? beatPhase + 1 : beatPhase) * 4) : 0;
    lanes.forEach((k, i) => {
      g.beginPath();
      g.arc(laneX(i), hitY, 20 + pulse * 4, 0, Math.PI * 2);
      g.strokeStyle = KIND_COLOR[k];
      g.lineWidth = 2;
      g.stroke();
    });
    flashRef.current = flashRef.current.filter(f => performance.now() - f.at < 250);
    for (const f of flashRef.current) {
      const a = 1 - (performance.now() - f.at) / 250;
      g.beginPath(); g.arc(laneX(f.lane), hitY, 26 + (1 - a) * 14, 0, Math.PI * 2);
      g.fillStyle = `rgba(251,191,36,${a * 0.5})`; g.fill();
    }

    // notes
    for (const n of notes) {
      const dt = n.abs - now;
      if (dt > LEAD + 0.3) break;
      if (dt < -0.6) continue;
      const i = lanes.indexOf(n.kind);
      const y = hitY - dt * pps;
      const w = laneW * 0.72, h = 26;
      let color = KIND_COLOR[n.kind];
      let alpha = 1;
      if (n.state === 'miss') { color = '#6b5d4f'; alpha = 0.7; }
      if (n.state === 'hit') {
        if (n.final) { color = n.chordOk ? '#22c55e' : '#fb923c'; alpha = Math.max(0, 1 - (performance.now() - (n.finalAt ?? 0)) / 400); }
        else color = '#fde68a';
      }
      if (alpha <= 0) continue;
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(laneX(i) - w / 2, y - h / 2, w, h, 13);
      g.fill();
      g.fillStyle = '#1b1208';
      g.font = '900 18px system-ui';
      g.textAlign = 'center';
      g.fillText(KIND_LABEL[n.kind], laneX(i), y + 6);
      g.globalAlpha = 1;
    }

    // count-in
    const toStart = t0 - now;
    if (toStart > 0) {
      const count = Math.ceil(toStart / beat);
      g.fillStyle = '#fbbf24';
      g.font = '900 72px system-ui';
      g.textAlign = 'center';
      g.fillText(String(Math.min(count, beatsPerBar)), W / 2 + 30, H / 2);
    }
    // feedback text
    const fb = feedbackRef.current;
    if (fb) {
      const age = performance.now() - fb.at;
      if (age < 700) {
        g.globalAlpha = 1 - age / 700;
        g.fillStyle = fb.color;
        g.font = `800 ${fb.text.length > 14 ? 17 : 24}px system-ui`;
        g.textAlign = 'center';
        g.fillText(fb.text, left + (laneW * lanes.length) / 2, hitY - 44 - age / 25);
        g.globalAlpha = 1;
      }
    }

    // ---- HUD (React) ----
    let curIdx = -1;
    for (let i = 0; i < notes.length; i++) { if (notes[i].abs - 0.05 <= now) curIdx = i; else break; }
    const cur = notes[Math.max(0, curIdx)]?.chord ?? '';
    const next = notes.slice(Math.max(0, curIdx)).find(n => n.chord !== cur)?.chord ?? '';
    const judged = notes.filter(n => n.final);
    const s = scoreRef.current;
    setHud(h => {
      const nh = { score: Math.round(s.score), combo: s.combo, hits: judged.filter(n => n.state === 'hit' && n.chordOk).length, judged: judged.length, chord: cur, next, countIn: toStart > 0 ? Math.ceil(toStart / beat) : 0 };
      return JSON.stringify(nh) === JSON.stringify(h) ? h : nh;
    });

    const last = notes[notes.length - 1];
    if (!last || now > last.abs + 1.2) { finish(); return; }
    rafRef.current = requestAnimationFrame(draw);
  }, [lanes, song, notesTemplate.length, beat, finish]);

  const start = async () => {
    const ac = getCtx();
    stopAll();
    micOnRef.current = useMic;
    latencyRef.current = getLatency();
    if (useMic && !listener.listening) {
      await listener.start();
    }
    if (!useMic && listener.listening) listener.stop();
    const bpb = song.beatsPerBar;
    const startAt = ac.currentTime + 0.4;
    const t0 = startAt + bpb * beat;
    notesRef.current = notesTemplate.map(n => ({ ...n, abs: t0 + n.t }));
    scoreRef.current = { score: 0, combo: 0, best: 0 };
    feedbackRef.current = null;
    setResult(null);
    const bySlot = new Map(notesRef.current.map(n => [Math.round(n.t / (beat / 2)), n]));
    const playGuitar = !useMic || demoGuitar;
    const clock = new BeatClock({
      bpm, subdivisions: 2,
      onTick: (k, time) => {
        const s = k - bpb * 2;
        if (k % 2 === 0) tick(time, (s < 0 ? k : s) % (bpb * 2) === 0, useMic ? 0.12 : 0.2);
        if (s >= 0 && playGuitar) {
          const n = bySlot.get(s);
          const chord = n && getChord(n.chord);
          if (n && chord) playSlot(chord, n.kind, n.slot, time, 0.22);
        }
      },
      onVisual: () => {},
    });
    clockRef.current = clock;
    t0Ref.current = t0;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__game = { t0, notes: notesRef.current }; // for automated tests
    // the clock's first tick must land exactly on startAt
    clock.start(startAt - ac.currentTime);
    setPhase('playing');
    rafRef.current = requestAnimationFrame(draw);
    window.setTimeout(() => gameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const accuracySoFar = hud.judged ? Math.round((hud.hits / hud.judged) * 100) : 0;
  const curChord = getChord(hud.chord);
  const nextChord = getChord(hud.next);

  return (
    <div className="game" ref={gameRef}>
      {phase !== 'done' && (
        <div className="game-top">
          <div className="game-chords">
            <div className="now">
              <div className="label">Now</div>
              {curChord ? <ChordDiagram chord={curChord} width={104} showStringNames={false} /> : <div className="big-name small">{hud.chord}</div>}
            </div>
            <div className="next">
              <div className="label">Next</div>
              {nextChord ? <ChordDiagram chord={nextChord} width={78} showStringNames={false} /> : <div className="big-name small">{hud.next || '–'}</div>}
            </div>
          </div>
          <div className="game-stats">
            <div><b>{hud.score}</b><span>score</span></div>
            <div><b>{hud.combo}×</b><span>streak</span></div>
            <div><b>{phase === 'playing' && micOnRef.current ? `${accuracySoFar}%` : '–'}</b><span>accuracy</span></div>
          </div>
        </div>
      )}

      {phase !== 'done' && <canvas ref={canvasRef} className="highway" />}

      {phase === 'playing' && micOnRef.current && (
        <div className="small muted game-hearing">
          <LevelMeter level={listener.level} />
          {listener.scores[0] ? `Hearing: ${listener.scores[0].name}` : 'Listening…'}
        </div>
      )}

      {phase === 'done' && result && (
        <div className="card results">
          {result.passed !== undefined && micOnRef.current ? (
            <>
              <div className="stars-big">{'★'.repeat(stars(result.accuracy))}{'☆'.repeat(3 - stars(result.accuracy))}</div>
              <h2>{result.accuracy}% {result.passed ? 'Passed! 🎉' : `(${passMark}% to pass)`}</h2>
              <div className="result-grid">
                <span>Perfect</span><b>{result.perfect}</b>
                <span>Good</span><b>{result.good}</b>
                <span>OK</span><b>{result.ok}</b>
                <span>Missed</span><b>{result.miss}</b>
                <span>Wrong chord</span><b>{result.wrongChord}</b>
                <span>Best streak</span><b>{scoreRef.current.best}</b>
              </div>
              <p className="tip">⏱ {timingAdvice(result.avgOffset, result.perfect + result.good + result.ok)}</p>
              {result.wrongChord > result.total * 0.2 && <p className="tip">✋ Lots of wrong or unclear chords. Try the "Wait for me" mode or the chord drills first, or lower the speed.</p>}
            </>
          ) : <h2>Run-through finished</h2>}
          <div className="btn-row">
            <button className="btn btn-primary" onClick={start}>↻ Play again</button>
          </div>
        </div>
      )}

      <div className="controls">
        {phase !== 'playing'
          ? phase === 'ready' && <button className="btn btn-primary" onClick={start}>▶ Start ({bpm} BPM)</button>
          : <button className="btn btn-danger" onClick={() => { stopAll(); setPhase('ready'); }}>■ Stop</button>}
        {phase !== 'playing' && (
          <>
            <label className="check"><input type="checkbox" checked={useMic} onChange={e => setUseMic(e.target.checked)} /> Score me with the microphone</label>
            {useMic && <label className="check"><input type="checkbox" checked={demoGuitar} onChange={e => setDemoGuitar(e.target.checked)} /> App plays along too (use headphones)</label>}
            <button className="btn" onClick={() => setShowCal(s => !s)}>⚙ Timing calibration</button>
          </>
        )}
        {listener.error && <p className="error">{listener.error}</p>}
      </div>
      {showCal && phase !== 'playing' && <Calibration onDone={(v) => { latencyRef.current = v; }} />}
      {phase === 'ready' && (
        <p className="muted small">
          Strum when a note crosses the yellow line. <b>↓</b> = down strum, <b>↑</b> = up strum, <b>●</b> = pick the bass note.
          The chord name on the left shows where each chord starts. The microphone checks both your <b>timing</b> and your <b>chord</b>.
          Use headphones for the metronome if you can.
        </p>
      )}
    </div>
  );
}

function stars(acc: number) { return acc >= 90 ? 3 : acc >= 75 ? 2 : acc >= 50 ? 1 : 0; }

function timingAdvice(avg: number, hits: number): string {
  if (!hits) return 'No strums were detected. Check the microphone permission and strum a little harder.';
  const ms = Math.round(avg * 1000);
  if (Math.abs(ms) < 25) return `Your timing is centred on the beat (average ${ms >= 0 ? '+' : ''}${ms} ms). Nice!`;
  if (ms < 0) return `You tend to strum ${-ms} ms early: you're rushing. Relax and let the note reach the line.`;
  return `You tend to strum ${ms} ms late: you're dragging. Get your next chord ready sooner. (If it always says this, run the timing calibration.)`;
}

/** Measures the delay between the beat you hear and the strum the microphone picks up. */
function Calibration({ onDone }: { onDone: (v: number) => void }) {
  const [latency, setLat] = useState(getLatency());
  const [status, setStatus] = useState('');
  const [running, setRunning] = useState(false);
  const ticks = useRef<number[]>([]);
  const onsets = useRef<number[]>([]);
  const listener = useListener('chord', undefined, (t) => { onsets.current.push(t); });

  const run = async () => {
    const ac = getCtx();
    if (!listener.listening) await listener.start();
    onsets.current = [];
    ticks.current = [];
    setRunning(true);
    const bpm = 80, n = 12, beat = 60 / bpm;
    const start = ac.currentTime + 0.5;
    for (let i = 0; i < n; i++) {
      const t = start + i * beat;
      tick(t, i % 4 === 0, 0.35);
      if (i >= 4) ticks.current.push(t);
    }
    setStatus('Listen to the first 4 ticks, then strum on every tick…');
    window.setTimeout(() => {
      const offs: number[] = [];
      for (const tk of ticks.current) {
        const near = onsets.current.filter(o => Math.abs(o - tk) < 0.35).sort((a, b) => Math.abs(a - tk) - Math.abs(b - tk))[0];
        if (near !== undefined) offs.push(near - tk);
      }
      setRunning(false);
      listener.stop();
      if (offs.length < 5) { setStatus(`Only heard ${offs.length} of 8 strums. Strum louder or move closer to the mic, then try again.`); return; }
      offs.sort((a, b) => a - b);
      const med = offs[Math.floor(offs.length / 2)];
      const v = Math.max(-0.1, Math.min(0.4, med));
      setLat(v); setLatency(v); onDone(v);
      setStatus(`Done: measured ${Math.round(v * 1000)} ms. Saved.`);
    }, (n * beat + 1) * 1000);
  };

  return (
    <div className="card">
      <h3>Timing calibration</h3>
      <p className="muted small">
        Phones and computers add a small delay to the sound. Strum muted strings (or any chord) exactly on 8 ticks so the game can
        line up its timing with your playing. Do this once per device, ideally with the setup you'll play with (speakers or headphones).
      </p>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={running} onClick={run}>{running ? 'Strum on the ticks…' : '▶ Calibrate'}</button>
      </div>
      {status && <p className="small">{status}</p>}
      <label className="slider">Delay: {Math.round(latency * 1000)} ms
        <input type="range" min={-100} max={400} step={5} value={Math.round(latency * 1000)}
          onChange={e => { const v = +e.target.value / 1000; setLat(v); setLatency(v); onDone(v); }} />
      </label>
    </div>
  );
}
