// Capo calculator: type the chords from any chord chart, get the easiest capo + shapes to play it.
import { useMemo, useState } from 'react';
import { CHORD_MAP, NOTE_NAMES } from '../music/chords';
import { ChordDiagram } from './ChordDiagram';

const FLAT: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' };

function parse(name: string): { root: number; suffix: string } | null {
  const m = name.trim().match(/^([A-G])([#b]?)(.*)$/);
  if (!m) return null;
  let r = m[1] + m[2];
  if (FLAT[r]) r = FLAT[r];
  if (r === 'E#') r = 'F';
  if (r === 'B#') r = 'C';
  const root = NOTE_NAMES.indexOf(r);
  if (root < 0) return null;
  const suffix = m[3].split('/')[0]; // ignore slash bass notes: G/B → G
  return { root, suffix };
}

/** The shape name a chord becomes with a capo on `capo` (or undefined if the app has no such shape). */
function shapeFor(name: string, capo: number): string | undefined {
  const p = parse(name);
  if (!p) return undefined;
  const root = NOTE_NAMES[(p.root - capo + 120) % 12];
  const candidates = [root + p.suffix];
  // fall back to a simpler version of fancy chords: Gmaj9 → Gmaj7 → G
  const s = p.suffix;
  if (/^m(?!aj)/.test(s)) candidates.push(root + 'm7', root + 'm');
  else if (s) candidates.push(root + '7', root);
  return candidates.find(c => CHORD_MAP[c]);
}

export function CapoCalc() {
  const [text, setText] = useState('Bb Eb F Gm');
  const chords = useMemo(() => [...new Set(text.split(/[\s,|-]+/).filter(c => parse(c)))].slice(0, 12), [text]);
  const options = useMemo(() => {
    if (!chords.length) return [];
    const out = [];
    for (let capo = 0; capo <= 7; capo++) {
      const shapes = chords.map(c => shapeFor(c, capo));
      const missing = shapes.filter(s => !s).length;
      const cost = shapes.reduce((a, s) => a + (s ? CHORD_MAP[s].level * 2 + (s.length > 2 ? 1 : 0) : 12), 0) + capo * 0.3;
      out.push({ capo, shapes, missing, cost });
    }
    return out.sort((a, b) => a.cost - b.cost).slice(0, 3);
  }, [chords]);

  return (
    <div className="card capo-calc">
      <h2>🔑 Capo calculator</h2>
      <p className="muted small">Found a chord chart full of scary chords (Bb, Eb, F#…)? Type the chords here and see the easiest way to play them with a capo.</p>
      <div className="capo-input"><input value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Bb Eb F Gm" aria-label="Chords from the chart" /></div>
      {!chords.length && <p className="muted">Type some chord names, like <b>Ab Db Eb Fm</b>.</p>}
      {options.map((o, i) => (
        <div key={o.capo} className={'capo-opt' + (i === 0 ? ' best' : '')}>
          <div className="capo-opt-head">
            <b>{i === 0 ? '⭐ ' : ''}{o.capo === 0 ? 'No capo' : `Capo on fret ${o.capo}`}</b>
            {o.missing > 0 && <span className="muted small">({o.missing} chord{o.missing > 1 ? 's' : ''} without an easy shape)</span>}
          </div>
          <div className="capo-shapes">
            {chords.map((c, j) => {
              const s = o.shapes[j];
              return (
                <div key={c} className="capo-shape">
                  <span className="small muted">{c} →</span>
                  {s ? <ChordDiagram chord={CHORD_MAP[s]} width={i === 0 ? 92 : 70} showStringNames={false} /> : <span className="capo-none">?</span>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
