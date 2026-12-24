import { describe, expect, it } from 'vitest';

import { namesLike } from './namesLike';

describe('names offered while one is typed', () => {
  const names = ['Archive', 'course', 'Discourse', 'Recipes'];
  it('has all of them before anything is typed', () => {
    expect(namesLike(names, ' ')).toEqual({ names, more: 0 });
  });
  it('puts those that begin with it first', () => {
    expect(namesLike(names, 'COURSE').names).toEqual(['course', 'Discourse']);
    expect(namesLike(names, 'rec').names).toEqual(['Recipes']);
    expect(namesLike(names, 'x')).toEqual({ names: [], more: 0 });
  });
  it('says how many more there are', () => {
    expect(namesLike(names, 'r', 2)).toEqual({ names: ['Recipes', 'Archive'], more: 2 });
  });
});
