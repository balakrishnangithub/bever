import { useCallback, useEffect, useMemo, useState } from 'react';

import { useLibraryStore } from '../store/useLibraryStore';
import type { ListedNote, NoteFilter } from '../types';
import { api } from './api';
import { viewOf } from './places';

interface Selection {
  /** The listing the notes were selected in, by its filter. */
  view: string;
  notes: ReadonlyMap<string, ListedNote>;
}

const NONE: ReadonlyMap<string, ListedNote> = new Map();
const keyOf = (filter: NoteFilter) => JSON.stringify(viewOf(filter));

/** What of a selection is among the notes of a listing, as the listing now says they are. */
export function stillListed(
  selected: ReadonlyMap<string, ListedNote>,
  listing: ListedNote[],
): ReadonlyMap<string, ListedNote> {
  return new Map(listing.filter((note) => selected.has(note.id)).map((note) => [note.id, note]));
}

/**
 * The notes selected in the list. A selection is of notes, not of rows that
 * happen to be loaded: the list holds a hundred notes or so at a time, and
 * all of a listing of thousands can be selected without loading them.
 *
 * What is selected is always among what is listed: nothing is moved or
 * deleted that the list does not have. When the list is searched further,
 * or a note leaves it, the selection becomes what is left of it there.
 */
export function useNoteSelection() {
  const filter = useLibraryStore((state) => state.filter);
  const listed = useLibraryStore((state) => state.listed);
  const showError = useLibraryStore((state) => state.showError);
  const [selection, setSelection] = useState<Selection>({ view: '', notes: NONE });
  const view = useMemo(() => keyOf(filter), [filter]);

  // Until it is known what of the selection a new listing has, none of it counts.
  const notes = selection.view === view ? selection.notes : NONE;

  // With each listing that arrives the selection is made to fit it. Nothing
  // is asked for while nothing is selected.
  const some = selection.notes.size > 0;
  useEffect(() => {
    if (!some) return undefined;
    let stale = false;
    const { filter: asked } = useLibraryStore.getState();
    const askedView = keyOf(asked);
    api.listedNotes(asked).then(
      (listing) => {
        if (stale || keyOf(useLibraryStore.getState().filter) !== askedView) return;
        setSelection((current) => ({ view: askedView, notes: stillListed(current.notes, listing) }));
      },
      () => {
        if (!stale) setSelection({ view: askedView, notes: NONE });
      },
    );
    return () => {
      stale = true;
    };
  }, [listed, some]);

  const toggle = useCallback(
    (note: ListedNote, selected: boolean) =>
      setSelection((current) => {
        const next = new Map(current.view === view ? current.notes : NONE);
        if (selected) next.set(note.id, note);
        else next.delete(note.id);
        return { view, notes: next };
      }),
    [view],
  );
  const clear = useCallback(() => setSelection({ view: '', notes: NONE }), []);
  /** Selects every note of the listing, those that were never in view included. */
  const selectAll = useCallback(() => {
    const { filter: asked } = useLibraryStore.getState();
    const askedView = keyOf(asked);
    api
      .listedNotes(asked)
      .then((listing) => {
        if (keyOf(useLibraryStore.getState().filter) !== askedView) return;
        setSelection({ view: askedView, notes: new Map(listing.map((note) => [note.id, note])) });
      })
      .catch(showError);
  }, [showError]);

  const facts = useMemo(() => {
    const all = [...notes.values()];
    return {
      ids: all.map((note) => note.id),
      /** Every one of them is pinned: then they can be taken down, and otherwise pinned. */
      allPinned: all.length > 0 && all.every((note) => note.pinned),
      allTrashed: all.length > 0 && all.every((note) => note.trashed),
    };
  }, [notes]);
  return { ...facts, has: (id: string) => notes.has(id), toggle, clear, selectAll };
}
