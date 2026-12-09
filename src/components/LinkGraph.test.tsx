import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../lib/api';
import { useLibraryStore } from '../store/useLibraryStore';
import { emptyOverview, type LinkGraph } from '../types';
import { LinkGraphScreen } from './LinkGraph';

vi.mock('../lib/api', () => ({
  isNative: false,
  isAndroid: false,
  api: { linkGraph: vi.fn(), getNote: vi.fn() },
}));

const graph: LinkGraph = {
  notes: [
    { id: 'hub', title: 'Contents', notebookId: 'travel' },
    { id: 'a', title: 'Packing list', notebookId: 'travel' },
    { id: 'b', title: '', notebookId: 'inbox' },
  ],
  links: [0, 1, 0, 2, 1, 0],
};

describe('the screen of linked notes', () => {
  let host: HTMLElement;
  let root: Root;
  const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
  const draw = async () => {
    act(() => root.render(<LinkGraphScreen onClose={() => undefined} />));
    await settled();
  };
  const type = async (text: string) => {
    const field = host.querySelector<HTMLInputElement>('input[aria-label="Find a linked note"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settled();
  };
  const press = async (element: Element | null | undefined) => {
    if (!element) throw new Error(`nothing to press in: ${host.textContent}`);
    act(() => (element as HTMLElement).click());
    await settled();
  };
  const card = () => host.querySelector('.graph-card');
  const listed = (heading: string) => {
    const section = [...host.querySelectorAll('.graph-card section')].find((item) =>
      item.querySelector('h3')?.textContent?.startsWith(heading),
    );
    return [...(section?.querySelectorAll('li button') ?? [])].map((item) => item.textContent);
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    // There is nothing to draw on here; the picture is looked at in the browser check.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    useLibraryStore.setState({
      overview: {
        ...emptyOverview,
        stacks: [{ id: 'trips', name: 'Trips', createdAt: 1, updatedAt: 1, revision: 1 }],
        notebooks: [
          { id: 'travel', name: 'Travel', stackId: 'trips', createdAt: 1, updatedAt: 1, revision: 1 },
          { id: 'inbox', name: 'Inbox', stackId: null, createdAt: 1, updatedAt: 1, revision: 1 },
        ],
      },
    });
    vi.mocked(api.linkGraph).mockResolvedValue(graph);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('says how many notes are joined by how many links', async () => {
    await draw();
    // A pair that leads both ways is one link to see.
    expect(host.querySelector('h1')?.textContent).toContain('3 notes · 2 links');
    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('3 notes joined by 2 links');
    expect(card()).toBeNull();
  });

  it('finds a note by its title and says where it is kept and what it is joined to', async () => {
    await draw();
    await type('pack');
    const found = [...host.querySelectorAll('.graph-found button')];
    expect(found.map((item) => item.querySelector('strong')?.textContent)).toEqual(['Packing list']);
    expect(found[0]?.textContent).toContain('Trips › Travel');
    expect(found[0]?.textContent).toContain('1 link');
    await press(found[0]);
    // What was typed is done with, and the note is chosen.
    expect(host.querySelector('.graph-found')).toBeNull();
    expect(card()?.querySelector('h2')?.textContent).toBe('Packing list');
    expect(card()?.querySelector('.graph-card-place')?.textContent).toBe('Trips › Travel');
    expect(listed('Links to')).toEqual(['Contents']);
    expect(listed('Linked from')).toEqual(['Contents']);

    // From a note to one it is joined to, by the list; a note without a title has a name there.
    await press([...host.querySelectorAll('.graph-card li button')][0]);
    expect(card()?.querySelector('h2')?.textContent).toBe('Contents');
    expect(listed('Links to')).toEqual(['Packing list', 'Untitled']);
    expect(listed('Linked from')).toEqual(['Packing list']);

    await press(card()?.querySelector('[aria-label="Close"]'));
    expect(card()).toBeNull();
  });

  it('says so when nothing by that title is linked', async () => {
    await draw();
    await type('nothing such');
    expect(host.querySelector('.graph-found')?.textContent).toBe('No linked note by that title.');
  });

  it('opens the chosen note', async () => {
    const selectNote = vi.fn().mockResolvedValue(undefined);
    useLibraryStore.setState({ selectNote });
    await draw();
    await type('contents');
    await press(host.querySelector('.graph-found button'));
    await press(card()?.querySelector('.graph-card-open'));
    expect(selectNote).toHaveBeenCalledWith('hub');
  });

  it('says that no note leads to another, and that the links could not be read', async () => {
    vi.mocked(api.linkGraph).mockResolvedValue({ notes: [], links: [] });
    await draw();
    expect(host.querySelector('canvas')).toBeNull();
    expect(host.querySelector('.graph-stage')?.textContent).toContain('No note leads to another yet');
    act(() => root.unmount());
    root = createRoot(host);
    vi.mocked(api.linkGraph).mockRejectedValue(new Error('the library is busy'));
    await draw();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('the library is busy');
  });
});
