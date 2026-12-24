import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';
import { filterCount } from '../lib/filterCount';
import {
  barsOf,
  daysOf,
  filterOf,
  firstWeekday,
  monthName,
  ticksFor,
  weekdayName,
  type Bar,
  type BarOrder,
  type Grouping,
  type Only,
} from '../lib/noteTimeline';
import { viewOf } from '../lib/places';
import { useBackCloses } from '../lib/useBackCloses';
import { message, useLibraryStore } from '../store/useLibraryStore';
import { emptyFilter, type DayCount, type NoteDate, type NoteFilter } from '../types';
import { FilterPanel } from './FilterPanel';
import { ListScroller } from './ListScroller';

const GROUPINGS: { value: Grouping; label: string; means: string }[] = [
  { value: 'monthOfYear', label: 'Jan–Dec', means: 'By month of the year, all years together' },
  { value: 'weekday', label: 'Mon–Sun', means: 'By day of the week' },
  { value: 'year', label: 'Years', means: 'Year by year' },
  { value: 'month', label: 'Months', means: 'Month by month' },
  { value: 'day', label: 'Days', means: 'Day by day' },
];

/** What a week is called where it does not begin on a Monday. */
const WEEKS: Record<number, string> = { 0: 'Sun–Sat', 6: 'Sat–Fri' };

/** How long a search is waited for to be typed out, in milliseconds. */
const TYPING_MS = 160;
const ROW_HEIGHT = 34;
const TOUCH_ROW_HEIGHT = 44;

interface Shown {
  filter: NoteFilter;
  date: NoteDate;
  grouping: Grouping;
  order: BarOrder;
  only: Only | null;
  scrollTop: number;
}

/**
 * The chart as it was left, for as long as the application runs: coming
 * back from the notes of a bar, it is as it was.
 */
let kept: Shown = {
  filter: { ...emptyFilter },
  date: 'created',
  grouping: 'monthOfYear',
  order: 'newest',
  only: null,
  scrollTop: 0,
};

const plural = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'note' : 'notes'}`;

/**
 * When notes were written: a bar for each month of the year, day of the
 * week, year, month or day, as long as there are notes in it. A bar of
 * days that follow one another lists its notes when it is pressed; one of a
 * month whatever the year, or of a weekday, shows first which years or days
 * it is made of.
 *
 * The library counts once, by day; everything the chart is changed to is
 * worked out here from that, and only the rows in view are drawn.
 */
export function TimelineScreen({ onClose }: { onClose: () => void }) {
  const listed = useLibraryStore((state) => state.listed);
  const openView = useLibraryStore((state) => state.openView);
  const [filter, setFilter] = useState(kept.filter);
  const [date, setDate] = useState(kept.date);
  const [grouping, setGrouping] = useState(kept.grouping);
  const [order, setOrder] = useState(kept.order);
  const [only, setOnly] = useState(kept.only);
  /** What the chart is narrowed to was chosen in this visit; Back undoes it then. */
  const [narrowedHere, setNarrowedHere] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [counts, setCounts] = useState<DayCount[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const [touch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [weekStart] = useState(() => firstWeekday());

  useEffect(() => {
    kept = { ...kept, filter, date, grouping, order, only };
  }, [filter, date, grouping, order, only]);

  const { query } = filter;
  const asked = useRef(query);
  useEffect(() => {
    let stale = false;
    // What is typed is asked for once the typing stops; what is chosen, at once.
    const typing = asked.current !== query;
    asked.current = query;
    const timer = window.setTimeout(
      () => {
        api.notesByDay(filter, date).then(
          (found) => {
            if (stale) return;
            setCounts(found);
            setFailure(null);
          },
          (error: unknown) => {
            if (!stale) setFailure(message(error));
          },
        );
      },
      typing ? TYPING_MS : 0,
    );
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [filter, query, date, listed]);

  const days = useMemo(() => daysOf(counts ?? []), [counts]);
  const bars = useMemo(
    () => barsOf(days, grouping, order, only, weekStart),
    [days, grouping, order, only, weekStart],
  );
  const total = useMemo(() => bars.reduce((sum, bar) => sum + bar.notes, 0), [bars]);
  const top = useMemo(
    () => bars.reduce<Bar | null>((most, bar) => (bar.notes > (most?.notes ?? 0) ? bar : most), null),
    [bars],
  );
  const ticks = useMemo(() => ticksFor(top?.notes ?? 0), [top]);
  const scale = ticks.at(-1) ?? 1;

  const rowHeight = touch ? TOUCH_ROW_HEIGHT : ROW_HEIGHT;
  // TanStack Virtual intentionally exposes a mutable virtualizer instance.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: bars.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 12,
    initialOffset: kept.scrollTop,
  });

  const toTop = () => scroller.current?.scrollTo({ top: 0 });
  // Once there are bars again, the chart is where it was left.
  const returned = useRef(false);
  useEffect(() => {
    if (returned.current || !bars.length) return;
    returned.current = true;
    scroller.current?.scrollTo({ top: kept.scrollTop });
  }, [bars]);

  const change = (partial: Partial<NoteFilter>) => {
    setFilter((current) => ({ ...current, ...partial }));
    toTop();
  };
  const group = (next: Grouping) => {
    setGrouping(next);
    setOnly(null);
    toTop();
  };
  const widen = () => {
    if (only) group('month' in only ? 'monthOfYear' : 'weekday');
  };
  useBackCloses(only !== null && narrowedHere, widen);

  const press = (bar: Bar) => {
    if (!bar.notes) return;
    if (bar.span) {
      void openView({ ...viewOf(filter), ...filterOf(bar.span, date, filter) });
      return;
    }
    if (!bar.only) return;
    setNarrowedHere(true);
    setOnly(bar.only);
    setGrouping('month' in bar.only ? 'month' : 'day');
    toTop();
  };
  const closeFilters = () => {
    setFiltersOpen(false);
    filtersButton.current?.focus();
  };

  const cyclic = grouping === 'monthOfYear' || grouping === 'weekday';
  const narrowed = only ? ('month' in only ? monthName(only.month) : weekdayName(only.weekday)) : null;
  const filters = filterCount(filter) + (filter.notebookId || filter.stackId ? 1 : 0);
  const share = (bar: Bar) => {
    const percent = total ? (bar.notes / total) * 100 : 0;
    return `${percent > 0 && percent < 1 ? '<1' : Math.round(percent)}%`;
  };

  return (
    <main className="organizer timeline" aria-label="Timeline">
      <header className="organizer-header">
        <button className="icon-button" onClick={onClose} aria-label="Back to notes">
          <ArrowLeft />
        </button>
        <div>
          <p className="eyebrow">Library</p>
          <h1>
            Timeline <span>{counts ? plural(total) : ''}</span>
          </h1>
        </div>
      </header>
      <div className="organizer-tools timeline-tools">
        <div className="search-wrap">
          <Search aria-hidden="true" />
          <input
            aria-label="Count only the notes found by a search"
            placeholder="Search title, content, tags…"
            value={query}
            onChange={(event) => change({ query: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                change({ query: '' });
              }
            }}
          />
          {query && (
            <button className="search-clear" onClick={() => change({ query: '' })} aria-label="Clear search">
              <X />
            </button>
          )}
        </div>
        <button
          ref={filtersButton}
          className={`filters-button ${filtersOpen || filters ? 'active' : ''}`}
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal />
          Filters{filters > 0 && <span>{filters}</span>}
        </button>
      </div>
      <div className="organizer-tools timeline-choices">
        <div className="segments" role="radiogroup" aria-label="Count notes by">
          {GROUPINGS.map(({ value, label, means }) => (
            <label key={value} title={means}>
              <input
                type="radio"
                name="timeline-grouping"
                aria-label={means}
                checked={grouping === value && !only}
                onChange={() => group(value)}
              />
              <span>{value === 'weekday' ? (WEEKS[weekStart] ?? label) : label}</span>
            </label>
          ))}
        </div>
        <select
          aria-label="Date to count by"
          value={date}
          onChange={(event) => {
            setDate(event.target.value as NoteDate);
            toTop();
          }}
        >
          <option value="created">Date created</option>
          <option value="updated">Date updated</option>
        </select>
        <select
          aria-label="Order of the bars"
          value={cyclic && order === 'oldest' ? 'newest' : order}
          onChange={(event) => {
            setOrder(event.target.value as BarOrder);
            toTop();
          }}
        >
          <option value="newest">{cyclic ? 'Calendar order' : 'Newest first'}</option>
          {!cyclic && <option value="oldest">Oldest first</option>}
          <option value="most">Most notes first</option>
        </select>
      </div>
      <div className="timeline-stage">
        {filtersOpen && (
          <FilterPanel onClose={closeFilters} of={{ filter, setFilter: change, noun: 'counted' }} />
        )}
        <p className="timeline-summary" role="status">
          {narrowed && (
            <button className="timeline-only" onClick={widen} title="Count all of them again">
              Only {'month' in (only ?? {}) ? narrowed : `${narrowed}s`}
              <X aria-label="Count all of them again" />
            </button>
          )}
          {top && (
            <span>
              Most {grouping === 'weekday' || grouping === 'day' ? 'on' : 'in'} <strong>{top.label}</strong>:{' '}
              {plural(top.notes)}, {share(top)}
            </span>
          )}
        </p>
        {failure ? (
          <p className="organizer-empty" role="alert">
            The notes could not be counted: {failure}
          </p>
        ) : counts === null ? (
          <p className="organizer-empty" role="status">
            Counting your notes…
          </p>
        ) : bars.length === 0 ? (
          <p className="organizer-empty">
            {query || filters ? 'No notes found. Try another search or clear a filter.' : 'No notes yet.'}
          </p>
        ) : (
          <div className={`timeline-chart by-${grouping}`}>
            {/* What the lengths stand for: it stays while the bars move under it. */}
            <div className="timeline-axis" aria-hidden="true">
              <div>
                {ticks.map((tick) => (
                  <span key={tick} style={{ left: `${(tick / scale) * 100}%` }}>
                    {tick.toLocaleString()}
                  </span>
                ))}
              </div>
            </div>
            <div className="timeline-frame">
              <div className="timeline-lines" aria-hidden="true">
                <div>
                  {ticks.map((tick) => (
                    <i key={tick} style={{ left: `${(tick / scale) * 100}%` }} />
                  ))}
                </div>
              </div>
              <div
                className="timeline-bars"
                ref={scroller}
                tabIndex={0}
                role="list"
                aria-label={`Notes by ${date === 'created' ? 'date created' : 'date updated'}`}
                onScroll={(event) => {
                  kept.scrollTop = event.currentTarget.scrollTop;
                }}
              >
                <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                  {virtualizer.getVirtualItems().map((row) => {
                    const bar = bars[row.index];
                    if (!bar) return null;
                    const does = bar.span
                      ? 'List them'
                      : grouping === 'weekday'
                        ? 'Show the days'
                        : 'Show it year by year';
                    return (
                      <div
                        key={bar.key}
                        role="listitem"
                        aria-setsize={bars.length}
                        aria-posinset={row.index + 1}
                        className="timeline-row"
                        style={{ height: row.size, transform: `translateY(${row.start}px)` }}
                      >
                        <button
                          disabled={!bar.notes}
                          title={
                            bar.notes
                              ? `${bar.label}: ${plural(bar.notes)}, ${share(bar)} of ${plural(total)}. ${does}`
                              : `${bar.label}: no notes`
                          }
                          onClick={() => press(bar)}
                        >
                          <span className="timeline-label">{bar.label}</span>
                          <span className="timeline-track">
                            {bar.notes > 0 && <i style={{ width: `${(bar.notes / scale) * 100}%` }} />}
                            <b>{bar.notes.toLocaleString()}</b>
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
              <ListScroller scroller={scroller} total={bars.length} />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
