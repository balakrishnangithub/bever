import { useEffect, useRef, useState } from 'react';

import { wheelZoom } from '../lib/wheelZoom';

/** How much larger than its own size a note can be made. */
export const MAX_ZOOM = 5;

type Point = { x: number; y: number };

/**
 * Makes a note larger to look at, as a page of a PDF is made larger: two
 * fingers spread on it, or Ctrl with the wheel (which is also what a
 * touchpad sends for the same gesture).
 *
 * The lines stay as they are. Nothing is wrapped anew to fit the window:
 * the whole page of the note, its title and its margins with it, becomes
 * wider than the window, and what does not fit is reached by moving it.
 * The margins are the page's: a note made larger goes to the edges of the
 * window, and is not seen through a frame that stays where it was. What was
 * under the fingers, or under the pointer, stays there while the size
 * changes.
 *
 * `column` goes on the element the note scrolls in. What is made larger in
 * it are its `.note-head` and `.note-zoom`; the toolbar and the bar to find
 * by, which are not the note, stay as they are and where they are. The size
 * is one visit's: the next note opens at its own size.
 */
export function useNoteZoom() {
  const [element, column] = useState<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const back = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!element) return undefined;
    let current = 1;

    const parts = () => [...element.querySelectorAll<HTMLElement>('.note-head, .note-zoom')];
    /** Says how wide the page is at its own size, and how wide it is as it is shown. */
    const measure = () => {
      const width = element.clientWidth;
      const first = parts()[0];
      const most = first ? Number.parseFloat(getComputedStyle(first).maxWidth) : Number.NaN;
      const page = Number.isFinite(most) ? Math.min(width, most) : width;
      element.style.setProperty('--note-column', `${width}px`);
      element.style.setProperty('--note-page', `${page}px`);
      element.style.setProperty('--note-wide', `${Math.max(width, page * current)}px`);
    };
    /**
     * Shows the note at `next`, with the point of it that is at `point`
     * (in the part's own size, from its corner) under `at` on the screen.
     */
    const show = (next: number, held: { part: HTMLElement; point: Point } | null, at: Point | null) => {
      const size = Math.min(MAX_ZOOM, Math.max(1, next));
      // Almost its own size is its own size.
      const zoomed = size > 1.01;
      current = zoomed ? size : 1;
      element.style.setProperty('--note-zoom', String(current));
      element.classList.toggle('zoomed', zoomed);
      measure();
      if (!zoomed) element.scrollLeft = 0;
      if (held && at) {
        const now = held.part.getBoundingClientRect();
        if (zoomed) element.scrollLeft += now.left + held.point.x * current - at.x;
        element.scrollTop += now.top + held.point.y * current - at.y;
      }
      setZoom(current);
    };
    /** The part of the note that is at a place on the screen, or nearest to it, and the point of it, in its own size. */
    const holding = (at: Point) => {
      let nearest: { part: HTMLElement; box: DOMRect; away: number } | null = null;
      for (const part of parts()) {
        const box = part.getBoundingClientRect();
        const away = Math.max(box.top - at.y, at.y - box.bottom, 0);
        if (!nearest || away < nearest.away) nearest = { part, box, away };
      }
      if (!nearest) return null;
      const { part, box } = nearest;
      return { part, point: { x: (at.x - box.left) / current, y: (at.y - box.top) / current } };
    };
    const between = (touches: TouchList) => {
      const [one, other] = [touches[0], touches[1]];
      if (!one || !other) return null;
      return {
        distance: Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY),
        at: { x: (one.clientX + other.clientX) / 2, y: (one.clientY + other.clientY) / 2 },
      };
    };

    let pinch: { distance: number; zoom: number; held: { part: HTMLElement; point: Point } } | null = null;
    let drawing = 0;
    let wanted: { zoom: number; at: Point } | null = null;
    const begin = (event: TouchEvent) => {
      const fingers = event.touches.length === 2 ? between(event.touches) : null;
      const held = fingers && holding(fingers.at);
      pinch =
        fingers && held && fingers.distance > 0 ? { distance: fingers.distance, zoom: current, held } : null;
    };
    const move = (event: TouchEvent) => {
      const fingers = pinch && event.touches.length === 2 ? between(event.touches) : null;
      if (!pinch || !fingers) return;
      // The fingers change the note's size, and nothing else.
      event.preventDefault();
      wanted = { zoom: (pinch.zoom * fingers.distance) / pinch.distance, at: fingers.at };
      // Once for each picture the screen draws, however often fingers report.
      drawing ||= requestAnimationFrame(() => {
        drawing = 0;
        if (pinch && wanted) show(wanted.zoom, pinch.held, wanted.at);
      });
    };
    const end = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const at = { x: event.clientX, y: event.clientY };
      show(current * wheelZoom(event), holding(at), at);
    };
    // A tablet that is turned, or a panel that opens beside the note, gives
    // it another width.
    const resized = new ResizeObserver(() => {
      if (current > 1) measure();
    });
    resized.observe(element);
    element.addEventListener('touchstart', begin, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end, { passive: true });
    element.addEventListener('touchcancel', end, { passive: true });
    element.addEventListener('wheel', wheel, { passive: false });
    back.current = () => {
      // What is at the top of the window stays there.
      const box = element.getBoundingClientRect();
      const at = { x: box.left, y: box.top + 60 };
      show(1, holding(at), at);
    };
    return () => {
      back.current = null;
      cancelAnimationFrame(drawing);
      resized.disconnect();
      element.removeEventListener('touchstart', begin);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
      element.removeEventListener('wheel', wheel);
    };
  }, [element]);

  return { column, element, zoom, reset: () => back.current?.() };
}
