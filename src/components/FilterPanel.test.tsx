import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../lib/api';
import { useLibraryStore } from '../store/useLibraryStore';
import { emptyFilter, emptyOverview, type Notebook, type NoteFilter, type Tag } from '../types';
import { FilterPanel } from './FilterPanel';

vi.mock('../lib/api', () => ({
  isNative: false,
  isAndroid: false,
  api: { listNotes: vi.fn(), listingTags: vi.fn() },
}));

const tag = (name: string): Tag => ({
  id: name,
  name,
  parentId: null,
  color: null,
  createdAt: 1,
  updatedAt: 1,
});

const notebook = (name: string, stackId: string | null): Notebook => ({
  id: name,
  name,
  stackId,
  revision: 1,
  createdAt: 1,
  updatedAt: 1,
});

describe('filtering by tags', () => {
  let host: HTMLElement;
  let root: Root;
  /** What the library was asked to count the tags of, latest last. */
  let counted: NoteFilter[];

  const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  const draw = async () => {
    act(() => root.render(<FilterPanel onClose={() => undefined} />));
    await settled();
  };
  const radio = (label: string) => {
    const found = [...host.querySelectorAll<HTMLInputElement>('.filter-tags-match input')].find(
      (candidate) => candidate.parentElement?.textContent === label,
    );
    if (!found) throw new Error(`no choice ${label}`);
    return found;
  };
  const box = (name: string) => {
    const found = host.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${name}"]`);
    if (!found) throw new Error(`no tag ${name} in: ${host.textContent}`);
    return found;
  };
  const press = async (input: HTMLInputElement) => {
    act(() => input.click());
    await settled();
  };
  const filter = () => useLibraryStore.getState().filter;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    counted = [];
    vi.mocked(api.listNotes).mockResolvedValue({ notes: [], total: 0 });
    vi.mocked(api.listingTags).mockImplementation((asked) => {
      counted.push(asked);
      return Promise.resolve({ work: 2, plan: 2, garden: 1 });
    });
    useLibraryStore.setState({
      filter: { ...emptyFilter },
      overview: { ...emptyOverview, tags: [tag('garden'), tag('plan'), tag('work')] },
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.clearAllMocks();
  });

  it('asks for all of the chosen tags until any of them is asked for', async () => {
    await draw();
    const group = host.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Which of the chosen tags a note must have');
    expect(radio('All of them').checked).toBe(true);
    expect(radio('Any of them').checked).toBe(false);

    await press(box('work'));
    await press(box('plan'));
    expect(filter()).toMatchObject({ tagIds: ['work', 'plan'], tagMatch: 'all' });
    expect(vi.mocked(api.listNotes).mock.lastCall?.[0]).toMatchObject({ tagMatch: 'all' });

    await press(radio('Any of them'));
    expect(filter()).toMatchObject({ tagIds: ['work', 'plan'], tagMatch: 'any' });
    expect(radio('Any of them').checked).toBe(true);
    // The list and the tags offered are asked for anew, with the choice.
    expect(vi.mocked(api.listNotes).mock.lastCall?.[0]).toMatchObject({
      tagIds: ['work', 'plan'],
      tagMatch: 'any',
    });
    expect(counted.at(-1)).toMatchObject({ tagIds: ['work', 'plan'], tagMatch: 'any' });

    await press(radio('All of them'));
    expect(filter().tagMatch).toBe('all');
  });

  it('says of which notes the tags offered are', async () => {
    await draw();
    const find = () => host.querySelector<HTMLInputElement>('input[type="search"]');
    expect(find()?.placeholder).toBe('Find a tag of these notes…');
    // With no tag chosen the two choices list the same notes.
    await press(radio('Any of them'));
    expect(find()?.placeholder).toBe('Find a tag of these notes…');
    await press(box('work'));
    expect(find()?.placeholder).toBe('Find a tag of the notes here…');
    expect(box('garden').closest('label')?.querySelector('small')?.title).toBe(
      'Notes here that have this tag',
    );
  });

  it('goes back to all of them when the filters are cleared', async () => {
    await draw();
    await press(box('work'));
    await press(radio('Any of them'));
    const clear = [...host.querySelectorAll('button')].find(
      (candidate) => candidate.textContent === 'Clear filters',
    );
    act(() => clear?.click());
    await settled();
    expect(filter()).toMatchObject({ tagIds: [], tagMatch: 'all' });
    expect(radio('All of them').checked).toBe(true);
  });

  it('narrows another listing than the library’s, by its notebook as well', async () => {
    useLibraryStore.setState({
      overview: {
        ...emptyOverview,
        tags: [tag('work')],
        stacks: [{ id: 's', name: 'Projects', createdAt: 1, updatedAt: 1, revision: 1 }],
        notebooks: [notebook('inbox', null), notebook('garden', 's')],
      },
    });
    let mine: NoteFilter = { ...emptyFilter };
    const closed = vi.fn();
    const drawn = () =>
      root.render(
        <FilterPanel
          onClose={closed}
          of={{
            filter: mine,
            noun: 'counted',
            setFilter: (partial) => {
              mine = { ...mine, ...partial };
              drawn();
            },
          }}
        />,
      );
    act(drawn);
    await settled();
    await press(box('work'));
    expect(mine.tagIds).toEqual(['work']);
    expect(filter().tagIds).toEqual([]);
    expect(counted.at(-1)?.tagIds).toEqual(['work']);

    const place = host.querySelector('select')!;
    expect([...place.options].map((option) => option.textContent)).toEqual([
      'All notebooks',
      'inbox',
      'All of Projects',
      'garden',
    ]);
    const choose = async (value: string) => {
      act(() => {
        place.value = value;
        place.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await settled();
    };
    await choose('stack:s');
    expect(mine).toMatchObject({ stackId: 's', notebookId: null });
    await choose('notebook:garden');
    expect(mine).toMatchObject({ stackId: null, notebookId: 'garden' });

    // Escape closes the panel and does not go on to what it lies in.
    const beyond = vi.fn();
    window.addEventListener('keydown', beyond);
    act(() => {
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    window.removeEventListener('keydown', beyond);
    expect(closed).toHaveBeenCalledOnce();
    expect(beyond).not.toHaveBeenCalled();
  });

  it('is closed by Escape, but not while Escape clears what was typed for a tag', async () => {
    const closed = vi.fn();
    act(() => root.render(<FilterPanel onClose={closed} />));
    await settled();
    const find = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    const escape = (target: Element) =>
      act(() => {
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        );
      });
    act(() => {
      // The field's own way of taking a value, so that React sees it change.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(find, 'wo');
      find.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(find.value).toBe('wo');
    escape(find);
    expect(find.value).toBe('');
    expect(closed).not.toHaveBeenCalled();
    escape(find);
    expect(closed).toHaveBeenCalledTimes(1);
    // From outside the panel too, as from the button that opened it.
    escape(document.body);
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it('keeps what was typed, and the place to type in, while tags are chosen', async () => {
    await draw();
    const find = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(find, 'a');
      find.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const rows = () =>
      [...host.querySelectorAll<HTMLInputElement>('.filter-tags-list input[type="checkbox"]')].map(
        (input) => `${input.getAttribute('aria-label')}${input.checked ? ' ✓' : ''}`,
      );
    expect(rows()).toEqual(['garden', 'plan']);
    await press(box('garden'));
    await press(box('plan'));
    expect(filter().tagIds).toEqual(['garden', 'plan']);
    expect(find.value).toBe('a');
    // Each stays where it was chosen.
    expect(rows()).toEqual(['garden ✓', 'plan ✓']);
    await press(box('garden'));
    expect(rows()).toEqual(['garden', 'plan ✓']);

    // A press on a tag does not take the keyboard from the place to type
    // in; with the keyboard elsewhere it is a press like any other.
    const down = () => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      act(() => {
        box('plan').dispatchEvent(event);
      });
      return event.defaultPrevented;
    };
    expect(down()).toBe(false);
    act(() => find.focus());
    expect(down()).toBe(true);
    expect(document.activeElement).toBe(find);
  });

  it('lets go of the place to type in once the keyboard was put away', async () => {
    // The page of the tests has no such question to ask; it is given one.
    let coarse = true;
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }));
    const resizeTo = (width: number, height: number) =>
      act(() => {
        Object.assign(window, { innerWidth: width, innerHeight: height });
        window.dispatchEvent(new Event('resize'));
      });
    resizeTo(400, 800);
    await draw();
    const find = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    act(() => find.focus());
    // The keyboard comes: the window is shorter, and the field keeps it.
    resizeTo(400, 500);
    expect(document.activeElement).toBe(find);
    // The window turned is not the keyboard going.
    resizeTo(500, 700);
    expect(document.activeElement).toBe(find);
    // The keyboard goes: taller at the width it had.
    resizeTo(500, 900);
    expect(document.activeElement).not.toBe(find);
    // Under a mouse a window made taller takes nothing from the field.
    coarse = false;
    act(() => find.focus());
    resizeTo(500, 1000);
    expect(document.activeElement).toBe(find);
    vi.unstubAllGlobals();
  });

  it('offers no choice where there is no tag to choose', async () => {
    useLibraryStore.setState({ overview: { ...emptyOverview } });
    await draw();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(host.textContent).toContain('No tags yet.');
  });
});
