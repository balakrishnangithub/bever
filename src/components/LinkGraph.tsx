import { ArrowLeft, FileText, Folder, Maximize, Minus, Plus, Search, Type, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../lib/api';
import { arrangeGraph } from '../lib/arrangeGraph';
import { graphCanvas, type GraphCanvas } from '../lib/graphCanvas';
import { linksOf, notesNamed, shapeOf, STEP_NAMES, type GraphView } from '../lib/linkGraph';
import { useBackCloses } from '../lib/useBackCloses';
import { useLibraryStore } from '../store/useLibraryStore';
import type { LinkGraph } from '../types';

/** How many notes a search of the graph lists, and how many of a note's links its card lists. */
const FOUND_SHOWN = 30;
const LINKS_SHOWN = 200;

/**
 * The picture as it was left, for as long as the application runs: coming
 * back from a note that was opened here, it is as it was, and is not
 * arranged again.
 */
let kept: {
  signature: string;
  ids: string[];
  positions: Float32Array;
  /** The notes had come to rest. */
  settled: boolean;
  view: GraphView | null;
  selected: string | null;
} | null = null;

/** Where the notes of a graph were when it was last drawn, for those that were in it. */
function startOf(graph: LinkGraph): Float32Array | null {
  if (!kept) return null;
  const before = new Map(kept.ids.map((id, at) => [id, at]));
  const start = new Float32Array(graph.notes.length * 2).fill(Number.NaN);
  let known = 0;
  graph.notes.forEach((note, at) => {
    const was = before.get(note.id);
    if (was === undefined || !kept) return;
    start[at * 2] = kept.positions[was * 2] ?? Number.NaN;
    start[at * 2 + 1] = kept.positions[was * 2 + 1] ?? Number.NaN;
    known += 1;
  });
  return known ? start : null;
}

/** Whether notes are named in the picture is this device's to remember. */
const NAMES_KEY = 'bever.graphNames';
function namesKept(): boolean {
  try {
    return localStorage.getItem(NAMES_KEY) !== 'off';
  } catch {
    return true;
  }
}

const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
const titleOf = (title: string) => title.trim() || 'Untitled';

/**
 * All the notes that are joined by links, as a picture: a dot for each
 * note, larger the more it is joined to, and a line for each link. It is
 * for seeing what belongs together and what everything leads to; a note
 * that is chosen says where it is kept and lists what it leads to and what
 * leads to it, and from there the notes are gone through one by one, which
 * is also how the picture is read without seeing it.
 */
export function LinkGraphScreen({ onClose }: { onClose: () => void }) {
  const overview = useLibraryStore((state) => state.overview);
  const selectNote = useLibraryStore((state) => state.selectNote);
  const [graph, setGraph] = useState<LinkGraph | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [selected, setSelected] = useState(-1);
  /**
   * The note was chosen in this visit. One that is chosen because it was
   * when the screen was left is not something that was opened here, and
   * Back does not stop for it.
   */
  const [chosenHere, setChosenHere] = useState(false);
  /** How far the arranging has come, while it goes on. */
  const [arranging, setArranging] = useState<number | null>(null);
  const [wanted, setWanted] = useState('');
  const [names, setNames] = useState(namesKept);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<GraphCanvas | null>(null);

  useEffect(() => {
    let gone = false;
    api.linkGraph().then(
      (found) => {
        if (gone) return;
        setGraph(found);
        setSelected(kept?.selected ? found.notes.findIndex((note) => note.id === kept?.selected) : -1);
      },
      (error: unknown) => {
        if (!gone) setFailure(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  const shape = useMemo(() => (graph ? shapeOf(graph) : null), [graph]);

  // The picture, for as long as there is a graph to draw.
  useEffect(() => {
    const element = canvas.current;
    if (!element || !graph || !shape || shape.count === 0) return undefined;
    const { notebooks } = useLibraryStore.getState().overview;
    const notebookNames = new Map(notebooks.map((notebook) => [notebook.id, notebook.name]));
    const drawn = graphCanvas(element, {
      select: (note) => {
        setSelected(note);
        setChosenHere(note >= 0);
        if (kept) kept.selected = graph.notes[note]?.id ?? null;
      },
      open: (note) => {
        const id = graph.notes[note]?.id;
        if (id) void useLibraryStore.getState().selectNote(id);
      },
    });
    picture.current = drawn;
    drawn.show(
      shape,
      graph.notes.map((note) => note.title),
      graph.notes.map((note) => notebookNames.get(note.notebookId) ?? ''),
    );
    const ids = graph.notes.map((note) => note.id);
    const chosen = kept?.selected ?? null;
    let settled = false;
    let stop = () => {};
    if (kept && kept.signature === shape.signature && kept.settled) {
      settled = true;
      drawn.move(kept.positions);
      if (kept.view) drawn.setView(kept.view);
    } else {
      // A graph that is new, or changed: arranged from where its notes were.
      const sameAsBefore = kept?.signature === shape.signature;
      stop = arrangeGraph({ count: shape.count, edges: shape.edges, start: startOf(graph) }, (answer) => {
        drawn.move(answer.positions);
        settled = answer.done;
        setArranging(answer.done ? null : answer.progress);
      });
      if (sameAsBefore && kept?.view) drawn.setView(kept.view);
    }
    kept = {
      signature: shape.signature,
      ids,
      positions: drawn.positions(),
      settled,
      view: null,
      selected: chosen,
    };
    return () => {
      stop();
      kept = {
        signature: shape.signature,
        ids,
        positions: drawn.positions(),
        settled,
        view: drawn.view(),
        selected: kept?.selected ?? null,
      };
      drawn.destroy();
      picture.current = null;
    };
  }, [graph, shape]);

  useEffect(() => {
    picture.current?.select(selected);
  }, [selected, graph]);
  useEffect(() => {
    picture.current?.setNames(names);
  }, [names, graph]);
  const toggleNames = () => {
    setNames((shown) => {
      try {
        localStorage.setItem(NAMES_KEY, shown ? 'off' : 'on');
      } catch {
        // Not remembered, then.
      }
      return !shown;
    });
  };

  const choose = (note: number, bring = false) => {
    setSelected(note);
    setChosenHere(note >= 0);
    if (kept) kept.selected = graph?.notes[note]?.id ?? null;
    if (!bring) return;
    // The card lies over the lower part of a narrow window, and over the
    // right of a wide one: the note is brought to what is left.
    const narrow = window.matchMedia('(max-width: 760px)').matches;
    picture.current?.centre(note, narrow ? { x: 0.5, y: 0.28 } : { x: 0.38, y: 0.5 });
  };
  const letGo = () => choose(-1);
  const open = (note: number) => {
    const id = graph?.notes[note]?.id;
    if (id) void selectNote(id);
  };

  // Escape lets go of the chosen note before it leaves the screen, wherever
  // the keyboard is: asked before the window is, which would leave.
  const holding = selected >= 0;
  useEffect(() => {
    if (!holding) return undefined;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('.modal-backdrop, .context-menu')) return;
      // What is being typed to find a note is cleared first, by its own field.
      if (event.target instanceof HTMLInputElement && event.target.value) return;
      event.stopPropagation();
      setSelected(-1);
      if (kept) kept.selected = null;
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [holding]);

  // Back closes what is open here before it leaves the screen.
  useBackCloses(selected >= 0 && chosenHere, letGo);
  useBackCloses(wanted.trim() !== '', () => setWanted(''));

  const found = useMemo(
    () => (graph && shape ? notesNamed(graph.notes, shape, wanted, FOUND_SHOWN) : []),
    [graph, shape, wanted],
  );
  const links = useMemo(() => (graph && selected >= 0 ? linksOf(graph, selected) : null), [graph, selected]);
  const placeOf = (note: number) => {
    const notebook = overview.notebooks.find((item) => item.id === graph?.notes[note]?.notebookId);
    if (!notebook) return '';
    const stack = overview.stacks.find((item) => item.id === notebook.stackId);
    return stack ? `${stack.name} › ${notebook.name}` : notebook.name;
  };

  const noteCount = shape?.count ?? 0;
  const linkCount = (shape?.edges.length ?? 0) / 2;
  const summary = graph ? `${plural(noteCount, 'note')} · ${plural(linkCount, 'link')}` : '';
  const chosen = selected >= 0 ? graph?.notes[selected] : undefined;

  const listOf = (heading: string, notes: number[]) => (
    <section>
      <h3>
        {heading} <span>{notes.length.toLocaleString()}</span>
      </h3>
      {notes.length > 0 && (
        <ul>
          {notes.slice(0, LINKS_SHOWN).map((note) => (
            <li key={note}>
              <button onClick={() => choose(note, true)} title={titleOf(graph?.notes[note]?.title ?? '')}>
                {titleOf(graph?.notes[note]?.title ?? '')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {notes.length > LINKS_SHOWN && (
        <p className="graph-card-more">and {(notes.length - LINKS_SHOWN).toLocaleString()} more</p>
      )}
    </section>
  );

  return (
    <main className="organizer link-graph" aria-label="Linked notes">
      <header className="organizer-header">
        <button className="icon-button" onClick={onClose} aria-label="Back to notes">
          <ArrowLeft />
        </button>
        <div>
          <p className="eyebrow">Library</p>
          <h1>
            Linked notes <span>{summary}</span>
          </h1>
        </div>
      </header>
      {noteCount > 0 && (
        <div className="organizer-tools graph-tools">
          <div className="search-wrap">
            <Search aria-hidden="true" />
            <input
              aria-label="Find a linked note"
              placeholder="Find a linked note…"
              value={wanted}
              onChange={(event) => setWanted(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && wanted) {
                  event.stopPropagation();
                  setWanted('');
                }
                if (event.key === 'Enter' && found[0] !== undefined) {
                  choose(found[0], true);
                  setWanted('');
                }
              }}
            />
            {wanted && (
              <button className="search-clear" onClick={() => setWanted('')} aria-label="Clear">
                <X />
              </button>
            )}
          </div>
          {wanted.trim() !== '' && (
            <div className="graph-found" role="listbox" aria-label="Linked notes found">
              {found.length === 0 ? (
                <p>No linked note by that title.</p>
              ) : (
                found.map((note) => (
                  <button
                    key={note}
                    role="option"
                    aria-selected={note === selected}
                    onClick={() => {
                      choose(note, true);
                      setWanted('');
                    }}
                  >
                    <strong>{titleOf(graph?.notes[note]?.title ?? '')}</strong>
                    <span>{placeOf(note)}</span>
                    <small>{plural(shape?.degree[note] ?? 0, 'link')}</small>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
      <div className="graph-stage">
        {failure ? (
          <p className="organizer-empty" role="alert">
            The links could not be read: {failure}
          </p>
        ) : !graph ? (
          <p className="organizer-empty" role="status">
            Reading the links of your notes…
          </p>
        ) : noteCount === 0 ? (
          <p className="organizer-empty">
            No note leads to another yet. A link to a note is made with the @ button while writing; the notes
            it joins appear here.
          </p>
        ) : (
          <>
            <canvas
              ref={canvas}
              tabIndex={0}
              role="img"
              aria-label={`Picture of ${plural(noteCount, 'note')} joined by ${plural(linkCount, 'link')}. Find a note by its title above; the notes it is joined to are listed when it is chosen.`}
            />
            <div className="graph-key">
              {/* What the colours say: a note joined to more notes is deeper in colour, and larger. */}
              <ul aria-label="Colours by how many notes a note is joined to">
                <li className="graph-key-title">Links</li>
                {STEP_NAMES.map((name, step) => (
                  <li key={name}>
                    <i style={{ background: `var(--graph-${step + 1})` }} />
                    {name}
                  </li>
                ))}
              </ul>
              {arranging !== null && (
                <p className="graph-status" role="status">
                  Arranging… {Math.round(arranging * 100)}%
                </p>
              )}
            </div>
            <div className="graph-zoom" role="group" aria-label="Picture">
              <button onClick={() => picture.current?.zoom(1.4)} aria-label="Larger" title="Larger">
                <Plus />
              </button>
              <button onClick={() => picture.current?.zoom(1 / 1.4)} aria-label="Smaller" title="Smaller">
                <Minus />
              </button>
              <button onClick={() => picture.current?.fit()} aria-label="Show all" title="Show all">
                <Maximize />
              </button>
              <button
                className={names ? 'active' : ''}
                onClick={toggleNames}
                aria-pressed={names}
                aria-label="Names of the notes"
                title={names ? 'Hide the names of the notes' : 'Show the names of the notes'}
              >
                <Type />
              </button>
            </div>
            {chosen && links && (
              <aside className="graph-card" aria-label="Chosen note">
                <header>
                  <h2 title={titleOf(chosen.title)}>{titleOf(chosen.title)}</h2>
                  <button className="icon-button" onClick={letGo} aria-label="Close">
                    <X />
                  </button>
                </header>
                {placeOf(selected) && (
                  <p className="graph-card-place">
                    <Folder aria-hidden="true" />
                    <span>{placeOf(selected)}</span>
                  </p>
                )}
                <button className="graph-card-open" onClick={() => open(selected)}>
                  <FileText />
                  Open note
                </button>
                <div className="graph-card-links">
                  {listOf('Links to', links.to)}
                  {listOf('Linked from', links.from)}
                </div>
              </aside>
            )}
          </>
        )}
      </div>
    </main>
  );
}
