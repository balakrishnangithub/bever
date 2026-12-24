import type { RefObject } from 'react';

import { rowAt } from '../lib/scrollPlace';
import { useScrollHandle } from '../lib/useScrollHandle';

/**
 * A handle at the edge of a long list, for a finger, with a label beside it
 * while it is dragged that says how far down the list it is. It takes no
 * room in the list, and can be touched only while it is showing.
 */
export function ListScroller({
  scroller,
  total,
}: {
  scroller: RefObject<HTMLDivElement | null>;
  total: number;
}) {
  const { place, showing, dragging, handle } = useScrollHandle(scroller, total);
  if (!place) return null;
  return (
    <div
      className={`list-scroller ${showing ? 'showing' : ''} ${dragging ? 'dragging' : ''}`}
      {...handle}
      aria-hidden="true"
    >
      <span className="list-scroller-bar" />
      {dragging && (
        <span className="list-scroller-label">
          {rowAt(place.share, total).toLocaleString()} of {total.toLocaleString()}
        </span>
      )}
    </div>
  );
}
