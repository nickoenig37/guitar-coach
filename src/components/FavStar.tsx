import { toggleFav } from '../favs';
import { Icon } from './Icon';

/** A star to toggle a favourite song. */
export function FavStar({ id, on }: { id: string; on: boolean }) {
  return (
    <button className={'icon-btn fav-star' + (on ? ' on' : '')} aria-label={on ? 'Remove from favourites' : 'Add to favourites'} aria-pressed={on} onClick={() => toggleFav(id)}>
      <Icon name="star" />
    </button>
  );
}
