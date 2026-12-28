// Pictures for "Make it ring" and "How hard to press".
import { useState } from 'react';
import { getChord, OPEN_MIDI, STRING_NAMES } from '../../music/chords';
import { Choices, Fingertip, GoodBad, Label, Mark, Scene, Tube } from './kit';
import { hush, pluck, useHush } from './sound';
import { BAD, CREAM, CYAN, FINGER, GAUGE, GOOD, INK, METAL, NAIL, NECK, NECK_DARK, PINK, SKIN, SKIN_DARK, STRING, WOOD_DARK, YELLOW } from './theme';

/** The neck sliced through, strings end-on, thickest on the left. The hand comes round from the thin side. */
function SliceNeck({ dead }: { dead?: number }) {
  return (
    <g>
      <path d="M8 124 H148 V134 Q136 158 78 158 Q20 158 8 134 Z" fill={WOOD_DARK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <rect x="6" y="117" width="144" height="13" rx="3" fill={NECK} stroke={INK} strokeWidth="4" />
      {[0, 1, 2, 3, 4, 5].map(i => <circle key={i} cx={20 + i * 23} cy={109} r={6.6 - i * 0.6} fill={i === dead ? BAD : STRING} stroke={INK} strokeWidth="2.5" />)}
    </g>
  );
}

export function TipsArt() {
  return (
    <GoodBad label="Good: a curved finger stands on its tip and touches only its own string. Bad: a flat finger leans on the string next door and silences it."
      goodText="Standing up" badText="Lying flat"
      good={<>
        <SliceNeck />
        <Tube d="M168 78 Q132 26 92 40 Q66 52 66 102" w={25} />
        <path d="M57 88 Q55 74 60 64" fill="none" stroke={NAIL} strokeWidth="6" strokeLinecap="round" />
        <path d="M96 52 q-6 -5 -6 -11 M124 48 q2 -8 7 -10" fill="none" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" />
        <path className="art-pulse" d="M104 96 q8 -8 16 0 M127 98 q8 -8 16 0" fill="none" stroke={GOOD} strokeWidth="3.5" strokeLinecap="round" />
      </>}
      bad={<>
        <SliceNeck dead={3} />
        <Tube d="M168 62 Q140 62 116 82 Q96 97 70 95" w={25} />
        <path d="M58 88 Q64 83 74 84" fill="none" stroke={NAIL} strokeWidth="6" strokeLinecap="round" />
        <path d="M100 86 q-2 -8 -8 -10" fill="none" stroke={SKIN_DARK} strokeWidth="3" strokeLinecap="round" />
        <circle cx="89" cy="109" r="4.8" fill={BAD} stroke={INK} strokeWidth="2.5" />
        <Label x={90} y={151} size={13} fill="#ffb3ba">stuck!</Label>
      </>} />
  );
}

/** One string seen from the side, on a 156-wide board: head of the guitar to the left, body to the right. */
function SideView({ x, clean }: { x: number; clean: boolean }) {
  return (
    <>
      <rect x="-4" y="128" width="164" height="36" fill={NECK} stroke={INK} strokeWidth="4" /><rect x="-4" y="150" width="164" height="16" fill={NECK_DARK} />
      <Label x={8} y={151} size={12.5} anchor="start">← head</Label><Label x={148} y={151} size={12.5} anchor="end">body →</Label>
      {[22, 108].map(f => <path key={f} d={`M${f - 7} 127 Q${f - 7} 114 ${f} 114 Q${f + 7} 114 ${f + 7} 127 Z`} fill={METAL} stroke={INK} strokeWidth="3" />)}
      <path d={`M-4 100 L${x - 9} 122 H${x + 9} L108 111 L160 98`} fill="none" stroke={INK} strokeWidth="8" strokeLinejoin="round" />
      <path d={`M-4 100 L${x - 9} 122 H${x + 9} L108 111 L160 98`} fill="none" stroke={STRING} strokeWidth="4" strokeLinejoin="round" />
      <Fingertip x={x} y={122} w={36} len={150} />
      {clean
        ? <path className="art-pulse" d="M118 96 Q136 74 154 88 M120 84 Q136 62 154 74" fill="none" stroke={GOOD} strokeWidth="4" strokeLinecap="round" />
        : <path className="art-pulse" d="M98 92 l8 -12 l6 9 l8 -12 l6 9 l8 -12" fill="none" stroke={YELLOW} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />}
    </>
  );
}

export function CloseToFretArt() {
  return <GoodBad label="Seen from the side. Good: the finger is right behind the metal strip and the string rings. Bad: the finger is far back from the strip and the string buzzes."
    goodText="Next to the metal" badText="Too far back: bzzz" good={<SideView x={80} clean />} bad={<SideView x={60} clean={false} />} />;
}

/** Em with the ring finger leaning on the G string. Tap the strings to find the one that doesn't ring. */
export function DeadStringArt() {
  const [hit, setHit] = useState({ s: -1, n: 0 });
  useHush();
  const Em = getChord('Em')!, DEAD = 3, x = (s: number) => 28 + s * 52.8;
  const tap = (s: number) => {
    hush();
    if (s === DEAD) pluck(OPEN_MIDI[s], 0, 1, 0.2); else pluck(OPEN_MIDI[s] + Em.frets[s]);
    setHit(h => ({ s, n: h.n + 1 }));
  };
  const found = hit.s === DEAD;
  return (
    <>
      <Scene label="An E minor chord on the neck. The ring finger leans over and touches the next string, so that string can't ring.">
        <rect x="6" y="8" width="308" height="150" rx="4" fill={NECK} stroke={INK} strokeWidth="4" />
        {[52, 124].map(y => <g key={y}><path d={`M8 ${y} H312`} stroke={INK} strokeWidth="9" /><path d={`M8 ${y} H312`} stroke={METAL} strokeWidth="4.5" /></g>)}
        {GAUGE.map((w, s) => {
          const on = hit.s === s, dead = s === DEAD;
          return (
            <g key={s}>
              <path d={`M${x(s)} 8 V158`} stroke={INK} strokeWidth={w * 1.3 + 4} />
              <path key={on ? hit.n : 'off'} className={on && !dead ? 'art-buzz sideways' : ''} d={`M${x(s)} 8 V158`} stroke={on ? (dead ? BAD : GOOD) : STRING} strokeWidth={w * 1.3} />
            </g>
          );
        })}
        <circle cx={x(1)} cy="98" r="17" fill={FINGER.middle} stroke={INK} strokeWidth="4" /><text x={x(1)} y="105" fontSize="20" fontWeight="700" textAnchor="middle" fill={INK}>2</text>
        <ellipse cx={x(2) + 20} cy="98" rx="38" ry="17" fill={FINGER.ring} stroke={INK} strokeWidth="4" /><text x={x(2)} y="105" fontSize="20" fontWeight="700" textAnchor="middle" fill={INK}>3</text>
        {hit.s < 0 ? <Label x={160} y={184} size={15}>One string can't ring. Which one?</Label>
          : <><Mark x={26} y={179} ok={!found} r={11} /><Label x={44} y={184} size={15} anchor="start">{found ? 'Thud! Finger 3 leans on it' : 'That one rings. Try the others'}</Label></>}
      </Scene>
      <div className="art-strings" role="group" aria-label="Tap a string to hear it">
        {STRING_NAMES.map((n, s) => <button key={s} className={'chip-btn' + (hit.s === s ? ' on' : '')} aria-label={`String ${n.toUpperCase()}${s === 0 ? ', thickest' : s === 5 ? ', thinnest' : ''}`} onClick={() => tap(s)}>{n.toUpperCase()}</button>)}
      </div>
      <span className="sr-only" aria-live="polite">{hit.s < 0 ? '' : found ? 'Thud. The ring finger leans on this string.' : 'That one rings.'}</span>
    </>
  );
}

/** Two fingertips with faces: tender in week 1, tough by week 3. */
export function SoreArt() {
  const tip = (x: number, tough: boolean) => (
    <g transform={`translate(${x} 0)`}>
      <path d="M-34 162 V84 A34 38 0 0 1 34 84 V162 Z" fill={SKIN} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <path d="M-29 74 A30 34 0 0 1 29 74 Q0 60 -29 74 Z" fill={tough ? '#ffd995' : '#ff6f7d'} stroke={INK} strokeWidth={tough ? 3 : 0} strokeLinejoin="round" />
      {tough
        ? <><circle cx="-12" cy="104" r="4.5" fill={INK} /><circle cx="12" cy="104" r="4.5" fill={INK} /><path d="M-12 116 Q0 130 12 116" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" /></>
        : <><path d="M-19 97 l10 5 l-10 5 M19 97 l-10 5 l10 5" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><path d="M-10 124 Q0 114 10 124" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M-46 58 L-37 63 M-28 34 L-23 43 M0 24 V35 M28 34 L23 43 M46 58 L37 63" stroke={YELLOW} strokeWidth="5" strokeLinecap="round" /></>}
    </g>
  );
  return (
    <Scene label="A fingertip looking sore in week 1, and the same fingertip smiling with a tough tip by week 3.">
      {tip(78, false)}{tip(242, true)}
      <path d="M140 104 h36 m-12 -12 l12 12 l-12 12" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" /><path d="M140 104 h36 m-12 -12 l12 12 l-12 12" fill="none" stroke={CREAM} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="0" y="160" width="320" height="40" fill="#432b85" /><path d="M0 160 H320" stroke={INK} strokeWidth="4" />
      <Label x={78} y={186} size={16}>Week 1: ouch</Label><Label x={242} y={186} size={16}>Week 3: tough</Label>
    </Scene>
  );
}

const PRESS = [['touch', 'Just touch'], ['right', 'Press'], ['hard', 'Squeeze!']] as const;

/** Try three amounts of pressure: a touch thuds, a press rings, a squeeze sounds no better. */
export function PressArt() {
  const [p, setP] = useState<'touch' | 'right' | 'hard'>('right');
  useHush();
  const down = p !== 'touch', y = down ? 122 : 101;
  const line = down ? `M0 98 L141 122 H161 L190 111 L320 90` : `M0 98 L150 101 L320 90`;
  return (
    <>
      <Scene label={{ touch: 'The finger only rests on the string: it goes thud.', right: 'The finger presses the string down to the wood, just behind the metal: it rings.', hard: 'The finger squeezes much harder: it sounds the same, but the hand gets tired.' }[p]}>
        <rect x="-4" y="128" width="328" height="34" fill={NECK} stroke={INK} strokeWidth="4" />
        {[70, 190, 300].map(f => <path key={f} d={`M${f - 7} 127 Q${f - 7} 114 ${f} 114 Q${f + 7} 114 ${f + 7} 127 Z`} fill={METAL} stroke={INK} strokeWidth="3" />)}
        <Label x={12} y={151} size={13} anchor="start">← head</Label><Label x={308} y={151} size={13} anchor="end">body →</Label>
        <g fill="none" strokeLinejoin="round"><path d={line} stroke={INK} strokeWidth="8.5" /><path d={line} stroke={STRING} strokeWidth="4.5" /></g>
        <g className="art-move" style={{ transform: `translateY(${y - 122}px)` }}><g transform={p === 'hard' ? 'translate(151 122) scale(1.16 .92) translate(-151 -122)' : ''}><Fingertip x={151} y={122} w={40} len={150} /></g></g>
        {p === 'hard' && <path className="art-pulse" d="M116 52 l-14 -7 M114 70 h-16 M186 52 l14 -7 M188 70 h16 M118 88 l-13 6 M184 88 l13 6" stroke={BAD} strokeWidth="5" strokeLinecap="round" />}
        {down && <path className="art-pulse" d="M216 88 Q246 56 288 76 M222 72 Q250 42 292 58" fill="none" stroke={GOOD} strokeWidth="5" strokeLinecap="round" />}
        <path d="M0 162 H320 V184 Q320 200 304 200 H16 Q0 200 0 184 Z" fill="#432b85" /><path d="M0 162 H320" stroke={INK} strokeWidth="4" />
        <Mark x={24} y={24} ok={p === 'right'} r={13} />
        <Label x={160} y={187} size={15}>{{ touch: 'Thud. No note yet', right: 'Rings. That\'s enough!', hard: 'Same sound, tired hand' }[p]}</Label>
      </Scene>
      <Choices label="How hard to press" options={PRESS} value={p} onPick={v => { setP(v); if (v === 'touch') pluck(57, 0, 1, 0.2); else pluck(57); }} />
    </>
  );
}

/** A tired hand: let it hang and shake it. */
export function ShakeArt() {
  return (
    <Scene label="A relaxed left arm hanging down, gently shaking its loose hand.">
      <Tube d="M150 -20 L158 74" w={40} fill={PINK} />
      <g className="art-shake">
        <Tube d="M158 74 L160 104" w={27} />
        {['M146 128 Q140 152 146 172', 'M158 130 Q155 158 161 182', 'M171 128 Q171 154 176 174', 'M182 122 Q187 142 190 158'].map(d => <Tube key={d} d={d} w={13} />)}
        <Tube d="M142 114 Q126 128 128 146" w={14} />
        <path d="M144 100 Q134 120 142 134 Q164 144 188 130 Q190 110 176 98 Z" fill={SKIN} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M147 92 H173 L172 108 H148 Z M140 126 L146 134 L184 130 L186 122 Z" fill={SKIN} />
        <rect x="131" y="56" width="52" height="25" rx="9" fill="#ff86bb" stroke={INK} strokeWidth="4" />
      </g>
      <g fill="none" stroke={CYAN} strokeWidth="5" strokeLinecap="round"><path d="M106 112 Q92 136 106 162 M86 120 Q76 138 86 156" /><path d="M216 108 Q230 132 218 158 M237 116 Q246 134 238 152" /></g>
      <Label x={56} y={60} size={15}>Let it hang</Label><Label x={266} y={60} size={15}>Shake it</Label>
    </Scene>
  );
}

/** On a C chord the tip of finger 3 can rest against the thick E string to keep it quiet. */
export function HushArt() {
  const [on, setOn] = useState<'ring' | 'hush'>('hush');
  useHush();
  const quiet = on === 'hush', x = (s: number) => 62 + s * 46;
  return (
    <>
      <Scene label={quiet ? 'Finger 3 presses the A string for a C chord, and its very tip rests against the thick E string, so the E string stays quiet.' : 'Finger 3 presses the A string only. The thick E string is free, so it rings.'}>
        <rect x="24" y="8" width="272" height="150" rx="4" fill={NECK} stroke={INK} strokeWidth="4" />
        {[40, 132].map(y => <g key={y}><path d={`M26 ${y} H294`} stroke={INK} strokeWidth="9" /><path d={`M26 ${y} H294`} stroke={METAL} strokeWidth="4.5" /></g>)}
        {GAUGE.map((w, s) => {
          const e = s === 0;
          return <g key={s}><path d={`M${x(s)} 8 V158`} stroke={INK} strokeWidth={w * 1.4 + 4} /><path key={on} className={e && !quiet ? 'art-buzz sideways' : ''} d={`M${x(s)} 8 V158`} stroke={e && !quiet ? BAD : STRING} strokeWidth={w * 1.4} opacity={e && quiet ? 0.55 : 1} /></g>;
        })}
        <g className="art-move" style={{ transform: `translateX(${quiet ? 0 : 13}px)` }}>
          <Fingertip x={63} y={104} w={40} len={270} color={FINGER.ring} n={3} rot={96} />
        </g>
        <Label x={x(0)} y={186} size={14} fill={quiet ? CREAM : '#ff9aa3'}>{quiet ? 'E: hush' : 'E: rings'}</Label><Label x={196} y={186} size={14}>A: pressed by finger 3</Label>
      </Scene>
      <Choices label="Thick E string" options={[['ring', 'Not touching'], ['hush', 'Touching']] as const} value={on} onPick={v => { setOn(v); if (v === 'ring') pluck(40); else pluck(40, 0, 1, 0.2); }} />
    </>
  );
}
