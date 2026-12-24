import { describe, expect, it } from 'vitest';

import { stillListed } from './useNoteSelection';

describe('a selection of notes', () => {
  it('is what is left of it in a new listing, as the listing has it', () => {
    const selected = new Map(
      ['a', 'b', 'c'].map((id) => [id, { id, pinned: false, trashed: false }] as const),
    );
    const left = stillListed(selected, [
      { id: 'c', pinned: true, trashed: false },
      { id: 'd', pinned: false, trashed: false },
      { id: 'a', pinned: false, trashed: false },
    ]);
    expect([...left.keys()]).toEqual(['c', 'a']);
    expect(left.get('c')?.pinned).toBe(true);
  });
});
