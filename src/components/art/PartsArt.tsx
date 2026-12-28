// Pictures for "Meet your guitar".
import { useState } from 'react';
import { OPEN_MIDI } from '../../music/chords';
import { Guitar, Label, Scene, Tag } from './kit';
import { pluck, useHush } from './sound';
import { CREAM, GAUGE, INK, METAL, NECK, STRING, WOOD_DARK, YELLOW } from './theme';

export function PartsArt() {
  return (
    <Scene label="A guitar with its parts named. Head with six tuning pegs, neck with metal frets, and body with the sound hole and the bridge.">
      <g transform="translate(105 100) scale(1.04)"><Guitar /></g>
      <Tag x={266} y={40} to={[284, 81]}>Tuning pegs</Tag>
      <Tag x={184} y={52} to={[192, 91]}>Neck</Tag>
      <Tag x={222} y={160} to={[196, 104]}>Frets</Tag>
      <Tag x={290} y={146} to={[290, 104]}>Head</Tag>
      <Tag x={146} y={176} to={[106, 108]}>Sound hole</Tag>
      <Tag x={42} y={176} to={[51, 114]}>Bridge</Tag>
      <Tag x={48} y={24} to={[38, 74]}>Body</Tag>
    </Scene>
  );
}

/** The top of the neck, standing up like a chord picture. */
export function FretsArt() {
  const y = [54, 98, 139, 177];
  return (
    <Scene label="The top of the neck standing upright. The first space below the head is fret 1, the next is fret 2, then fret 3.">
      <path d="M92 -10 L86 34 L104 50 H200 L218 34 L212 -10 Z" fill={WOOD_DARK} stroke={INK} strokeWidth="4" />
      <rect x="104" y="50" width="96" height="170" fill={NECK} stroke={INK} strokeWidth="4" />
      <rect x="106" y={y[0]} width="92" height={y[1] - y[0]} fill={YELLOW} opacity="0.35" />
      {y.slice(1).map(v => <g key={v}><path d={`M103 ${v} H201`} stroke={INK} strokeWidth="9" /><path d={`M104 ${v} H200`} stroke={METAL} strokeWidth="4.5" /></g>)}
      <circle cx="152" cy="158" r="5" fill={CREAM} />
      {GAUGE.map((w, i) => <g key={i}><path d={`M${113 + i * 15.6} -4 V204`} stroke={INK} strokeWidth={w * 0.8 + 2.5} /><path d={`M${113 + i * 15.6} -4 V204`} stroke={STRING} strokeWidth={w * 0.8} /></g>)}
      <rect x="100" y="46" width="104" height="8" rx="2" fill={CREAM} stroke={INK} strokeWidth="3" />
      {['Fret 1', 'Fret 2', 'Fret 3'].map((t, i) => <Label key={t} x={222} y={(y[i] + (y[i + 1] ?? 200)) / 2 + 5} anchor="start" size={17} fill={i ? CREAM : YELLOW}>{t}</Label>)}
      <Tag x={48} y={139} to={[108, 139]}>Metal strip</Tag>
      <Tag x={48} y={76} to={[116, 76]}>Space</Tag>
    </Scene>
  );
}

const NAMES = ['E', 'A', 'D', 'G', 'B', 'E'];
const WORDS = ['Eddie', 'Ate', 'Dynamite', 'Good', 'Bye', 'Eddie'];

export function StringNamesArt() {
  const [hit, setHit] = useState({ s: -1, n: 0 });
  useHush();
  return (
    <>
      <Scene label="Six strings from thickest to thinnest: E, A, D, G, B, E. Eddie Ate Dynamite, Good Bye Eddie.">
        <rect x="8" y="10" width="304" height="130" rx="6" fill={NECK} stroke={INK} strokeWidth="4" />
        <path d="M10 75 H310" stroke={INK} strokeWidth="9" /><path d="M10 75 H310" stroke={METAL} strokeWidth="4.5" />
        {GAUGE.map((w, s) => {
          const x = 28 + s * 52.8, on = hit.s === s;
          return (
            <g key={s}>
              <path d={`M${x} 10 V140`} stroke={INK} strokeWidth={w * 1.4 + 4} />
              <path key={on ? hit.n : 'off'} className={on ? 'art-buzz sideways' : ''} d={`M${x} 10 V140`} stroke={on ? YELLOW : STRING} strokeWidth={w * 1.4} />
              <Label x={x} y={164} size={12.5} fill={on ? YELLOW : CREAM}>{WORDS[s]}</Label>
            </g>
          );
        })}
        <Label x={28} y={188} size={12.5} anchor="start">← thick, low sound</Label>
        <Label x={292} y={188} size={12.5} anchor="end">thin, high sound →</Label>
      </Scene>
      <div className="art-strings" role="group" aria-label="Tap a string to hear it">
        {NAMES.map((n, s) => <button key={s} className={'chip-btn' + (hit.s === s ? ' on' : '')} aria-label={`String ${n}${s === 0 ? ', thickest' : s === 5 ? ', thinnest' : ''}`} onClick={() => { pluck(OPEN_MIDI[s]); setHit(h => ({ s, n: h.n + 1 })); }}>{n}</button>)}
      </div>
    </>
  );
}
