import { useCallback, useEffect, useRef, useState } from 'react';

import { PAGE_SIZE, type NoteFilter, type NoteSummary } from '../types';
import { api } from './api';

interface Listing {
  /** A place for each note of the listing; one that is not loaded yet is empty. */
  rows: (NoteSummary | undefined)[];
  /** Null until the first answer. */
  total: number | null;
  /** The search as it was understood, when it was answered by another spelling. */
  corrected: string | null;
}

/** How long a search is waited for to be typed out, in milliseconds. */
const TYPING_MS = 140;

/**
 * A listing of notes apart from the one the library shows: for choosing a
 * note in a dialog. The part of it that is in view is loaded, and what was
 * found last stays until the next answer is there.
 */
export function useNoteListing(filter: NoteFilter) {
  const [listing, setListing] = useState<Listing>({ rows: [], total: null, corrected: null });
  const key = JSON.stringify(filter);
  const current = useRef({ key: '', filter, fetching: new Set<number>() });

  useEffect(() => {
    const asked = JSON.parse(key) as NoteFilter;
    let stale = false;
    const timer = window.setTimeout(
      () => {
        api.listNotes({ ...asked, offset: 0, limit: PAGE_SIZE }).then(
          (page) => {
            if (stale) return;
            current.current = { key, filter: asked, fetching: new Set([0]) };
            const rows: (NoteSummary | undefined)[] = Array.from(
              { length: page.total },
              (_, index) => page.notes[index],
            );
            setListing({ rows, total: page.total, corrected: page.corrected ?? null });
          },
          // A half-typed operator is not worth an error; the last answer stays.
          () => undefined,
        );
      },
      asked.query ? TYPING_MS : 0,
    );
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [key]);

  /** Says which rows are in view, so that their notes are loaded. */
  const show = useCallback((first: number, last: number) => {
    const { key: shown, filter: asked, fetching } = current.current;
    if (!shown) return;
    for (let page = Math.floor(first / PAGE_SIZE); page <= Math.floor(last / PAGE_SIZE); page += 1) {
      if (fetching.has(page)) continue;
      fetching.add(page);
      api.listNotes({ ...asked, offset: page * PAGE_SIZE, limit: PAGE_SIZE }).then(
        (answer) => {
          if (current.current.key !== shown) return;
          setListing((before) => {
            const rows = [...before.rows];
            answer.notes.forEach((note, index) => {
              if (page * PAGE_SIZE + index < rows.length) rows[page * PAGE_SIZE + index] = note;
            });
            return { ...before, rows };
          });
        },
        () => fetching.delete(page),
      );
    }
  }, []);
  return { ...listing, show };
}
