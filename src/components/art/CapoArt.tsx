// Pictures for "What a capo does". The neck is drawn as you see it with the guitar in your lap:
// head to the left, thickest string nearest to you (at the bottom).
import { useState } from 'react';
import { getChord } from '../../music/chords';
import { Mascot } from '../Mascot';
import { Choices, GoodBad, Label, Scene } from './kit';
import { strum, useHush } from './sound';
import { CREAM, GAUGE, INK, METAL, NECK, PINK, STRING, WOOD, YELLOW } from './theme';

function CapoBar({ x, top, bottom }: { x: number; top: number; bottom: number }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={`M${x} ${bottom + 4} V${bottom + 16} L${x + 20} ${bottom + 28}`} fill="none" stroke={INK} strokeWidth="17" /><path d={`M${x} ${bottom + 4} V${bottom + 16} L${x + 20} ${bottom + 28}`} fill="none" stroke="#c23a78" strokeWidth="9" />
      <rect x={x - 11} y={top - 10} width="22" height={bottom - top + 20} rx="10" fill={PINK} stroke={INK} strokeWidth="4.5" />
      <path d={`M${x - 4} ${top} V${bottom - 14}`} stroke="#ffd0e6" strokeWidth="4" />
    </g>
  );
}

const NUT = 52, FRETS = [NUT, 112, 168, 220, 268, 312];

function LapNeck({ capo }: { capo: number }) {
  const cx = capo ? FRETS[capo] - 17 : 0;
  return (
    <g strokeLinejoin="round">
      <path d={`M${NUT} 44 L38 34 H-10 V136 H38 L${NUT} 126 Z`} fill={WOOD} stroke={INK} strokeWidth="4" />
      <rect x={NUT} y="40" width="290" height="90" fill={NECK} stroke={INK} strokeWidth="4" />
      {FRETS.slice(1).map(f => <g key={f}><path d={`M${f} 42 V128`} stroke={INK} strokeWidth="8" /><path d={`M${f} 42 V128`} stroke={METAL} strokeWidth="4" /></g>)}
      {[...GAUGE].reverse().map((w, i) => {
        const y = 51 + i * 13.6;
        return <g key={i}><path d={`M-4 ${y} H324`} stroke={INK} strokeWidth={w + 2.5} /><path d={`M-4 ${y} H324`} stroke={capo ? '#a08a95' : STRING} strokeWidth={w} />{capo > 0 && <path d={`M${cx} ${y} H324`} stroke={STRING} strokeWidth={w} />}</g>;
      })}
      <rect x={NUT - 4} y="38" width="8" height="94" rx="2" fill={CREAM} stroke={INK} strokeWidth="3" />
      {capo > 0 && <g className="art-move" style={{ transform: `translateX(${cx}px)` }}><CapoBar x={0} top={38} bottom={132} /></g>}
    </g>
  );
}

export function CapoOnArt() {
  const [on, setOn] = useState<0 | 2>(2);
  useHush();
  const G = getChord('G')!;
  return (
    <>
      <Scene label={on ? 'A capo clamped over all six strings near the top of the neck.' : 'The top of the neck without a capo.'}>
        <LapNeck capo={on} />
        <Label x={160} y={190} size={15}>{on ? 'Same shapes, higher sound' : 'No capo: normal sound'}</Label>
        {on > 0 && <Label x={136} y={20} size={15} fill={YELLOW}>capo</Label>}
      </Scene>
      <Choices label="Hear a G chord" options={[[0, 'Without'], [2, 'With capo']] as const} value={on} onPick={v => { setOn(v); strum(G, 'down', 0, { capo: v }); }} />
    </>
  );
}

export function CapoPlaceArt() {
  const neck = (cx: number) => (
    <>
      <rect x="-6" y="46" width="170" height="84" fill={NECK} stroke={INK} strokeWidth="4" />
      {[16, 112].map(f => <g key={f}><path d={`M${f} 48 V128`} stroke={INK} strokeWidth="11" /><path d={`M${f} 48 V128`} stroke={METAL} strokeWidth="6" /></g>)}
      {[...GAUGE].reverse().map((w, i) => <g key={i}><path d={`M-4 ${56 + i * 12.8} H160`} stroke={INK} strokeWidth={w + 2.5} /><path d={`M-4 ${56 + i * 12.8} H160`} stroke={STRING} strokeWidth={w} /></g>)}
      <g transform={`translate(${cx} 0)`}><CapoBar x={0} top={44} bottom={130} /></g>
    </>
  );
  return <GoodBad label="Good: the capo sits right next to the metal strip, on the side of the guitar's head. Bad: the capo sits in the middle of the gap, so strings buzz."
    goodText="Next to the metal" badText="Too far back: bzzz" good={neck(92)}
    bad={<>{neck(48)}<path className="art-pulse" d="M104 32 l7 -11 l6 9 l7 -11 l6 9 l7 -11" fill="none" stroke={YELLOW} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" /></>} />;
}

export function CapoFretArt() {
  const [n, setN] = useState(2);
  useHush();
  return (
    <>
      <Scene label={`The capo on fret ${n}: ${n === 1 ? 'the first space' : `space number ${n}`} counting from the head of the guitar.`}>
        <g transform="translate(0 8)"><LapNeck capo={n} /></g>
        {[1, 2, 3, 4, 5].map(f => (
          <g key={f} transform={`translate(${(FRETS[f - 1] + FRETS[f]) / 2} 18)`}><circle r="13" fill={f === n ? YELLOW : f < n ? CREAM : '#8f77dd'} stroke={INK} strokeWidth="3" /><text y="5.5" fontSize="15" fontWeight="700" textAnchor="middle" fill={INK}>{f}</text></g>
        ))}
        <Label x={18} y={25} size={12.5}>head</Label>
        <Label x={n > 3 ? 120 : 236} y={189} size={17} fill={YELLOW}>{`Capo ${n}`}</Label>
      </Scene>
      <Choices label="Move the capo to fret" options={[[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']] as const} value={n} onPick={v => { setN(v); strum(getChord('G')!, 'down', 0, { capo: v }); }} />
    </>
  );
}

export function TellAppArt() {
  return (
    <Scene label="Picky listening next to a phone. On the phone's song page, My capo is set to fret 2.">
      <rect x="22" y="-14" width="156" height="190" rx="20" fill={INK} /><rect x="30" y="-10" width="140" height="178" rx="13" fill="#24124f" />
      <text x="42" y="28" fontSize="16" fontWeight="700" fill={YELLOW}>Your song</text>
      <path d="M43 42 H120" stroke="#ddd0ff" strokeWidth="5" strokeLinecap="round" opacity=".6" />
      <rect x="38" y="58" width="124" height="66" rx="12" fill="#33206b" stroke={YELLOW} strokeWidth="3.5" />
      <text x="50" y="79" fontSize="14.5" fontWeight="600" fill={CREAM}>My capo</text>
      <rect x="50" y="88" width="100" height="26" rx="8" fill="#5e43b8" stroke={INK} strokeWidth="2.5" /><text x="60" y="106" fontSize="14.5" fontWeight="600" fill={CREAM}>Fret 2</text><path d="M131 98 l5 6 l5 -6" fill="none" stroke={CREAM} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M43 142 H150 M43 155 H110" stroke="#ddd0ff" strokeWidth="5" strokeLinecap="round" opacity=".35" />
      <g transform="translate(206 62)"><Mascot size={88} /></g>
      <rect x="190" y="14" width="118" height="34" rx="14" fill="#fff" stroke={INK} strokeWidth="3.5" /><path d="M238 47 l9 13 l5 -13" fill="#fff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M236 45 h18" stroke="#fff" strokeWidth="4" />
      <text x="249" y="36" fontSize="14.5" fontWeight="600" textAnchor="middle" fill={INK}>Got it: capo 2!</text>
    </Scene>
  );
}
