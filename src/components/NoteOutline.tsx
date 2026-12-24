import { useEffect, useMemo, useRef, useState } from 'react';

import { headingAt } from '../lib/scrollPlace';
import { useBackCloses } from '../lib/useBackCloses';
import { useScrollHandle } from '../lib/useScrollHandle';

interface Heading {
  element: HTMLElement;
  level: number;
  text: string;
}

/** How tall the handle of a note with headings is, and how many lines it has for them. */
const TAB_HEIGHT = 52;
const TAB_LINES = 4;
/** How long the list stays after the handle was let go of, in milliseconds. */
const STAY_MS = 1800;
/** How long after the last change of a note its headings are read again, in milliseconds. */
const SETTLE_MS = 300;

/** The headings of the note in `column` that have words in them. */
function headingsOf(column: HTMLElement): Heading[] {
  return [...column.querySelectorAll<HTMLElement>('.note-prose :is(h1, h2, h3, h4)')].flatMap((element) => {
    const text = (element.textContent ?? '').trim();
    return text ? [{ element, level: Number(element.tagName[1]), text }] : [];
  });
}

const same = (a: Heading[], b: Heading[]) =>
  a.length === b.length &&
  a.every((heading, at) => {
    const other = b[at];
    return heading.element === other?.element && heading.text === other.text && heading.level === other.level;
  });

/**
 * A note's headings at its edge, for finding the way in a long one.
 *
 * It is the handle the note is scrolled by, a tab with a few lines on it
 * that stand for the headings near by: while it is held the headings are
 * listed beside it, each set in by its size, and the one the note is at is
 * marked as the note moves. Let go of without having been moved, the list
 * stays, and a heading pressed in it is gone to.
 *
 * With a mouse the tab stands beside the scroll bar and is always there. The
 * list is also shown while the scroll bar is dragged, and while the pointer
 * rests on the tab; while the note is moved by the wheel or by keys, which is
 * reading, the tab names the heading the note is at and covers no more.
 */
export function NoteOutline({ column }: { column: HTMLDivElement | null }) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [at, setAt] = useState(-1);
  const [open, setOpen] = useState(false);
  const scroller = useMemo(() => ({ current: column }), [column]);
  const outline = headings.length > 1;
  const { place, touch, showing, dragging, handle } = useScrollHandle(
    scroller,
    undefined,
    outline ? TAB_HEIGHT : undefined,
    outline,
  );
  /** The scroll bar is held by a mouse, and the note was moved with it. */
  const [byBar, setByBar] = useState(false);
  const closing = useRef<number | undefined>(undefined);
  /** Where the note was when the handle was taken. */
  const takenAt = useRef(0);
  /** A heading that was gone to is the one the note is at, until it is moved by hand. */
  const chosen = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const listed = open || dragging || byBar;
  useBackCloses(open, () => setOpen(false));

  useEffect(() => {
    if (!column) return undefined;
    let timer = 0;
    const read = () => {
      const found = headingsOf(column);
      setHeadings((current) => (same(current, found) ? current : found));
    };
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, SETTLE_MS);
    };
    read();
    const observer = new MutationObserver(changed);
    observer.observe(column, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [column]);

  // The heading the note is at, followed as it moves.
  useEffect(() => {
    if (!column || !headings.length) return undefined;
    let frame = 0;
    const find = () => {
      frame = 0;
      const top = column.getBoundingClientRect().top;
      const index = headings.findIndex((heading) => heading.element === chosen.current);
      setAt(
        index >= 0
          ? index
          : headingAt(
              headings.map((heading) => heading.element.getBoundingClientRect().top - top),
              column.clientHeight,
              column.scrollHeight - column.clientHeight - column.scrollTop,
            ),
      );
    };
    const moved = () => {
      frame ||= window.requestAnimationFrame(find);
    };
    const byHand = () => {
      chosen.current = null;
    };
    moved();
    column.addEventListener('scroll', moved, { passive: true });
    const hands = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;
    for (const hand of hands) column.addEventListener(hand, byHand, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      column.removeEventListener('scroll', moved);
      for (const hand of hands) column.removeEventListener(hand, byHand);
    };
  }, [column, headings]);

  // The scroll bar says nothing of being let go of: the pointer that moves
  // again with no button held does.
  useEffect(() => {
    if (!column || touch || !outline) return undefined;
    let held = false;
    const pressed = (event: PointerEvent) => {
      const bar = column.getBoundingClientRect().left + column.clientLeft + column.clientWidth;
      held = event.target === column && event.pointerType === 'mouse' && event.clientX >= bar;
    };
    const moved = () => {
      if (held) setByBar(true);
    };
    const released = (event: PointerEvent) => {
      if (!held || (event.type === 'pointermove' && event.buttons)) return;
      held = false;
      setByBar(false);
    };
    column.addEventListener('pointerdown', pressed);
    column.addEventListener('scroll', moved, { passive: true });
    window.addEventListener('pointerup', released);
    window.addEventListener('pointermove', released);
    return () => {
      column.removeEventListener('pointerdown', pressed);
      column.removeEventListener('scroll', moved);
      window.removeEventListener('pointerup', released);
      window.removeEventListener('pointermove', released);
      setByBar(false);
    };
  }, [column, touch, outline]);

  // The marked heading stays in sight in a list longer than the window.
  useEffect(() => {
    if (listed) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [listed, at]);

  // A press anywhere else, or Escape, closes the list.
  useEffect(() => {
    if (!open) return undefined;
    const pressed = (event: PointerEvent) => {
      if (!(event.target instanceof Node && root.current?.contains(event.target))) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', pressed, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', pressed, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(closing.current), []);

  const stay = () => window.clearTimeout(closing.current);
  const closeSoon = (after: number) => {
    stay();
    closing.current = window.setTimeout(() => setOpen(false), after);
  };
  const goTo = (heading: Heading) => {
    if (!column) return;
    const bar = column.querySelector('.editor-toolbar')?.getBoundingClientRect().height ?? 0;
    const top = heading.element.getBoundingClientRect().top - column.getBoundingClientRect().top;
    chosen.current = heading.element;
    column.scrollTo({
      top: column.scrollTop + top - bar - 14,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    setAt(headings.indexOf(heading));
    if (touch) closeSoon(STAY_MS);
  };

  if (!column || !place) return null;
  const firstLine = Math.max(0, Math.min(at - 1, headings.length - TAB_LINES));
  const lines = headings
    .slice(firstLine, firstLine + TAB_LINES)
    .map((heading, index) => (
      <i key={index} className={`level-${heading.level} ${firstLine + index === at ? 'at' : ''}`} />
    ));
  return (
    <div
      ref={root}
      className="note-outline"
      onMouseEnter={touch ? undefined : stay}
      onMouseLeave={touch ? undefined : () => closeSoon(250)}
    >
      <div
        className={`list-scroller ${showing || listed ? 'showing' : ''} ${dragging ? 'dragging' : ''}`}
        {...handle}
        onMouseEnter={touch ? undefined : () => setOpen(true)}
        onPointerDown={(event) => {
          stay();
          chosen.current = null;
          takenAt.current = column.scrollTop;
          handle.onPointerDown(event);
        }}
        onPointerUp={(event) => {
          handle.onPointerUp(event);
          if (!outline) return;
          setOpen(true);
          // Dragged somewhere, it has done its work; pressed, it was asked for the list.
          if (Math.abs(column.scrollTop - takenAt.current) > 2) closeSoon(STAY_MS);
        }}
        aria-hidden={touch || undefined}
      >
        {!outline ? (
          <span className="list-scroller-bar" />
        ) : touch ? (
          <span className="note-outline-tab">{lines}</span>
        ) : (
          <button
            className="note-outline-tab"
            aria-label="Headings of this note"
            aria-expanded={listed}
            onClick={() => setOpen(true)}
          >
            {lines}
          </button>
        )}
        {!touch && showing && !listed && at >= 0 && (
          <span className="list-scroller-label note-outline-at" aria-hidden="true">
            {headings[at]?.text}
          </span>
        )}
      </div>
      {listed && outline && (
        <nav className="note-outline-list" aria-label="Headings of this note" onPointerDown={stay}>
          <ol
            ref={list}
            // Beside the handle all the way: at the top with it, and at the bottom.
            style={{ top: `${place.share * 100}%`, translate: `0 ${place.share * -100}%` }}
          >
            {headings.map((heading, index) => (
              <li key={index}>
                <button
                  className={`level-${heading.level} ${index === at ? 'at' : ''}`}
                  aria-current={index === at ? 'location' : undefined}
                  onClick={() => goTo(heading)}
                >
                  {heading.text}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  );
}
