import { useVirtualizer } from '@tanstack/react-virtual';
import { FileText, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { FilterPanel } from '../components/FilterPanel';
import { ListScroller } from '../components/ListScroller';
import { filterCount } from '../lib/filterCount';
import { noteDate } from '../lib/noteDate';
import { snippetParts } from '../lib/snippet';
import { useBackCloses } from '../lib/useBackCloses';
import { useModalFocus } from '../lib/useModalFocus';
import { useNoteListing } from '../lib/useNoteListing';
import { emptyFilter, type NoteFilter, type NoteSummary } from '../types';

/** About how tall a note found is, before it was drawn. */
const ROW_HEIGHT = 64;

/**
 * Finds a note anywhere in the library to link to: by what the search box
 * of the library understands, and by the filters of the list of notes.
 * Every note found is in the list, however many there are.
 */
export function NoteLinkDialog({
  currentNoteId,
  wanted,
  onChoose,
  onClose,
}: {
  currentNoteId: string;
  /** What is looked for first: the text that is to be the link. */
  wanted: string;
  onChoose: (note: NoteSummary) => void;
  onClose: () => void;
}) {
  const modalFocus = useModalFocus<HTMLElement>();
  const listId = useId();
  const [filter, setFilter] = useState<NoteFilter>(() => ({ ...emptyFilter, query: wanted }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** The note that Enter chooses, by its row; null until one was gone to. */
  const [chosen, setChosen] = useState<number | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useBackCloses(true, onClose);

  const query = filter.query.trim();
  const asked = useMemo<NoteFilter>(
    () => ({ ...filter, sort: query ? 'relevance' : 'updatedDesc' }),
    [filter, query],
  );
  const { rows, total, corrected, show } = useNoteListing(asked);
  // TanStack Virtual intentionally exposes a mutable virtualizer instance.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
  });
  const visible = virtualizer.getVirtualItems();
  const first = visible[0]?.index ?? 0;
  const last = visible.at(-1)?.index ?? 0;
  useEffect(() => {
    const timer = window.setTimeout(() => show(first, last), 60);
    return () => window.clearTimeout(timer);
  }, [first, last, rows, show]);

  // The text to be linked is there to be searched for, or to be typed over.
  useEffect(() => field.current?.select(), []);

  const change = (partial: Partial<NoteFilter>) => {
    setFilter((current) => ({ ...current, ...partial }));
    setChosen(null);
    scroller.current?.scrollTo({ top: 0 });
  };
  const own = (row: number) => rows[row]?.id === currentNoteId;
  // The note being written cannot be linked to from itself: the one after it is offered.
  const at = chosen ?? (own(0) && rows.length > 1 ? 1 : 0);
  const go = (step: 1 | -1) => {
    let next = at + step;
    if (own(next)) next += step;
    if (next < 0 || next >= rows.length) return;
    setChosen(next);
    virtualizer.scrollToIndex(next);
  };
  const filters = filterCount(filter) + (filter.notebookId || filter.stackId ? 1 : 0);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={modalFocus}
        className="modal link-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Link to a note"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          // The filters take Escape for themselves while they are open.
          if (event.key !== 'Escape' || filtersOpen) return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
      >
        <header>
          <div>
            <p className="eyebrow">Internal link</p>
            <h2>Link to a note</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </header>
        <div className="link-find">
          <div className="search-wrap">
            <Search aria-hidden="true" />
            <input
              ref={field}
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={rows[at] && !own(at) ? `${listId}-${at}` : undefined}
              aria-label="Search notes to link"
              placeholder="Search title, content, tags…"
              value={filter.query}
              onChange={(event) => change({ query: event.target.value })}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  go(event.key === 'ArrowDown' ? 1 : -1);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const note = rows[at];
                  if (note && !own(at)) onChoose(note);
                }
              }}
            />
            {filter.query && (
              <button
                className="search-clear"
                aria-label="Clear search"
                onClick={() => {
                  change({ query: '' });
                  field.current?.focus();
                }}
              >
                <X />
              </button>
            )}
          </div>
          <button
            className={`filters-button ${filtersOpen || filters ? 'active' : ''}`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal />
            Filters{filters > 0 && <span>{filters}</span>}
          </button>
        </div>
        <p className="link-count" role="status">
          {corrected && query ? (
            <>
              Nothing for “{query}”. Showing notes for <strong>{corrected}</strong>.
            </>
          ) : total === null ? (
            'Looking for notes…'
          ) : (
            `${total.toLocaleString()} ${total === 1 ? 'note' : 'notes'}${query ? '' : ', the latest first'}`
          )}
        </p>
        <div className="link-stage">
          {filtersOpen && (
            <FilterPanel
              onClose={() => {
                setFiltersOpen(false);
                field.current?.focus();
              }}
              of={{ filter, setFilter: change, noun: 'listed' }}
            />
          )}
          <div className="link-results" ref={scroller} id={listId} role="listbox" aria-label="Notes found">
            {total === 0 && <p>No matching notes.</p>}
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {visible.map((row) => {
                const item = rows[row.index];
                return (
                  <div
                    key={row.index}
                    data-index={row.index}
                    ref={virtualizer.measureElement}
                    className="link-result"
                    style={{ transform: `translateY(${row.start}px)` }}
                  >
                    {item ? (
                      <button
                        id={`${listId}-${row.index}`}
                        role="option"
                        aria-selected={row.index === at && !own(row.index)}
                        aria-setsize={rows.length}
                        aria-posinset={row.index + 1}
                        disabled={own(row.index)}
                        tabIndex={-1}
                        onClick={() => onChoose(item)}
                      >
                        <FileText aria-hidden="true" />
                        <strong>{item.title || 'Untitled'}</strong>
                        {query && item.snippet && (
                          <em>
                            {snippetParts(item.snippet).map((part, index) =>
                              part.match ? <mark key={index}>{part.text}</mark> : part.text,
                            )}
                          </em>
                        )}
                        <span>
                          {own(row.index)
                            ? 'The note you are writing'
                            : `${item.deletedAt === null ? '' : 'In Trash · '}${item.notebookName} · ${noteDate(item.updatedAt)}`}
                        </span>
                      </button>
                    ) : (
                      <div className="link-result-waiting" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <ListScroller scroller={scroller} total={rows.length} />
        </div>
      </section>
    </div>
  );
}
