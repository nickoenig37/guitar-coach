import type { StringState } from '../audio/chordCheck';
import { STRING_NAMES, type Chord } from '../music/chords';

export const FINGER_COLORS = ['#888', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7'];
export const FINGER_NAMES = ['', 'Index', 'Middle', 'Ring', 'Pinky'];

interface Props {
  chord: Chord;
  width?: number;
  showStringNames?: boolean;
  title?: boolean;
  heard?: StringState[]; // what each string did in the last strum: colours the strings
}

// (a mark as well as a colour, for people who can't tell the colours apart)
const HEARD: Partial<Record<StringState, { color: string; mark: string; say: string }>> = {
  ok: { color: 'var(--good)', mark: '✓', say: 'rang' },
  missing: { color: 'var(--bad)', mark: '✕', say: 'did not ring' },
  wrong: { color: 'var(--accent)', mark: '!', say: 'played a different note' },
};

/**
 * A chord box as if you hold the guitar upright facing you:
 * thickest string (low E) on the left, the nut at the top.
 */
export function ChordDiagram({ chord, width = 160, showStringNames = true, title = true, heard }: Props) {
  const fretted = chord.frets.filter(f => f > 0);
  const maxFret = fretted.length ? Math.max(...fretted) : 0;
  const baseFret = maxFret > 5 ? Math.min(...fretted) : 1;
  const numFrets = 5;
  const sx = 22, fy = 30, left = 26, top = title ? 58 : 34;
  const gridW = sx * 5, gridH = fy * numFrets;
  const H = top + gridH + (showStringNames ? 26 : 8);
  const W = left + gridW + 26;
  const xOf = (s: number) => left + s * sx;
  const yOf = (f: number) => top + (f - baseFret + 0.5) * fy;

  const told = heard && STRING_NAMES.flatMap((n, i) => (HEARD[heard[i]] ? [`${n} ${HEARD[heard[i]]!.say}`] : [])).join(', ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={width} role="img" aria-label={`${chord.fullName} chord diagram${told ? `. Last strum: ${told}` : ''}`} className="chord-diagram">
      {title && <text x={W / 2} y={24} textAnchor="middle" className="cd-title">{chord.name}</text>}
      {/* frets */}
      {Array.from({ length: numFrets + 1 }, (_, i) => (
        <line key={'f' + i} x1={left} x2={left + gridW} y1={top + i * fy} y2={top + i * fy}
          stroke="currentColor" strokeWidth={i === 0 && baseFret === 1 ? 6 : 1.5} strokeLinecap="round" />
      ))}
      {baseFret > 1 && <text x={left + gridW + 8} y={top + fy * 0.65} className="cd-small">{baseFret}fr</text>}
      {/* strings (thicker for the bass strings) */}
      {STRING_NAMES.map((_, s) => (
        <line key={'s' + s} x1={xOf(s)} x2={xOf(s)} y1={top} y2={top + gridH} stroke={(heard && HEARD[heard[s]]?.color) || 'currentColor'}
          strokeWidth={heard && HEARD[heard[s]] ? 4 : 2.4 - s * 0.3} strokeDasharray={heard?.[s] === 'missing' ? '5 6' : undefined} />
      ))}
      {/* open / muted markers */}
      {chord.frets.map((f, s) => f === 0
        ? <circle key={'o' + s} cx={xOf(s)} cy={top - 13} r={6} fill="none" stroke="#22c55e" strokeWidth={2.2} />
        : f < 0
          ? <text key={'x' + s} x={xOf(s)} y={top - 7} textAnchor="middle" className="cd-mute">✕</text>
          : null)}
      {/* barre */}
      {chord.barre && (
        <rect x={xOf(chord.barre.fromString) - 9} y={yOf(chord.barre.fret) - 9}
          width={xOf(chord.barre.toString) - xOf(chord.barre.fromString) + 18} height={18} rx={9}
          fill={FINGER_COLORS[1]} opacity={0.85} />
      )}
      {/* finger dots */}
      {chord.frets.map((f, s) => {
        if (f <= 0) return null;
        const finger = chord.fingers[s];
        const onBarre = chord.barre && f === chord.barre.fret && finger === 1;
        return (
          <g key={'d' + s}>
            {!onBarre && <circle cx={xOf(s)} cy={yOf(f)} r={9.5} fill={FINGER_COLORS[finger] ?? '#444'} />}
            {(!onBarre || s === chord.barre!.fromString) && finger > 0 &&
              <text x={xOf(s)} y={yOf(f) + 4.5} textAnchor="middle" className="cd-finger">{finger}</text>}
          </g>
        );
      })}
      {showStringNames && STRING_NAMES.map((n, s) => (
        <text key={'n' + s} x={xOf(s)} y={top + gridH + 18} textAnchor="middle" className="cd-small"
          style={heard && HEARD[heard[s]] && { fill: HEARD[heard[s]]!.color }}>{(heard && HEARD[heard[s]]?.mark) ?? ''}{n}</text>
      ))}
    </svg>
  );
}

export function FingerLegend() {
  return (
    <div className="finger-legend">
      {[1, 2, 3, 4].map(f => (
        <span key={f}><i style={{ background: FINGER_COLORS[f] }}>{f}</i>{FINGER_NAMES[f]}</span>
      ))}
      <span><i className="open">O</i>Open string</span>
      <span><i className="mute">✕</i>Don't play</span>
    </div>
  );
}
