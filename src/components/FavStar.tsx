import { toggleFav } from '../favs';

/** A ☆/★ toggle for favourite songs. A span, so it can sit inside a row that is itself a button. */
export function FavStar({ id, on }: { id: string; on: boolean }) {
  return (
    <span role="button" tabIndex={0} className={'fav-star' + (on ? ' on' : '')} title={on ? 'Remove from favourites' : 'Add to favourites'}
      aria-label={on ? 'Remove from favourites' : 'Add to favourites'} aria-pressed={on}
      onClick={e => { e.stopPropagation(); toggleFav(id); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggleFav(id); } }}>{on ? '★' : '☆'}</span>
  );
}
