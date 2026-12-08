import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../lib/api';
import { useLibraryStore } from '../store/useLibraryStore';
import { emptyFilter, emptyOverview, type NoteFilter, type Tag } from '../types';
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

  it('offers no choice where there is no tag to choose', async () => {
    useLibraryStore.setState({ overview: { ...emptyOverview } });
    await draw();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(host.textContent).toContain('No tags yet.');
  });
});
