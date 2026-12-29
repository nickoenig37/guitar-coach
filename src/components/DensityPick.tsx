import { DENSITY_LABEL, type Density } from '../game/chart';

/** How much to strum: once a bar, every beat, or the song's real pattern. */
export function DensityPick({ value, onChange }: { value: Density; onChange: (d: Density) => void }) {
  return (
    <div className="tabs" role="group" aria-label="Strumming">
      {(Object.keys(DENSITY_LABEL) as Density[]).map(d => <button key={d} className={d === value ? 'on' : ''} aria-pressed={d === value} onClick={() => onChange(d)}>{d === 'bar' ? '1 per bar' : d === 'beat' ? 'Every beat' : 'Real strum'}</button>)}
    </div>
  );
}
