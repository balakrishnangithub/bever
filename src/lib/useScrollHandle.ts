import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/** How long the handle stays after what it moves has come to rest, in milliseconds. */
const LINGER_MS = 1400;
/** The handle is never shorter than this, so that a finger can take it. */
const SHORTEST = 48;
/** Room left free above and under the handle. */
const MARGIN = 4;

interface Place {
  top: number;
  height: number;
  /** How far down what it moves is: 0 at its beginning, 1 at its end. */
  share: number;
}

/**
 * A handle for a finger at the edge of something long: where a mouse has
 * the scroll bar, a phone shows none that can be taken hold of. It appears
 * while the thing moves, shows how far down it is, and can be dragged to
 * any part of it.
 *
 * It is there where the pointer is a finger, and with `mouse` under a mouse
 * as well, beside the scroll bar. `length` is anything that
 * changes when the thing becomes longer or shorter without being resized.
 * With `fixed` the handle has that height, and does not say by its own how
 * much of the thing is in view.
 */
export function useScrollHandle(
  scroller: RefObject<HTMLElement | null>,
  length?: unknown,
  fixed?: number,
  mouse = false,
) {
  const [touch, setTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [place, setPlace] = useState<Place | null>(null);
  const [showing, setShowing] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** Where on the handle the finger took it. */
  const grip = useRef(0);
  const linger = useRef<number | undefined>(undefined);
  const wanted = touch || mouse;

  useEffect(() => {
    const query = window.matchMedia('(pointer: coarse)');
    const changed = () => setTouch(query.matches);
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, []);

  useEffect(() => {
    const list = scroller.current;
    if (!wanted || !list) return;
    let frame = 0;
    const measure = () => {
      const range = list.scrollHeight - list.clientHeight;
      if (range <= 1) {
        setPlace(null);
        return;
      }
      const track = list.clientHeight - 2 * MARGIN;
      const height = Math.min(
        track,
        fixed ?? Math.max(SHORTEST, (track * list.clientHeight) / list.scrollHeight),
      );
      const share = Math.min(1, Math.max(0, list.scrollTop / range));
      setPlace({ top: MARGIN + (track - height) * share, height, share });
    };
    const moved = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
      setShowing(true);
      window.clearTimeout(linger.current);
      linger.current = window.setTimeout(() => setShowing(false), LINGER_MS);
    };
    const resized = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    measure();
    list.addEventListener('scroll', moved, { passive: true });
    const observer = new ResizeObserver(resized);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    return () => {
      list.removeEventListener('scroll', moved);
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(linger.current);
    };
  }, [scroller, wanted, length, fixed]);

  const dragTo = (event: PointerEvent<HTMLElement>) => {
    const list = scroller.current;
    if (!list || !place) return;
    const track = list.clientHeight - 2 * MARGIN - place.height;
    if (track <= 0) return;
    const top = event.clientY - list.getBoundingClientRect().top - grip.current - MARGIN;
    const share = Math.min(1, Math.max(0, top / track));
    list.scrollTo({ top: share * (list.scrollHeight - list.clientHeight) });
  };
  return {
    /** Null where no handle is wanted, or with nothing to scroll. */
    place: wanted ? place : null,
    touch,
    showing: showing || dragging,
    dragging,
    /** For the element that is the handle. */
    handle: {
      style: { top: place?.top, height: place?.height },
      // The drawer's gestures are not to take this touch for their own.
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        grip.current = event.clientY - event.currentTarget.getBoundingClientRect().top;
        setDragging(true);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (!dragging) return;
        event.stopPropagation();
        dragTo(event);
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        event.stopPropagation();
        setDragging(false);
      },
      onPointerCancel: () => setDragging(false),
    },
  };
}
