import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';
import { CONTAINS_KINDS } from '../lib/containsKinds';
import { tagChoices, type TagChoice } from '../lib/tagChoices';
import { useBackCloses } from '../lib/useBackCloses';
import { onKeyboardAway } from '../lib/windowHeight';
import { useLibraryStore } from '../store/useLibraryStore';
import type { Notebook, NoteFilter, TagMatch } from '../types';

/**
 * What can be typed in the search box beyond plain words, each with what it
 * finds. The README has all of it; this is what is asked for most.
 */
const SEARCH_WORDS: [string, string][] = [
  ['roadmap plan', 'Notes with both words. A word also finds words that begin with it.'],
  ['"exact phrase"', 'These words, in this order.'],
  ['any: alpha beta', 'Notes with either word.'],
  ['-draft', 'Notes without the word.'],
  ['intitle:meeting', 'The word in the title.'],
  ['tag:receipt -tag:paid', 'With one tag and without another.'],
  ['notebook:Personal stack:Work', 'In a notebook; in a stack.'],
  ['created:2026-01-01..2026-12-31', 'Made between two days.'],
  ['updated:week created:day-1', 'Changed since this week began; made since yesterday.'],
  [
    'contains:checklist',
    'Also table, code, links, notelinks, weblinks, encrypted; and attached: files, images, audio, video, pdf, word, excel, powerpoint, markdown, text, archive.',
  ],
  ['todo:false', 'With a box that is not ticked yet.'],
];

/** The two answers to which of the chosen tags a note must have. */
const MATCHES: { value: TagMatch; label: string; means: string }[] = [
  { value: 'all', label: 'All of them', means: 'Lists the notes that have every chosen tag' },
  { value: 'any', label: 'Any of them', means: 'Lists the notes that have at least one of the chosen tags' },
];

/** A listing of notes apart from the library's own, which the panel is to narrow. */
interface Listing {
  filter: NoteFilter;
  setFilter: (partial: Partial<NoteFilter>) => void;
  /** What the notes of it are said to be. */
  noun: 'listed' | 'counted';
}

/**
 * What narrows a listing: the list of notes, or `of`, a listing that is
 * made elsewhere. There the place is chosen here as well, a notebook or a
 * stack, which for the list of notes is done beside it.
 */
export function FilterPanel({ onClose, of }: { onClose: () => void; of?: Listing }) {
  const libraryFilter = useLibraryStore((state) => state.filter);
  const setLibraryFilter = useLibraryStore((state) => state.setFilter);
  const filter = of?.filter ?? libraryFilter;
  const setFilter = of?.setFilter ?? setLibraryFilter;
  const noun = of?.noun ?? 'listed';
  /** Another listing than the library's: it is followed by its filter. */
  const elsewhere = of ? JSON.stringify(of.filter) : null;
  const ofElsewhere = elsewhere !== null;
  const tags = useLibraryStore((state) => state.overview.tags);
  const everywhere = useLibraryStore((state) => state.overview.counts.tags);
  const listed = useLibraryStore((state) => state.listed);
  /** How many of the notes listed have each tag; null until that is known. */
  const [onNotes, setOnNotes] = useState<Record<string, number> | null>(null);
  /** The tags of the listed notes could not be had: every tag is offered. */
  const [unknown, setUnknown] = useState(false);
  const [typed, setTyped] = useState('');
  const [showAll, setShowAll] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useBackCloses(true, onClose);
  const tagsGroup = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  // Escape closes the panel, from in it and from the button that opened it.
  // A dialog or a menu over the screen takes Escape for itself, and so does
  // the place to type a tag in while something is typed there.
  const closing = useRef(onClose);
  useEffect(() => {
    closing.current = onClose;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const over = document.querySelector('.modal-backdrop, .context-menu');
      if (over && !over.contains(body.current)) return;
      // What the panel lies in is closed by the next one.
      if (ofElsewhere) event.stopPropagation();
      closing.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [ofElsewhere]);

  // A press on a tag leaves the keyboard in the place to type in (see the
  // group of tags below). Once the keyboard was put away, that place lets
  // go of it, or the next press would bring the keyboard up again unasked.
  useEffect(
    () =>
      onKeyboardAway(() => {
        if (document.activeElement === find.current) find.current?.blur();
      }),
    [],
  );

  // The tags of the notes listed are those of the whole listing, which only
  // the library knows; they are asked for again with each listing that
  // arrives. Until the answer is there, the last one stays.
  useEffect(() => {
    let stale = false;
    api
      .listingTags(
        elsewhere === null ? useLibraryStore.getState().filter : (JSON.parse(elsewhere) as NoteFilter),
      )
      .then((counts) => {
        if (stale) return;
        setOnNotes(counts);
        setUnknown(false);
      })
      .catch(() => {
        if (!stale) setUnknown(true);
      });
    return () => {
      stale = true;
    };
  }, [listed, elsewhere]);

  const all = showAll || unknown;
  // Where any of the chosen tags will do, the tags offered are those of the
  // notes of the place, the listed ones and the ones another tag would add.
  const widening = filter.tagMatch === 'any' && filter.tagIds.length > 0;
  const these = widening ? 'the notes here' : 'these notes';
  const choices = useMemo(
    () => tagChoices(tags, filter.tagIds, unknown ? everywhere : (onNotes ?? {}), typed, all),
    [tags, filter.tagIds, unknown, everywhere, onNotes, typed, all],
  );
  const finding = typed.trim();
  /** What is said under the tags offered, when something is to be said. */
  const note = (() => {
    if (onNotes === null && !unknown) return null;
    const others = choices.elsewhere === 1 ? '1 other tag does' : `${choices.elsewhere} other tags do`;
    if (choices.offered.length === 0) {
      if (!finding) {
        if (!choices.chosen.length) return `None of the notes ${noun} has a tag.`;
        return widening ? 'The notes here have no other tags.' : `The notes ${noun} have no other tags.`;
      }
      return choices.elsewhere > 0
        ? `No tag of ${these} has “${finding}” in its name. ${others}.`
        : `No tag has “${finding}” in its name.`;
    }
    if (choices.elsewhere === 0) return null;
    return choices.elsewhere === 1
      ? `1 more tag with “${finding}” in its name is on none of ${these}.`
      : `${choices.elsewhere} more tags with “${finding}” in their names are on none of ${these}.`;
  })();

  const dateValue = (timestamp: number | null) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  };
  const timestamp = (value: string, end = false) =>
    value ? new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`).getTime() : null;
  const toggleTag = (tagId: string, selected: boolean) => {
    const tagIds = selected ? [...filter.tagIds, tagId] : filter.tagIds.filter((id) => id !== tagId);
    // What was typed stays: it may have found several tags to choose.
    void setFilter({ tagIds });
  };
  /** Brings the tags to the top of the panel, where what is typed shows its answers. */
  const showTags = () => {
    if (body.current && tagsGroup.current) body.current.scrollTop = tagsGroup.current.offsetTop;
  };
  const row = ({ tag, count, chosen: checked }: TagChoice) => (
    <label className={`checkbox-label ${count === 0 && !checked ? 'elsewhere' : ''}`} key={tag.id}>
      <input
        type="checkbox"
        aria-label={tag.name}
        checked={checked}
        onChange={(event) => toggleTag(tag.id, event.target.checked)}
      />
      <span title={tag.name}>{tag.name}</span>
      <small
        title={
          unknown
            ? 'Notes with this tag'
            : widening
              ? 'Notes here that have this tag'
              : `Notes ${noun} that have this tag`
        }
      >
        {count}
      </small>
    </label>
  );

  return (
    <section className="filter-panel" aria-label="Filter notes">
      <header>
        <strong>Filter notes</strong>
        <button
          className="text-button"
          onClick={() => {
            setTyped('');
            void setFilter({
              contains: null,
              createdFrom: null,
              createdTo: null,
              updatedFrom: null,
              updatedTo: null,
              tagIds: [],
              tagMatch: 'all',
              includeTrash: false,
              ...(of ? { notebookId: null, stackId: null } : {}),
            });
          }}
        >
          Clear filters
        </button>
        <button className="icon-button" onClick={onClose} aria-label="Close filters">
          <X />
        </button>
      </header>
      {/* The one part of the panel that scrolls. A list of tags that scrolled
          by itself inside it took a finger's swipe for one or the other, and
          at its end for neither. */}
      <div className="filter-body" ref={body}>
        <details className="filter-help">
          <summary>What the search box understands</summary>
          <dl>
            {SEARCH_WORDS.map(([words, finds]) => (
              <div key={words}>
                <dt>
                  <code>{words}</code>
                </dt>
                <dd>{finds}</dd>
              </div>
            ))}
          </dl>
        </details>
        {of && <PlaceSelect filter={filter} onChange={(place) => void setFilter(place)} />}
        <label>
          Contains
          <select
            value={filter.contains ?? ''}
            onChange={(event) => void setFilter({ contains: event.target.value || null })}
          >
            <option value="">Anything</option>
            {CONTAINS_KINDS.map(({ heading, kinds }) => (
              <optgroup key={heading} label={heading}>
                {kinds.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="filter-dates">
          <label>
            Created after
            <input
              type="date"
              value={dateValue(filter.createdFrom)}
              onChange={(event) => void setFilter({ createdFrom: timestamp(event.target.value) })}
            />
          </label>
          <label>
            Created before
            <input
              type="date"
              value={dateValue(filter.createdTo)}
              onChange={(event) => void setFilter({ createdTo: timestamp(event.target.value, true) })}
            />
          </label>
        </div>
        <div className="filter-dates">
          <label>
            Updated after
            <input
              type="date"
              value={dateValue(filter.updatedFrom)}
              onChange={(event) => void setFilter({ updatedFrom: timestamp(event.target.value) })}
            />
          </label>
          <label>
            Updated before
            <input
              type="date"
              value={dateValue(filter.updatedTo)}
              onChange={(event) => void setFilter({ updatedTo: timestamp(event.target.value, true) })}
            />
          </label>
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={filter.includeTrash}
            onChange={(event) => void setFilter({ includeTrash: event.target.checked })}
          />
          Include trash
        </label>
        <div
          className="filter-tags"
          role="group"
          aria-label="Tags"
          ref={tagsGroup}
          // A press on a tag, or on anything else here, leaves the place to
          // type in as it is: on a touch screen its keyboard stays open
          // for the next tag that was typed for.
          onMouseDown={(event) => {
            if (document.activeElement === find.current && event.target !== find.current) {
              event.preventDefault();
            }
          }}
        >
          <div className="filter-tags-head">
            <div className="filter-tags-title">
              <p>Tags</p>
              {tags.length > 0 && (
                <div
                  className="filter-tags-match"
                  role="radiogroup"
                  aria-label="Which of the chosen tags a note must have"
                >
                  {MATCHES.map(({ value, label, means }) => (
                    <label key={value} title={means}>
                      <input
                        type="radio"
                        name="filter-tag-match"
                        checked={filter.tagMatch === value}
                        onChange={() => void setFilter({ tagMatch: value })}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            {tags.length > 0 && (
              <div className="filter-tags-find">
                <Search aria-hidden="true" />
                <input
                  ref={find}
                  type="search"
                  aria-label="Find a tag"
                  placeholder={all ? 'Find a tag…' : `Find a tag of ${these}…`}
                  value={typed}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  onChange={(event) => {
                    setTyped(event.target.value);
                    if (event.target.value) showTags();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && typed) {
                      event.stopPropagation();
                      setTyped('');
                    }
                  }}
                />
                {typed && (
                  <button
                    className="icon-button"
                    onClick={() => setTyped('')}
                    aria-label="Clear the tag search"
                  >
                    <X />
                  </button>
                )}
              </div>
            )}
          </div>
          {tags.length === 0 ? (
            <p className="filter-tags-note">No tags yet. Add tags to a note to filter by them.</p>
          ) : (
            <div className="filter-tags-list" aria-busy={onNotes === null && !unknown}>
              {choices.chosen.map(row)}
              {choices.offered.map(row)}
              {note && <p className="filter-tags-note">{note}</p>}
              {!unknown && (
                <button className="text-button" onClick={() => setShowAll((value) => !value)}>
                  {showAll ? `Show only the tags of ${these}` : `Show all ${tags.length} tags`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Chooses the notebook or the stack a listing is of, or all of them. */
function PlaceSelect({
  filter,
  onChange,
}: {
  filter: NoteFilter;
  onChange: (place: Pick<NoteFilter, 'notebookId' | 'stackId'>) => void;
}) {
  const { notebooks, stacks } = useLibraryStore((state) => state.overview);
  const option = (notebook: Notebook) => (
    <option key={notebook.id} value={`notebook:${notebook.id}`}>
      {notebook.name}
    </option>
  );
  return (
    <label>
      Notebook
      <select
        value={
          filter.notebookId
            ? `notebook:${filter.notebookId}`
            : filter.stackId
              ? `stack:${filter.stackId}`
              : ''
        }
        onChange={(event) => {
          const [kind, id = null] = event.target.value.split(/:(.*)/s);
          onChange({
            notebookId: kind === 'notebook' ? id : null,
            stackId: kind === 'stack' ? id : null,
          });
        }}
      >
        <option value="">All notebooks</option>
        {notebooks.filter((notebook) => !notebook.stackId).map(option)}
        {stacks.map((stack) => (
          <optgroup key={stack.id} label={stack.name}>
            <option value={`stack:${stack.id}`}>All of {stack.name}</option>
            {notebooks.filter((notebook) => notebook.stackId === stack.id).map(option)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
