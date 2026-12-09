import { describe, expect, it } from 'vitest';

import { NAMED_TAGS, tagHeading } from './tagHeading';

describe('the heading of a list filtered by tags', () => {
  it('names a few tags, with one word between them for each way of matching', () => {
    expect(tagHeading(['work', 'urgent'], 'all')).toEqual({
      names: ['work', 'urgent'],
      joint: 'and',
      summary: null,
      whole: 'work and urgent',
    });
    expect(tagHeading(['work', 'urgent'], 'any')).toMatchObject({ joint: 'or', whole: 'work or urgent' });
  });

  it('names one tag as it is', () => {
    expect(tagHeading(['work'], 'any')).toMatchObject({ names: ['work'], summary: null, whole: 'work' });
  });

  it('counts the tags when there are more than it names', () => {
    const names = Array.from({ length: NAMED_TAGS + 1 }, (_, index) => `tag ${index}`);
    expect(tagHeading(names.slice(0, NAMED_TAGS), 'any').summary).toBeNull();
    expect(tagHeading(names, 'any')).toMatchObject({ names: [], summary: `Any of ${names.length} tags` });
    expect(tagHeading(names, 'all')).toMatchObject({ names: [], summary: `All of ${names.length} tags` });
    // The names are still there for a pointer.
    expect(tagHeading(names, 'all').whole).toBe(names.join(' and '));
  });
});
